"""Публикация book_facts (задание 10.12, п. 2): отбор, повторы, выборка 30 для сверки со сканом, запись.
SB=... python3 -I scripts/razbor/book_facts_publish.py select   -> data/razbor/publish/candidates.json
Только книги с нормальным текстом, типы migration/event/monument, статус second_pass/scan_checked, фамилия по точному ключу."""
import json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
OUT = 'data/razbor/publish'
env = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
URL = env['VITE_SUPABASE_URL'].strip('"'); KEY = os.environ['SB']
H = {'apikey': KEY, 'Authorization': f'Bearer {KEY}', 'Content-Type': 'application/json'}
BOOKS = ['gutnov-2012', 'veka-1', 'veka-2'] + [f'marzoev-{i}' for i in range(1, 7)]

def get(path):
    out, a = [], 0
    while True:
        d = json.load(urllib.request.urlopen(urllib.request.Request(f"{URL}/rest/v1/{path}", headers={**H, 'Range': f'{a}-{a+999}'})))
        out += d
        if len(d) < 1000: return out
        a += 1000

norm = lambda s: re.sub(r'[^а-яёæӕa-z0-9]+', ' ', (s or '').lower().replace('ё', 'е')).strip()
words = lambda s: {w[:6] for w in norm(s).split() if len(w) >= 4}

def covered(a, b):
    """Доля значимых слов a, которые есть в b."""
    wa = words(a)
    return len(wa & words(b)) / len(wa) if wa else 0

def select():
    lf = ','.join(f'"batch-facts/{b}"' for b in BOOKS)
    rows = get('book_facts?select=id,family_id,family_name_in_book,kind,summary,quote,source_document_id,printed_page,source_page_index,status,loaded_from,site_ref'
               f'&loaded_from=in.({urllib.parse.quote(lf)})&kind=in.(migration,event,monument)&status=in.(second_pass,scan_checked)&family_id=not.is.null')
    fams = sorted({r['family_id'] for r in rows})
    cards = []
    for i in range(0, len(fams), 150):
        ids = ','.join(fams[i:i+150])
        cards += get(f'surname_cards?select=id,family_id,title,summary,source_title&status=eq.published&family_id=in.({ids})')
    by_fam = {}
    for c in cards: by_fam.setdefault(c['family_id'], []).append(c)
    keep, dup_card, dup_fact = [], [], []
    seen = {}
    order = {'monument': 0, 'migration': 1, 'event': 2}
    for r in sorted(rows, key=lambda r: (r['family_id'], order[r['kind']], -len(r['quote']))):
        q = norm(r['quote'])
        hit = next((c for c in by_fam.get(r['family_id'], []) if q in norm(c['summary']) or covered(r['quote'], c['summary']) >= 0.6), None)
        if hit:
            dup_card.append({**r, 'dup_of_card': hit['id'], 'card_summary': hit['summary']}); continue
        prev = next((p for p in seen.get(r['family_id'], []) if q in norm(p['quote']) or norm(p['quote']) in q or covered(r['quote'], p['quote']) >= 0.8), None)
        if prev:
            dup_fact.append({**r, 'dup_of_fact': prev['id']}); continue
        seen.setdefault(r['family_id'], []).append(r); keep.append(r)
    stat = {}
    for r in keep:
        k = (r['loaded_from'].split('/')[1], r['kind']); stat[k] = stat.get(k, 0) + 1
    json.dump({'keep': keep, 'dup_card': dup_card, 'dup_fact': dup_fact}, open(f'{OUT}/candidates.json', 'w'), ensure_ascii=False, indent=1)
    print('всего', len(rows), 'оставлено', len(keep), 'повтор карточки', len(dup_card), 'повтор факта', len(dup_fact), 'фамилий', len({r['family_id'] for r in keep}))
    for k in sorted(stat): print(' ', k, stat[k])


# Проход «пересказ без добавлений»: всё, чего нет в цитате (место, имя, дата), — пересказ не показываем, только цитату.
EXTRA = """Для каждого факта сравни пересказ (summary) с цитатой (quote). Есть ли в пересказе что-то, чего нет в цитате:
место, имя, дата, число, вывод, родство? Переформулировка и падежи не в счёт, фамилия страницы (family) не в счёт.
Ответ только JSON: {"verdicts":[{"id":"...","extra":true|false,"what":"что добавлено"}]}"""
def ex_send():
    import anthropic
    keep = json.load(open(f'{OUT}/{os.environ.get("CAND", "candidates")}.json'))['keep']; reqs = []
    for k in range(0, len(keep), 20):
        text = '\n\n'.join(json.dumps({'id': f['id'], 'family': f['family_name_in_book'], 'summary': f['summary'], 'quote': f['quote']}, ensure_ascii=False) for f in keep[k:k+20])
        reqs.append({'custom_id': f'g{k:05d}', 'params': {'model': 'claude-sonnet-5-5', 'max_tokens': 3000, 'thinking': {'type': 'between_tools'},
                     'system': EXTRA, 'messages': [{'role': 'user', 'content': 'Факты:\n\n' + text}]}})
    b = anthropic.Anthropic().messages.batches.create(requests=reqs); open(f'{OUT}/batch_id_extra' + os.environ.get('SUF', ''), 'w').write(b.id); print(b.id, len(reqs))
def ex_fetch():
    import anthropic, time
    c = anthropic.Anthropic(); bid = open(f'{OUT}/batch_id_extra' + os.environ.get('SUF', '')).read().strip()
    while c.messages.batches.retrieve(bid).processing_status != 'ended': time.sleep(30)
    v, u = {}, {'input': 0, 'output': 0}
    for r in c.messages.batches.results(bid):
        if r.result.type != 'succeeded': continue
        m = r.result.message; u['input'] += m.usage.input_tokens; u['output'] += m.usage.output_tokens
        t = ''.join(b.text for b in m.content if b.type == 'text')
        try:
            for x in json.loads(t[t.index('{'):t.rindex('}') + 1])['verdicts']: v[x['id']] = x
        except Exception: pass
    cost = u['input'] / 1e6 + u['output'] * 5 / 1e6
    json.dump({'usage': u, 'cost': cost, 'verdicts': v}, open(f'{OUT}/extra' + os.environ.get('SUF', '') + '.json', 'w'), ensure_ascii=False, indent=1)
    print(u, 'cost $%.2f' % cost, 'вердиктов', len(v), 'с добавлениями', sum(1 for x in v.values() if x.get('extra')))

def publish():
    """status published; site_ref.quote_only — пересказ с добавлениями (проход extra, сверка 30); правки распознавания по скану."""
    keep = json.load(open(f'{OUT}/candidates.json'))['keep']
    extra = json.load(open(f'{OUT}/extra.json'))['verdicts']
    scan = {x['id']: x for x in json.load(open(f'{OUT}/sverka30.json'))['items']}
    FIX = {'Рее': 'Рес'}  # Каллаговы, Гутнов 2012, с. 247: на скане «с. Рес»
    n = qo = 0
    for r in keep:
        s = scan.get(r['id']); ref = dict(r.get('site_ref') or {})
        quote_only = bool(extra.get(r['id'], {}).get('extra')) or bool(s and not s.get('meaning_ok') and r['family_name_in_book'] != 'Каллаговы')
        body = {'status': 'published'}
        if r['family_name_in_book'] == 'Каллаговы' and s:
            for a, b in FIX.items():
                body['quote'] = r['quote'].replace(a, b); body['summary'] = r['summary'].replace(a, b)
        ref.update({'quote_only': quote_only, 'published': '2026-12-10', 'extra': extra.get(r['id'], {}).get('what') if quote_only else None})
        if s: ref['scan_1012'] = {'found': s.get('found'), 'meaning_ok': s.get('meaning_ok'), 'error': s.get('meaning_error')}
        body['site_ref'] = ref
        urllib.request.urlopen(urllib.request.Request(f"{URL}/rest/v1/book_facts?id=eq.{r['id']}", data=json.dumps(body).encode(), headers={**H, 'Prefer': 'return=minimal'}, method='PATCH'))
        n += 1; qo += quote_only
    print('опубликовано', n, 'только цитата', qo)

LIVING = """Для каждой цитаты ответь: названо ли в ней по имени конкретное частное лицо, которое может быть живо сейчас
(действует «в наши дни», «ныне», «сейчас», родилось после 1925 года, современный информатор, хранитель, житель)?
Исторические лица (до XX века), предки, публичные лица по должности (генерал, министр, глава) — не в счёт.
Ответ только JSON: {"verdicts":[{"id":"...","living":true|false,"who":"кто"}]}"""
def lv_send(path=None):
    import anthropic
    rows = json.load(open(sys.argv[2])); reqs = []
    for k in range(0, len(rows), 25):
        text = '\n\n'.join(json.dumps({'id': f['id'], 'quote': f.get('quote_scan') or f['quote']}, ensure_ascii=False) for f in rows[k:k+25])
        reqs.append({'custom_id': f'g{k:05d}', 'params': {'model': 'claude-sonnet-5-5', 'max_tokens': 3000, 'thinking': {'type': 'between_tools'},
                     'system': LIVING, 'messages': [{'role': 'user', 'content': 'Цитаты:\n\n' + text}]}})
    c = anthropic.Anthropic(); b = c.messages.batches.create(requests=reqs)
    while c.messages.batches.retrieve(b.id).processing_status != 'ended': time.sleep(30)
    v, u = {}, {'input': 0, 'output': 0}
    for r in c.messages.batches.results(b.id):
        if r.result.type != 'succeeded': continue
        m = r.result.message; u['input'] += m.usage.input_tokens; u['output'] += m.usage.output_tokens
        t = ''.join(x.text for x in m.content if x.type == 'text')
        try:
            for x in json.loads(t[t.index('{'):t.rindex('}') + 1])['verdicts']: v[x['id']] = x
        except Exception: pass
    cost = u['input'] / 1e6 + u['output'] * 5 / 1e6
    json.dump({'cost': cost, 'verdicts': v}, open(sys.argv[3], 'w'), ensure_ascii=False, indent=1)
    print('cost $%.2f' % cost, len(v), 'живые', [(x['id'][:8], x.get('who')) for x in v.values() if x.get('living')])

def tt_write():
    """П. 3: текст цитаты и пересказа со скана; не найдено или смысл не тот -> rejected. Фамилия — варианты для family_key в SQL."""
    rows = {r['id']: r for r in json.load(open(f'{OUT}/tt.json'))}
    sc = json.load(open(f'{OUT}/tt_scan.json'))['items']
    def variants(n):
        n = (n or '').strip(); out = []
        m = re.search(r'\(([^)]+)\)', n)
        if m: out.append(m.group(1).strip())
        base = re.sub(r'\s*\([^)]*\)', '', n).strip(); out.append(base)
        k = re.sub('[ҚҞҜҠ]', 'К', re.sub('[қҟҝҡ]', 'к', base))
        if k != base: out.append(k)
        return [x for x in dict.fromkeys(out) if x]
    st = {}
    for fid, x in sc.items():
        r = rows[fid]; ref = dict(r.get('site_ref') or {})
        ref['scan_1012'] = {'found': x.get('found'), 'meaning_ok': x.get('meaning_ok'), 'error': x.get('error'), 'family_on_scan': x.get('family_on_scan')}
        if x.get('found') and x.get('meaning_ok') and (x.get('quote_from_scan') or '').strip():
            ref.update({'quote_ocr': r['quote'], 'summary_ocr': r['summary'], 'village': (x.get('village') or None), 'name_variants': variants(x.get('family_on_scan'))})
            body = {'quote': x['quote_from_scan'].strip()[:2000], 'summary': (x.get('summary_from_scan') or r['summary']).replace(' — ', ', ').replace('—', ',').strip()[:400], 'site_ref': ref}
            kind = 'ok'
        else:
            body = {'status': 'rejected', 'reject_reason': ('сверка со сканом 10.12: ' + (x.get('error') or ('не найдена на скане' if not x.get('found') else 'смысл не подтверждён')))[:1000], 'site_ref': ref}
            kind = 'rejected'
        try:
            urllib.request.urlopen(urllib.request.Request(f"{URL}/rest/v1/book_facts?id=eq.{fid}", data=json.dumps(body).encode(), headers={**H, 'Prefer': 'return=minimal'}, method='PATCH'))
        except urllib.error.HTTPError as e:
            if e.code != 409: raise
            body = {'status': 'rejected', 'reject_reason': 'сверка со сканом 10.12: повтор другого факта той же страницы', 'site_ref': ref}
            urllib.request.urlopen(urllib.request.Request(f"{URL}/rest/v1/book_facts?id=eq.{fid}", data=json.dumps(body).encode(), headers={**H, 'Prefer': 'return=minimal'}, method='PATCH'))
            kind = 'dup'
        st[kind] = st.get(kind, 0) + 1
    print(st)

def tt_select():
    lf = urllib.parse.quote('("batch-facts/tmenov","batch-facts/tsagaeva-1","batch-facts/tsagaeva-2")')
    rows = get(f'book_facts?select=id,family_id,family_name_in_book,kind,summary,quote,printed_page,source_page_index,status,loaded_from,site_ref&loaded_from=in.{lf}&status=eq.scan_checked&family_id=not.is.null')
    fams = sorted({r['family_id'] for r in rows}); cards, pub = [], []
    for i in range(0, len(fams), 150):
        ids = ','.join(fams[i:i+150])
        cards += get(f'surname_cards?select=id,family_id,summary&status=eq.published&family_id=in.({ids})')
        pub += get(f'book_facts?select=id,family_id,quote&status=eq.published&family_id=in.({ids})')
    by_fam, seen = {}, {}
    for c in cards: by_fam.setdefault(c['family_id'], []).append(c)
    for p in pub: seen.setdefault(p['family_id'], []).append(p)
    keep, dup_card, dup_fact = [], [], []
    for r in sorted(rows, key=lambda r: (r['family_id'], r['kind'], -len(r['quote']))):
        q = norm(r['quote'])
        hit = next((c for c in by_fam.get(r['family_id'], []) if q in norm(c['summary']) or covered(r['quote'], c['summary']) >= 0.6), None)
        if hit: dup_card.append({**r, 'dup_of_card': hit['id']}); continue
        prev = next((p for p in seen.get(r['family_id'], []) if q in norm(p['quote']) or norm(p['quote']) in q or covered(r['quote'], p['quote']) >= 0.8), None)
        if prev: dup_fact.append({**r, 'dup_of_fact': prev['id']}); continue
        seen.setdefault(r['family_id'], []).append(r); keep.append(r)
    json.dump({'keep': keep, 'dup_card': dup_card, 'dup_fact': dup_fact}, open(f'{OUT}/tt_candidates.json', 'w'), ensure_ascii=False, indent=1)
    json.dump([{'id': r['id'], 'quote': r['quote']} for r in keep], open(f'{OUT}/lv_in_3.json', 'w'), ensure_ascii=False)
    stat = {}
    for r in keep: k = (r['loaded_from'].split('/')[1], r['kind']); stat[k] = stat.get(k, 0) + 1
    print('всего', len(rows), 'оставлено', len(keep), 'повтор карточки', len(dup_card), 'повтор факта', len(dup_fact), 'фамилий', len({r['family_id'] for r in keep}), 'с селом', sum(1 for r in keep if (r.get('site_ref') or {}).get('village')), stat)

def tt_publish():
    keep = json.load(open(f'{OUT}/tt_candidates.json'))['keep']
    extra = json.load(open(f'{OUT}/extra_tt.json'))['verdicts']
    living = {k for k, v in json.load(open(f'{OUT}/lv_3.json'))['verdicts'].items() if v.get('living')}
    n = qo = 0
    for r in keep:
        if r['id'] in living: continue
        quote_only = bool(extra.get(r['id'], {}).get('extra'))
        ref = {**(r.get('site_ref') or {}), 'quote_only': quote_only, 'published': '2026-12-10', 'extra': extra.get(r['id'], {}).get('what') if quote_only else None}
        urllib.request.urlopen(urllib.request.Request(f"{URL}/rest/v1/book_facts?id=eq.{r['id']}", data=json.dumps({'status': 'published', 'site_ref': ref}).encode(), headers={**H, 'Prefer': 'return=minimal'}, method='PATCH'))
        n += 1; qo += quote_only
    print('опубликовано', n, 'только цитата', qo, 'снято (живые)', len(living))

if __name__ == '__main__':
    {'select': select, 'ex_send': ex_send, 'ex_fetch': ex_fetch, 'publish': publish, 'lv_send': lv_send, 'tt_write': tt_write, 'tt_select': tt_select, 'tt_publish': tt_publish}[sys.argv[1]]()
