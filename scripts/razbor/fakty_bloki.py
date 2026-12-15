"""Блоки «Происхождение», «Родственные фамилии», «Известные люди» (решение владельца 15.12.2026).
Бюджет: остаток из $10 (общий журнал data/razbor/fakty-1512/rashod.json).
  SB=... python3 -I scripts/razbor/fakty_bloki.py select            отбор: фамилия по ключу, страница скана по тексту, повторы
  python3 -I scripts/razbor/fakty_bloki.py calib                    сдвиг страницы скана у книг (по тексту страницы)
  ANTHROPIC_API_KEY=... ... edit origin|kinship|person              редактор (Batch API): годится ли, родство, человек
  ANTHROPIC_API_KEY=... ... scan30 origin|kinship|person            30 случайных со сканом, порог не больше 2 ошибок
  SB=... ... publish origin|kinship|person
Имена как в источнике, без имён из переписей, без длинного тире."""
import json, os, re, sys, time, random, subprocess, collections, urllib.request
sys.path.insert(0, 'scripts'); sys.path.insert(0, 'scripts/razbor')
from lostosetia_families import key
import fakty_1512 as F

OUT = 'data/razbor/fakty-1512'
KINDS = ('origin', 'kinship', 'person')
F.DOCS.update({
    '26dcb507-59cb-4169-af1e-da0ce809b04d': ('chelekhsaty-osetiya-i-osetiny-2009', 0),
    'aac7ca97-131a-4537-8407-8875a2d4c6ef': ('genealogiya-narodov-kavkaza-7-2015', 0),
    '783706b8-846a-4875-bb68-6d6a3fc1a1ac': ('genealogiya-narodov-kavkaza-8-2016', 0),
    'f14d4328-1645-4f2b-ab3d-b65181f5ef24': ('genealogiya-narodov-kavkaza-9-2017', 0),
    '0b599008-20ac-480f-b3c9-65eef262eb4a': ('genealogiya-narodov-kavkaza-10-2018', 0),
    '41201146-f6a4-4691-8ac6-e0990a39ae2c': ('genealogiya-narodov-kavkaza-11-2019', 0),
    '4d4000bf-8d62-4845-b6c9-91c52ef3918d': ('genealogiya-narodov-kavkaza-12-2024', 0),
    '1ea1ae0c-e699-4716-9fbc-57f7fcc9492f': ('marzoev-tagaurskie-knyazya-2018', 0),
})
if os.path.exists(f'{OUT}/calib.json'):
    for d, off in json.load(open(f'{OUT}/calib.json')).items():
        if d in F.DOCS and off is not None: F.DOCS[d] = (F.DOCS[d][0], off)
GUTNOV = 'fdb9ed6f-dbbe-49ec-a8ed-5bb515cc634a'
PLURAL = re.compile(r'(ы|тæ|та|те|ти|ӕ)$', re.I)
n2 = lambda t: re.sub(r'\s+', ' ', (t or '').replace('­', '').replace('-\n', '')).strip().lower()

def fam_index():
    fam = F.get('families?select=id,name,slug&order=id'); al = F.get('family_aliases?select=family_id,alias,alias_key&order=alias')
    idx = collections.defaultdict(set)
    for f in fam: idx[key(f['name'])].add(f['id'])
    for a in al: idx[a['alias_key'] or key(a['alias'])].add(a['family_id'])
    return idx, {f['id']: f for f in fam}

def match(idx, name):
    name = (name or '').strip()
    if not name or not PLURAL.search(name): return None  # имя предка («Мизур», «Сидамон») не фамилия
    ids = idx.get(key(name), set())
    return next(iter(ids)) if len(ids) == 1 else None

def select():
    idx, fams = fam_index()
    rows = F.get(f'book_facts?select=id,family_id,family_name_in_book,kind,summary,quote,printed_page,source_page_index,source_document_id,status,loaded_from,site_ref'
                 f'&status=in.(quote_found,second_pass)&kind=in.({",".join(KINDS)})&order=id')
    st = collections.Counter()
    for r in rows:
        if not r['family_id']:
            m = match(idx, r['family_name_in_book'])
            if m: r['family_id'] = m; r['family_matched'] = True; st['фамилия по ключу'] += 1
    rows = [r for r in rows if r['family_id'] and r['source_document_id'] in F.DOCS and (r['quote'] or '').strip()]
    pages = {}
    for d in sorted({r['source_document_id'] for r in rows}):
        pages[d] = [(p['page_index'], n2(p['content'])) for p in F.get(f'source_pages?select=page_index,content&document_id=eq.{d}&order=page_index')]
    for r in rows:
        q = n2(r['quote'])
        if r['source_page_index'] is not None: continue
        hit = next((i for i, c in pages[r['source_document_id']] if q[:120] in c), None)
        if hit is None and len(q) > 60: hit = next((i for i, c in pages[r['source_document_id']] if q[:60] in c), None)
        if hit is not None: r['source_page_index'] = hit; r['page_located'] = True; st['страница по тексту'] += 1
    nopage = [r for r in rows if r['source_page_index'] is None]; rows = [r for r in rows if r['source_page_index'] is not None]
    # повторы: та же цитата у той же фамилии того же вида
    seen, keep, dup = set(), [], []
    for r in sorted(rows, key=lambda r: (r['source_document_id'] != GUTNOV, -len(r['quote']))):
        k = (r['family_id'], r['kind'], n2(r['quote'])[:150])
        if k in seen: dup.append(r['id']); continue
        seen.add(k); keep.append(r)
    out = {k: [r for r in keep if r['kind'] == k] for k in KINDS}
    json.dump({**out, 'dup': dup, 'nopage': [r['id'] for r in nopage]}, open(f'{OUT}/bloki_cand.json', 'w'), ensure_ascii=False, indent=1)
    print(dict(st), 'без страницы', len(nopage), 'повторов', len(dup), {k: len(v) for k, v in out.items()}, 'фамилий', len({r['family_id'] for r in keep}))

def calib():
    """Сдвиг: страница source_pages[idx] совпадает с текстом страницы скана idx+off (pdftotext / djvutxt)."""
    res = {}
    for d, (dirn, off0) in F.DOCS.items():
        pdir = f'{F.LIB}/{dirn}'
        pg = F.get(f'source_pages?select=page_index,content&document_id=eq.{d}&page_index=gte.40&page_index=lte.60&order=page_index')
        pg = [p for p in pg if len(n2(p['content'])) > 400]
        if not pg: res[d] = None; continue
        p = pg[len(pg) // 2]; probe = n2(p['content'])[100:160]; found = None
        for off in (0, 1, 2, -1, 3):
            n = p['page_index'] + off
            if n < 1: continue
            if os.path.exists(f'{pdir}/book.pdf'):
                t = subprocess.run(['pdftotext', '-f', str(n), '-l', str(n), '-layout', f'{pdir}/book.pdf', '-'], capture_output=True, text=True).stdout
            else:
                t = subprocess.run(['djvutxt', f'--page={n}', f'{pdir}/book.djvu'], capture_output=True, text=True).stdout
            t = n2(t)
            if probe[:40] in t or (len(set(probe.split()) & set(t.split())) >= 0.7 * len(set(probe.split())) and len(t) > 200):
                found = off; break
        res[d] = found; print(dirn, 'сдвиг', found)
    json.dump(res, open(f'{OUT}/calib.json', 'w'), indent=1)

ORIGIN = """Ты редактор. Для каждого факта о происхождении фамилии проверь по одной лишь цитате:
1) ok: цитата прямо говорит о происхождении этой фамилии (family): от кого (предок, другая фамилия), откуда пришли, как образовалась; предание тоже годится, если источник его приводит. Не годится: цитата не про эту фамилию, догадка, просто перечень фамилий без слов о происхождении, имена людей из переписи, суд и преступления;
2) line: одна фраза простым языком, пересказ цитаты без добавлений (ничего, чего нет в цитате). Пометки источника («по преданию», «по другой версии», «по родословной», «согласно фамильному преданию») сохрани. Без длинного тире «—». Имена как в цитате;
3) related: если цитата прямо называет другую фамилию, от которой произошла эта, или от которой она ветвь, или родственную ей (æрвадæлтæ, «родственные», «произошли от», «одного корня»), её название во множественном числе, именительный падеж («Царазоновы»), иначе null. Имя предка-человека (Царазон, Сидамон) не фамилия;
4) relation: для related одно из «от» (эта фамилия произошла от related), «ветвь» (ветвь related), «родственны»; иначе null;
5) living: названо ли по имени частное лицо, которое может быть живо сейчас (информатор, рассказчик, «ныне», родился после 1925 года).
Ответ только JSON: {"verdicts":[{"id":"...","ok":true|false,"reason":"коротко","line":"...","related":"..."|null,"relation":"от"|"ветвь"|"родственны"|null,"living":true|false}]}"""

KINSHIP = """Ты редактор. Для каждого факта о родстве фамилий проверь по одной лишь цитате:
1) ok: цитата прямо называет родство этой фамилии (family) с другой фамилией: æрвадæлтæ, «родственные», «произошли от», «ветвь», «от одного предка», «братья основали фамилии X и Y». Не годится: просто соседи, жили в одном селе, перечень без слов о родстве, догадка;
2) related: другая фамилия, которую цитата называет родственной, во множественном числе, именительный падеж («Тедеевы»). Если в цитате несколько, верни ту, что указана в summary, иначе первую;
3) relation: «от» (family произошла от related), «ветвь» (family ветвь related), «родственны» (родство без направления);
4) line: одна фраза простым языком, пересказ цитаты без добавлений, без длинного тире «—», имена как в цитате;
5) living: названо ли по имени частное лицо, которое может быть живо сейчас.
Ответ только JSON: {"verdicts":[{"id":"...","ok":true|false,"reason":"коротко","related":"..."|null,"relation":"от"|"ветвь"|"родственны"|null,"line":"...","living":true|false}]}"""

PERSON = """Ты редактор блока «Известные люди» на странице фамилии. Для каждого факта о человеке по одной лишь цитате и пересказу:
1) ok: человек этой фамилии (family) известен чем-то общественно значимым и это видно из цитаты: исторический деятель, военный, офицер, герой войны, учёный, врач, педагог, писатель, поэт, художник, артист, спортсмен, священник, государственный или общественный деятель, основатель рода или фамилии из книги. Не годится (ok=false): информант, рассказчик, автор воспоминаний для книги; человек из прошения, жалобы, заявления, посемейного или именного списка, переписи; житель, упомянутый просто так; осуждённый, преступник, человек, известный судом или убийством; частное лицо, которое может быть живо сейчас;
2) person: имя ровно как в источнике (как в цитате), без лишнего;
3) line: одна строка, за что человек известен, словами источника, без добавлений, без длинного тире «—», до 160 знаков. Годы жизни, если они есть в цитате, в начале через запятую не нужно, их отдельно;
4) years: годы жизни из цитаты (например «1895–1938») или null;
5) reason: если ok=false, коротко почему.
Ответ только JSON: {"verdicts":[{"id":"...","ok":true|false,"reason":"...","person":"...","line":"...","years":"..."|null}]}"""
PROMPTS = {'origin': ORIGIN, 'kinship': KINSHIP, 'person': PERSON}

def cand(kind):
    return json.load(open(f'{OUT}/bloki_cand.json'))[kind]

def edit(kind):
    rows = cand(kind)
    F.guard(len(rows) * 0.0013, f'edit_{kind}')
    reqs = []
    for k in range(0, len(rows), 20):
        text = '\n\n'.join(json.dumps({'id': f['id'], 'family': f['family_name_in_book'], 'summary': f['summary'], 'quote': f['quote']}, ensure_ascii=False) for f in rows[k:k+20])
        reqs.append({'custom_id': f'g{k:05d}', 'params': {'model': F.MODEL, 'max_tokens': 6000, 'thinking': {'type': 'between_tools'}, 'system': PROMPTS[kind], 'messages': [{'role': 'user', 'content': 'Факты:\n\n' + text}]}})
    v = F.verdicts(F.run_batch(reqs, f'edit_{kind}').values())
    json.dump(v, open(f'{OUT}/edit_{kind}.json', 'w'), ensure_ascii=False, indent=1)
    print(kind, 'вердиктов', len(v), 'из', len(rows), 'да', sum(1 for x in v.values() if x.get('ok') and not x.get('living')), 'с родством', sum(1 for x in v.values() if x.get('ok') and x.get('related')))

def passed(kind):
    v = json.load(open(f'{OUT}/edit_{kind}.json'))
    return [{**r, 'v': v[r['id']]} for r in cand(kind) if v.get(r['id'], {}).get('ok') and not v[r['id']].get('living')]

ASK = """На картинках скан страницы книги и следующей за ней. Найди на скане эту цитату и проверь факт.
Фамилия: {family}. Блок на сайте: {block}.
Что сайт покажет: «{shown}»
Цитата: «{quote}»
1) found: есть ли цитата на скане (сравни по скану; мелкие расхождения распознавания не в счёт);
2) meaning_ok: то, что покажет сайт, говорит то же, что цитата на скане, про эту фамилию, без добавлений; {extra}
3) meaning_error: если meaning_ok=false, коротко что не так.
Ответ только JSON: {{"found": true|false, "meaning_ok": true|false, "meaning_error": "..."}}"""
BLOCK = {'origin': ('Происхождение фамилии', 'это версия происхождения этой фамилии.'),
         'kinship': ('Родственные фамилии', 'источник прямо называет родство этих фамилий.'),
         'person': ('Известные люди', 'имя как на скане, человек этой фамилии и известен тем, что написано.')}

def shown(r):
    v = r['v']
    if r['kind'] == 'person': return f"{v.get('person')}{', ' + v['years'] if v.get('years') else ''}: {v.get('line')}"
    s = v.get('line') or ''
    if v.get('related'): s += f" (родство: {r['family_name_in_book']} {v.get('relation')} {v['related']})"
    return s

def scan30(kind):
    import anthropic
    rows = passed(kind)
    F.guard(30 * 0.02, f'scan30_{kind}')
    random.seed(15120 + KINDS.index(kind)); sample = random.sample(rows, min(30, len(rows))); u = {'input': 0, 'output': 0}
    c = anthropic.Anthropic()
    def one(f):
        b, extra = BLOCK[kind]
        m = c.messages.create(model=F.MODEL, max_tokens=1500, extra_body={'thinking': {'type': 'between_tools'}},
            messages=[{'role': 'user', 'content': F.images(f) + [{'type': 'text', 'text': ASK.format(family=f['family_name_in_book'], block=b, shown=shown(f), quote=f['quote'], extra=extra)}]}])
        u['input'] += m.usage.input_tokens; u['output'] += m.usage.output_tokens
        t = ''.join(x.text for x in m.content if x.type == 'text')
        try: x = json.loads(t[t.index('{'):t.rindex('}') + 1])
        except Exception: x = {'found': False, 'raw': t[:300]}
        return {'id': f['id'], 'doc': F.DOCS[f['source_document_id']][0], 'page_index': f['source_page_index'], 'printed_page': f['printed_page'], 'family': f['family_name_in_book'], 'shown': shown(f), 'quote': f['quote'], **x}
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(6) as ex: res = list(ex.map(one, sample))
    F.spend(f'scan30_{kind}', u['input'] * 2 / 1e6 + u['output'] * 10 / 1e6, u)
    errs = [r for r in res if not (r.get('found') and r.get('meaning_ok'))]
    json.dump({'items': res, 'errors': len(errs), 'passed': len(errs) <= 2}, open(f'{OUT}/scan30_{kind}.json', 'w'), ensure_ascii=False, indent=1)
    for r in errs: print('  ОШИБКА', r['doc'], r['printed_page'], r['family'], 'не найдена' if not r.get('found') else r.get('meaning_error'))
    print(kind, 'выборка', len(res), 'ошибок', len(errs), 'ПОРОГ ПРОЙДЕН' if len(errs) <= 2 else 'ПОРОГ НЕ ПРОЙДЕН')

DASH = lambda s: re.sub(r'\s*—\s*', ', ', s or '').strip(' ,')

def publish(kind):
    s = json.load(open(f'{OUT}/scan30_{kind}.json')); full = None
    if not s['passed']:
        if not os.path.exists(f'{OUT}/scanall_{kind}.json'): raise SystemExit('выборка со сканом не прошла порог, нужна полная сверка (scanall)')
        full = json.load(open(f'{OUT}/scanall_{kind}.json'))
    idx, fams = fam_index(); st = collections.Counter(); v_all = json.load(open(f'{OUT}/edit_{kind}.json'))
    for r in passed(kind):
        if full is not None:
            x = full.get(r['id'], {})
            if not (x.get('found') and x.get('meaning_ok')):
                F.patch(r['id'], {'status': 'rejected', 'reject_reason': ('сверка со сканом 15.12: ' + (x.get('meaning_error') or 'не найдена на скане'))[:1000]}); st['снято сверкой со сканом'] += 1; continue
        v = r['v']; ref = {**(r.get('site_ref') or {}), 'published': '2026-12-15', 'pipeline': f'bloki-1512/{kind}', 'summary_old': r['summary']}
        body = {'status': 'published'}
        if r.get('family_matched'): body['family_id'] = r['family_id']
        if r.get('page_located'): body['source_page_index'] = r['source_page_index']
        if kind == 'person':
            ref.update({'person': DASH(v.get('person')), 'years': v.get('years'), 'quote_only': False})
            body['summary'] = DASH(v.get('line'))[:400]
        else:
            rel = match(idx, v.get('related')) if v.get('related') else None
            if rel == r['family_id']: rel = None
            if kind == 'kinship' and not rel: st['родство: нет второй фамилии в каталоге'] += 1; continue
            ref.update({'related_family_id': rel, 'relation': v.get('relation') if rel else None, 'related_name': v.get('related'), 'quote_only': False})
            body['summary'] = DASH(v.get('line'))[:400]
            st['с родством'] += bool(rel)
        body['site_ref'] = ref
        try: F.patch(r['id'], body)
        except urllib.error.HTTPError as e: st[f'ошибка {e.code}'] += 1; continue
        st['опубликовано'] += 1
    rej = 0
    for r in cand(kind):  # «нет» редактора -> rejected с причиной
        v = v_all.get(r['id'])
        if v and (not v.get('ok') or v.get('living')):
            F.patch(r['id'], {'status': 'rejected', 'reject_reason': ('редактор 15.12: ' + ('живой человек' if v.get('living') else (v.get('reason') or '')))[:1000]}); rej += 1
    st['отклонено'] = rej
    json.dump(dict(st), open(f'{OUT}/publish_{kind}.json', 'w'), ensure_ascii=False); print(kind, dict(st))

# --- полная сверка со сканом (родство и люди не прошли выборку 30: 6 и 4 ошибки) ---
ASKALL = {
'kinship': """На картинках скан страницы книги и следующей за ней. Найди цитату и проверь, можно ли показать на странице фамилии {family} в блоке «Родственные фамилии» связь: {shown}.
Цитата: «{quote}»
meaning_ok=true только если ВСЁ верно:
- цитата есть на скане;
- источник прямо называет родство именно этих двух фамилий (æрвадæлтæ, «родственные», «произошли от», «ветвь», «от одного предка»), а не только соседство;
- вторая фамилия на скане написана так же (Карсановы не Кирсановы); отчество («Мамиев Хетагуров») не фамилия;
- родство относится ко всей фамилии, а не к одной её ветви или части («Бурнацевы Стур-Дигоры», «югоосетинские Туаевы») — иначе false;
- источник не оговаривает, что кровного родства нет — иначе false.
Ответ только JSON: {{"found": true|false, "meaning_ok": true|false, "related_on_scan": "вторая фамилия как на скане", "meaning_error": "..."}}""",
'person': """На картинках скан страницы книги и следующей за ней. Найди цитату и проверь строку для блока «Известные люди» на странице фамилии {family}: «{shown}».
Цитата: «{quote}»
meaning_ok=true только если ВСЁ верно:
- цитата есть на скане;
- имя написано как на скане, человек этой фамилии;
- строка говорит только то, что есть в цитате и на скане рядом с ней, ничего не приписывает; фраза законченная, не оборвана;
- человек известен общественно значимым (деятель, военный, учёный, поэт, спортсмен и т. п.), а не просто проситель, свидетель, информант или житель из списка; не известен судом или преступлением.
Ответ только JSON: {{"found": true|false, "meaning_ok": true|false, "person_on_scan": "имя как на скане", "meaning_error": "..."}}""",
}

def scanall(kind, *step):
    import anthropic
    c = anthropic.Anthropic(); rows = passed(kind); ids_file = f'{OUT}/scanall_{kind}_ids.json'
    if not step or step[0] == 'send':
        F.guard(len(rows) * 0.0055, f'scanall_{kind}')
        ids = []
        for k in range(0, len(rows), 110):
            reqs = [{'custom_id': f['id'], 'params': {'model': F.MODEL, 'max_tokens': 1500, 'thinking': {'type': 'between_tools'},
                     'messages': [{'role': 'user', 'content': F.images(f) + [{'type': 'text', 'text': ASKALL[kind].format(family=f['family_name_in_book'], shown=shown(f), quote=f['quote'])}]}]}} for f in rows[k:k+110]]
            b = c.messages.batches.create(requests=reqs); ids.append(b.id); print(kind, b.id, len(reqs))
        json.dump(ids, open(ids_file, 'w'))
    ids = json.load(open(ids_file))
    for bid in ids:
        while c.messages.batches.retrieve(bid).processing_status != 'ended': time.sleep(30)
    res, u, miss = {}, {'input': 0, 'output': 0}, 0
    for bid in ids:
        for r in c.messages.batches.results(bid):
            if r.result.type != 'succeeded': miss += 1; continue
            m = r.result.message; u['input'] += m.usage.input_tokens; u['output'] += m.usage.output_tokens
            t = ''.join(x.text for x in m.content if x.type == 'text')
            try: res[r.custom_id] = json.loads(t[t.index('{'):t.rindex('}') + 1])
            except Exception: res[r.custom_id] = {'found': False, 'raw': t[:200]}
    F.spend(f'scanall_{kind}', u['input'] / 1e6 + u['output'] * 5 / 1e6, u)
    json.dump(res, open(f'{OUT}/scanall_{kind}.json', 'w'), ensure_ascii=False, indent=1)
    v = list(res.values())
    print(kind, 'ответов', len(v), 'сбоев', miss, 'найдено', sum(1 for x in v if x.get('found')), 'годится', sum(1 for x in v if x.get('found') and x.get('meaning_ok')))


if __name__ == '__main__':
    fn = {'scanall': scanall, 'select': select, 'calib': calib, 'edit': edit, 'scan30': scan30, 'publish': publish}[sys.argv[1]]
    fn(*sys.argv[2:])
