"""Платная часть В сквозного прогона (задание 15.12.2026): бюджет $10, порядок scan_checked -> second_pass -> quote_found.
Только виды, которые сайт показывает (migration, event, monument, village; функция public_book_facts), и только у фактов
с фамилией из каталога. Не идут: переписи (perepisi-familii: в цитатах имена людей, сёла переписей уже на сайте через
family_villages) и Челехсаты (по правилам только известные люди).
  SB=... python3 -I scripts/razbor/fakty_1512.py select sc|sp|qf      отбор и повторы (бесплатно)
  ANTHROPIC_API_KEY=... python3 -I scripts/razbor/fakty_1512.py second qf   второй проход (Batch API)
  ... scan30 sc|sp|qf    сверка 30 случайных со сканом по смыслу (порог: не больше 2 ошибок)
  ... check sc|sp|qf     пересказ против цитаты и живые люди (Batch API)
  SB=... ... publish sc|sp|qf
Расход копится в data/razbor/fakty-1512/rashod.json; шаг не запускается, если оценка выводит за $10."""
import json, os, re, sys, time, random, urllib.request, urllib.parse, subprocess, io, base64
from concurrent.futures import ThreadPoolExecutor

OUT = 'data/razbor/fakty-1512'; LIB = 'sources-library'; MODEL = 'claude-sonnet-5-5'; BUDGET = 10.0
URL = 'https://husdrllnbhvspxaaaorx.supabase.co'
STATUS = {'sc': 'scan_checked', 'sp': 'second_pass', 'qf': 'quote_found'}
KINDS = ('migration', 'event', 'monument', 'village')
DOCS = {  # документ -> папка скана и сдвиг страницы скана (у Марзоева скан на страницу дальше, сверка 9.12)
    '99a3df2f-cd31-4de1-b976-ee965798d0b9': ('tmenov-srednevekovye-pamyatniki-1984', 0),
    '0c3ee87d-46d4-4d1c-9d75-61a8f6089da7': ('tsagaeva-toponimiya-severnoy-osetii-1-1971', 0),
    '500a986f-ec36-4499-8a92-5d45ebe2e7c0': ('tsagaeva-toponimiya-severnoy-osetii-2-1975', 0),
    'fdb9ed6f-dbbe-49ec-a8ed-5bb515cc634a': ('gutnov-osetinskie-familii-2012', 0),
    '95dc7f89-1bfa-44b9-9a72-42d5ad372089': ('gutnov-veka-i-lyudi-1-2001', 0),
    '588c42d4-2242-4780-a5ec-87452923f801': ('gutnov-veka-i-lyudi-2-2004', 0),
    'cc131f03-a918-4287-88d0-8a1ba1e16948': ('marzoev-familii-osetii-1-2023', 1),
    '6f2165e5-d6a2-413c-a1ec-83466243a5d9': ('marzoev-familii-osetii-2-2023', 1),
    '62c2745b-ff00-4ea5-a82e-fd4297667a62': ('marzoev-familii-osetii-3-2023', 1),
    'e46fc014-7980-41fd-854e-0e3f192b4e3d': ('marzoev-familii-osetii-4-2024', 1),
    '98e8744b-887b-4b4e-92a8-b719bd306acb': ('marzoev-familii-osetii-5-2025', 1),
    'c036dc6f-e218-4def-b99c-358b479eebde': ('marzoev-familii-osetii-6-2025', 1),
}

def H():
    k = os.environ['SB']; return {'apikey': k, 'Authorization': f'Bearer {k}', 'Content-Type': 'application/json'}

def get(path):
    out, a = [], 0
    while True:
        for t in range(5):
            try:
                d = json.load(urllib.request.urlopen(urllib.request.Request(f'{URL}/rest/v1/{path}', headers={**H(), 'Range': f'{a}-{a+999}'}), timeout=60)); break
            except Exception:
                time.sleep(5 * (t + 1))
        else: raise SystemExit('сеть')
        out += d; a += 1000
        if len(d) < 1000: return out

def patch(fid, body):
    for t in range(5):
        try:
            urllib.request.urlopen(urllib.request.Request(f'{URL}/rest/v1/book_facts?id=eq.{fid}', data=json.dumps(body).encode(), headers={**H(), 'Prefer': 'return=minimal'}, method='PATCH'), timeout=60); return
        except urllib.error.HTTPError: raise
        except Exception: time.sleep(5 * (t + 1))
    raise SystemExit('сеть')

# --- расход ---
def ledger():
    p = f'{OUT}/rashod.json'
    return json.load(open(p)) if os.path.exists(p) else {'steps': [], 'total': 0.0}
def spend(step, cost, usage):
    l = ledger(); l['steps'].append({'step': step, 'cost': round(cost, 4), 'usage': usage}); l['total'] = round(l['total'] + cost, 4)
    json.dump(l, open(f'{OUT}/rashod.json', 'w'), ensure_ascii=False, indent=1); print(f'{step}: ${cost:.2f}, всего ${l["total"]:.2f} из ${BUDGET:.0f}')
def guard(estimate, step):
    t = ledger()['total']
    if t + estimate > BUDGET: raise SystemExit(f'{step}: оценка ${estimate:.2f}, потрачено ${t:.2f}, выйдет за ${BUDGET:.0f}. Стоп.')
    print(f'{step}: оценка ${estimate:.2f}, потрачено ${t:.2f}')

# --- отбор ---
norm = lambda s: re.sub(r'[^а-яёæӕa-z0-9]+', ' ', (s or '').lower().replace('ё', 'е')).strip()
words = lambda s: {w[:6] for w in norm(s).split() if len(w) >= 4}
def covered(a, b):
    wa = words(a); return len(wa & words(b)) / len(wa) if wa else 0

def select(stage):
    docs = {d['id']: d for d in get('source_documents?select=id,title,author_or_organization,publication_year')}
    chel = {i for i, d in docs.items() if 'Осетия и осетины' in (d['title'] or '')}
    rows = get(f'book_facts?select=id,family_id,family_name_in_book,kind,summary,quote,printed_page,source_page_index,source_document_id,status,loaded_from,site_ref'
               f'&status=eq.{STATUS[stage]}&kind=in.({",".join(KINDS)})&family_id=not.is.null&order=id')
    skip = {'перепись': [], 'Челехсаты': [], 'нет скана': []}
    ok = []
    for r in rows:
        if (r['loaded_from'] or '').startswith('perepisi-familii'): skip['перепись'].append(r['id']); continue
        if r['source_document_id'] in chel: skip['Челехсаты'].append(r['id']); continue
        if r['source_document_id'] not in DOCS: skip['нет скана'].append(r['id']); continue
        ok.append(r)
    fams = sorted({r['family_id'] for r in ok}); cards, pub = [], []
    for i in range(0, len(fams), 150):
        ids = ','.join(fams[i:i+150])
        cards += get(f'surname_cards?select=id,family_id,summary&status=eq.published&family_id=in.({ids})')
        pub += get(f'book_facts?select=id,family_id,quote&status=eq.published&family_id=in.({ids})')
    by_fam, seen = {}, {}
    for c in cards: by_fam.setdefault(c['family_id'], []).append(c)
    for p in pub: seen.setdefault(p['family_id'], []).append(p)
    keep, dup = [], []
    order = {'monument': 0, 'village': 1, 'migration': 2, 'event': 3}
    for r in sorted(ok, key=lambda r: (r['family_id'], order[r['kind']], -len(r['quote'] or ''))):
        q = norm(r['quote'])
        if not q: dup.append({**r, 'why': 'пустая цитата'}); continue
        if any(q in norm(c['summary']) or covered(r['quote'], c['summary']) >= 0.6 for c in by_fam.get(r['family_id'], [])):
            dup.append({**r, 'why': 'повтор карточки'}); continue
        if any(q in norm(p['quote']) or norm(p['quote']) in q or covered(r['quote'], p['quote']) >= 0.8 for p in seen.get(r['family_id'], [])):
            dup.append({**r, 'why': 'повтор факта'}); continue
        seen.setdefault(r['family_id'], []).append(r); keep.append(r)
    json.dump({'keep': keep, 'dup': dup, 'skip': skip}, open(f'{OUT}/cand_{stage}.json', 'w'), ensure_ascii=False, indent=1)
    st = {}
    for r in keep: k = f"{DOCS[r['source_document_id']][0].split('-')[0]}/{r['kind']}"; st[k] = st.get(k, 0) + 1
    print(STATUS[stage], 'всего', len(rows), 'к работе', len(keep), 'повторов', len(dup), {k: len(v) for k, v in skip.items()}, 'фамилий', len({r['family_id'] for r in keep}))
    print(' ', st)

# --- Batch API ---
def run_batch(reqs, step, price_in=1.0, price_out=5.0):
    import anthropic
    c = anthropic.Anthropic(); b = c.messages.batches.create(requests=reqs); print(step, b.id, len(reqs))
    open(f'{OUT}/batch_{step}', 'w').write(b.id)
    while c.messages.batches.retrieve(b.id).processing_status != 'ended': time.sleep(30)
    res, u, miss = {}, {'input': 0, 'output': 0}, 0
    for r in c.messages.batches.results(b.id):
        if r.result.type != 'succeeded': miss += 1; continue
        m = r.result.message; u['input'] += m.usage.input_tokens; u['output'] += m.usage.output_tokens
        res[r.custom_id] = ''.join(x.text for x in m.content if x.type == 'text')
    spend(step, u['input'] * price_in / 1e6 + u['output'] * price_out / 1e6, u)
    if miss: print('сбоев', miss)
    return res

def verdicts(texts):
    v = {}
    for t in texts:
        try:
            for x in json.loads(t[t.index('{'):t.rindex('}') + 1])['verdicts']: v[x['id']] = x
        except Exception: pass
    return v

SECOND = """Ты второй редактор. Для каждого факта проверь по одной лишь цитате:
1) цитата прямо говорит то, что сказано в summary, про эту фамилию, без догадок;
2) family — осетинская фамилия (род), а не название места, не имя человека, не народ и не сословие;
3) вид факта верен:
 - monument: источник прямо говорит, что памятник (башня, склеп, святилище, жилая башня, дом) построен фамилией, принадлежал ей, родовой, или фамилия названа в описании самого памятника. Просто «в селе жили X» не годится;
 - village: источник прямо связывает село или место с фамилией (основали, жили, родовое, названо по фамилии);
 - migration: фамилия или её часть переселилась, ушла, осела где-то;
 - event: историческое событие, где фамилия участвует как род;
4) нет имён людей из переписей, нет суда и преступлений.
Ответ только JSON: {"verdicts":[{"id":"...","ok":true|false,"reason":"коротко"}]}"""

def second(stage):
    keep = json.load(open(f'{OUT}/cand_{stage}.json'))['keep']
    guard(len(keep) * 0.0012, f'second_{stage}')
    reqs = []
    for k in range(0, len(keep), 20):
        text = '\n\n'.join(json.dumps({'id': f['id'], 'family': f['family_name_in_book'], 'kind': f['kind'], 'summary': f['summary'], 'quote': f['quote']}, ensure_ascii=False) for f in keep[k:k+20])
        reqs.append({'custom_id': f'g{k:05d}', 'params': {'model': MODEL, 'max_tokens': 4000, 'thinking': {'type': 'between_tools'}, 'system': SECOND, 'messages': [{'role': 'user', 'content': 'Факты:\n\n' + text}]}})
    v = verdicts(run_batch(reqs, f'second_{stage}').values())
    json.dump(v, open(f'{OUT}/second_{stage}.json', 'w'), ensure_ascii=False, indent=1)
    print('вердиктов', len(v), 'да', sum(1 for x in v.values() if x.get('ok')), 'нет', sum(1 for x in v.values() if not x.get('ok')), 'без ответа', len(keep) - len(v))

def locate(stage):
    """Страница скана по тексту цитаты (у старых фактов quote_found source_page_index пустой)."""
    c = json.load(open(f'{OUT}/cand_{stage}.json')); need = [r for r in c['keep'] if r.get('source_page_index') is None]
    docs = sorted({r['source_document_id'] for r in need}); pages = {}
    for d in docs: pages[d] = get(f'source_pages?select=page_index,content&document_id=eq.{d}&order=page_index')
    n2 = lambda t: re.sub(r'\s+', ' ', (t or '').replace('\u00ad', '').replace('-\n', '')).strip().lower()
    found = 0
    for r in need:
        q = n2(r['quote'])[:120]
        hit = next((p for p in pages[r['source_document_id']] if q and q in n2(p['content'])), None)
        if not hit and len(q) > 60: hit = next((p for p in pages[r['source_document_id']] if q[:60] in n2(p['content'])), None)
        if hit: r['source_page_index'] = hit['page_index']; r['page_located'] = True; found += 1
    json.dump(c, open(f'{OUT}/cand_{stage}.json', 'w'), ensure_ascii=False, indent=1)
    print('без страницы', len(need), 'найдено по тексту', found)

def passed(stage):
    keep = json.load(open(f'{OUT}/cand_{stage}.json'))['keep']
    if stage != 'qf': return keep
    v = json.load(open(f'{OUT}/second_{stage}.json'))
    return [r for r in keep if v.get(r['id'], {}).get('ok') and r.get('source_page_index') is not None]

# --- скан ---
def render(doc, n):
    from PIL import Image
    d = f"{LIB}/{DOCS[doc][0]}"; tmp = os.environ.get('TMPDIR', '/tmp').rstrip('/') + '/fakty1512'; os.makedirs(tmp, exist_ok=True)
    out = f'{tmp}/{DOCS[doc][0]}-{n}'
    if os.path.exists(f'{d}/book.djvu'):
        if not os.path.exists(out + '.pnm'):
            subprocess.run(['ddjvu', '-format=pnm', f'-page={n}', '-scale=150', f'{d}/book.djvu', out + '.pnm'], check=True, capture_output=True)
        im = Image.open(out + '.pnm')
    else:
        png = next((f'{tmp}/{x}' for x in os.listdir(tmp) if x.startswith(f'{DOCS[doc][0]}-{n}-') and x.endswith('.png')), None)
        if not png:
            subprocess.run(['pdftoppm', '-r', '150', '-f', str(n), '-l', str(n), '-png', f'{d}/book.pdf', out], check=True, capture_output=True)
            png = next(f'{tmp}/{x}' for x in os.listdir(tmp) if x.startswith(f'{DOCS[doc][0]}-{n}-') and x.endswith('.png'))
        im = Image.open(png)
    im = im.convert('L'); im.thumbnail((1500, 2100)); buf = io.BytesIO(); im.save(buf, 'JPEG', quality=80)
    return base64.b64encode(buf.getvalue()).decode()

def images(f):
    n = (f['source_page_index'] or 0) + DOCS[f['source_document_id']][1]; out = []
    for p in (n, n + 1):
        try: out.append({'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/jpeg', 'data': render(f['source_document_id'], p)}})
        except Exception: pass
    return out

ASK = """На картинках скан страницы книги и следующей за ней. Найди на скане эту цитату и проверь факт.
Фамилия: {family}. Вид факта: {kind} (migration — переселение, event — событие, monument — памятник рода, village — село или место, связанное с фамилией).
Пересказ на сайте: «{summary}»
Цитата: «{quote}»
1) found: есть ли цитата на скане (сравни по скану, а не по смыслу; мелкие расхождения распознавания не в счёт);
2) meaning_ok: пересказ говорит то же, что цитата на скане, про эту фамилию, без догадок и добавлений; вид факта верен; для памятника источник прямо говорит, что он построен фамилией, принадлежит ей, родовой, или фамилия названа в описании самого памятника; для села источник прямо связывает место с фамилией;
3) meaning_error: если meaning_ok=false, коротко что не так;
4) ocr_fix: если цитата расходится со сканом в буквах (названия, фамилии), список «в цитате X, на скане Y», иначе [].
Ответ только JSON: {{"found": true|false, "meaning_ok": true|false, "meaning_error": "...", "ocr_fix": []}}"""

def scan30(stage):
    import anthropic
    rows = passed(stage)
    if stage == 'sc':  # уже сверены со сканом целиком; выборка только как контроль, не нужна
        print('scan_checked: каждая цитата уже сверена со сканом, выборка не нужна'); return
    guard(30 * 0.02, f'scan30_{stage}')
    random.seed(1512); sample = random.sample(rows, min(30, len(rows))); u = {'input': 0, 'output': 0}
    c = anthropic.Anthropic()
    def one(f):
        m = c.messages.create(model=MODEL, max_tokens=1500, extra_body={'thinking': {'type': 'between_tools'}},
            messages=[{'role': 'user', 'content': images(f) + [{'type': 'text', 'text': ASK.format(family=f['family_name_in_book'], kind=f['kind'], summary=f['summary'], quote=f['quote'])}]}])
        u['input'] += m.usage.input_tokens; u['output'] += m.usage.output_tokens
        t = ''.join(b.text for b in m.content if b.type == 'text')
        try: x = json.loads(t[t.index('{'):t.rindex('}') + 1])
        except Exception: x = {'found': False, 'raw': t[:300]}
        return {'id': f['id'], 'doc': DOCS[f['source_document_id']][0], 'printed_page': f['printed_page'], 'family': f['family_name_in_book'], 'kind': f['kind'], 'summary': f['summary'], 'quote': f['quote'], **x}
    with ThreadPoolExecutor(6) as ex: res = list(ex.map(one, sample))
    spend(f'scan30_{stage}', u['input'] * 2 / 1e6 + u['output'] * 10 / 1e6, u)
    errs = [r for r in res if not (r.get('found') and r.get('meaning_ok'))]
    json.dump({'items': res, 'errors': len(errs), 'passed': len(errs) <= 2}, open(f'{OUT}/scan30_{stage}.json', 'w'), ensure_ascii=False, indent=1)
    for r in errs: print('  ОШИБКА', r['doc'], r['printed_page'], r['family'], r['kind'], 'не найдена' if not r.get('found') else r.get('meaning_error'))
    print('выборка', len(res), 'ошибок', len(errs), 'ПОРОГ ПРОЙДЕН' if len(errs) <= 2 else 'ПОРОГ НЕ ПРОЙДЕН')

CHECK = """Для каждого факта ответь на два вопроса.
1) extra: есть ли в пересказе (summary) что-то, чего нет в цитате (quote): место, имя, дата, число, вывод, родство? Переформулировка и падежи не в счёт, фамилия страницы (family) не в счёт.
2) living: названо ли в цитате по имени конкретное частное лицо, которое может быть живо сейчас (действует «в наши дни», «ныне», «сейчас», родилось после 1925 года, современный информатор, хранитель, житель)? Исторические лица (до XX века), предки, публичные лица по должности не в счёт.
Ответ только JSON: {"verdicts":[{"id":"...","extra":true|false,"what":"что добавлено","living":true|false,"who":"кто"}]}"""

def check(stage):
    rows = passed(stage)
    guard(len(rows) * 0.0012, f'check_{stage}')
    reqs = []
    for k in range(0, len(rows), 20):
        text = '\n\n'.join(json.dumps({'id': f['id'], 'family': f['family_name_in_book'], 'summary': f['summary'], 'quote': f['quote']}, ensure_ascii=False) for f in rows[k:k+20])
        reqs.append({'custom_id': f'g{k:05d}', 'params': {'model': MODEL, 'max_tokens': 4000, 'thinking': {'type': 'between_tools'}, 'system': CHECK, 'messages': [{'role': 'user', 'content': 'Факты:\n\n' + text}]}})
    v = verdicts(run_batch(reqs, f'check_{stage}').values())
    json.dump(v, open(f'{OUT}/check_{stage}.json', 'w'), ensure_ascii=False, indent=1)
    print('вердиктов', len(v), 'из', len(rows), 'только цитата', sum(1 for x in v.values() if x.get('extra')), 'живые', [(k[:8], x.get('who')) for k, x in v.items() if x.get('living')])

def publish(stage):
    cand = json.load(open(f'{OUT}/cand_{stage}.json'))
    if stage != 'sc':
        s = json.load(open(f'{OUT}/scan30_{stage}.json'))
        if not s['passed']: raise SystemExit('выборка со сканом не прошла порог, не публикую')
    chk = json.load(open(f'{OUT}/check_{stage}.json'))
    sec = json.load(open(f'{OUT}/second_{stage}.json')) if stage == 'qf' else {}
    st = {'published': 0, 'quote_only': 0, 'living': 0, 'no_answer': 0, 'rejected_second': 0}
    if stage == 'qf':  # второй проход «нет» -> rejected с причиной
        for r in cand['keep']:
            v = sec.get(r['id'])
            if v and not v.get('ok'):
                patch(r['id'], {'status': 'rejected', 'reject_reason': ('второй проход 15.12: ' + (v.get('reason') or ''))[:1000]}); st['rejected_second'] += 1
    for r in passed(stage):
        v = chk.get(r['id'])
        if not v: st['no_answer'] += 1; continue
        if v.get('living'): st['living'] += 1; continue
        body = {'source_page_index': r['source_page_index']} if r.get('page_located') else {}
        ref = {**(r.get('site_ref') or {}), 'quote_only': bool(v.get('extra')), 'extra': v.get('what') if v.get('extra') else None, 'published': '2026-12-15', 'pipeline': f'fakty-1512/{stage}'}
        try: patch(r['id'], {**body, 'status': 'published', 'site_ref': ref})
        except urllib.error.HTTPError as e:
            print('ошибка записи', r['id'], e.code); continue
        st['published'] += 1; st['quote_only'] += bool(v.get('extra'))
    json.dump(st, open(f'{OUT}/publish_{stage}.json', 'w')); print(STATUS[stage], st)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    {'select': select, 'locate': locate, 'second': second, 'scan30': scan30, 'check': check, 'publish': publish}[sys.argv[1]](sys.argv[2])
