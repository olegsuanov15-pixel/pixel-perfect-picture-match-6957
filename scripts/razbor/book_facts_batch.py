"""Проход Batch API для book_facts (задание 9.12, вечер, п. 7). Результат только в book_facts.
  SB=... python3 -I scripts/razbor/book_facts_batch.py dump      # страницы книг -> data/razbor/batch-facts/pages.json
  python3 -I scripts/razbor/book_facts_batch.py plan               # куски и оценка цены (без запросов)
  ANTHROPIC_API_KEY=... venv/python scripts/razbor/book_facts_batch.py send|wait|fetch
Ключи только в переменных окружения."""
import json, os, sys, urllib.request
OUT = 'data/razbor/batch-facts'
MODEL = 'claude-sonnet-5-5'
BOOKS = {
    '99a3df2f-cd31-4de1-b976-ee965798d0b9': ('tmenov', ['monument']),
    '0c3ee87d-46d4-4d1c-9d75-61a8f6089da7': ('tsagaeva-1', ['village', 'monument']),
    '500a986f-ec36-4499-8a92-5d45ebe2e7c0': ('tsagaeva-2', ['village', 'monument']),
    'fdb9ed6f-dbbe-49ec-a8ed-5bb515cc634a': ('gutnov-2012', ['migration', 'event', 'monument']),
    '95dc7f89-1bfa-44b9-9a72-42d5ad372089': ('veka-1', ['migration', 'event', 'monument']),
    '588c42d4-2242-4780-a5ec-87452923f801': ('veka-2', ['migration', 'event', 'monument']),
    'cc131f03-a918-4287-88d0-8a1ba1e16948': ('marzoev-1', ['migration', 'monument']),
    '6f2165e5-d6a2-413c-a1ec-83466243a5d9': ('marzoev-2', ['migration', 'monument']),
    '62c2745b-ff00-4ea5-a82e-fd4297667a62': ('marzoev-3', ['migration', 'monument']),
    'e46fc014-7980-41fd-854e-0e3f192b4e3d': ('marzoev-4', ['migration', 'monument']),
    '98e8744b-887b-4b4e-92a8-b719bd306acb': ('marzoev-5', ['migration', 'monument']),
    'c036dc6f-e218-4def-b99c-358b479eebde': ('marzoev-6', ['migration', 'monument']),
}
KIND_RU = {
    'migration': 'migration — переселение фамилии или её части (откуда и куда ушли, где осели)',
    'event': 'event — историческое событие, в котором участвовала фамилия как род (не отдельный человек)',
    'monument': 'monument — башня, склеп, святилище, жилая башня или дом, которые источник прямо называет принадлежащими фамилии («построили», «принадлежала», «родовая», фамилия в описании самого памятника)',
    'village': 'village — село или место, которое источник прямо связывает с фамилией (основали, жили, родовое, названо по фамилии)',
}
SYSTEM = """Ты выписываешь факты о осетинских фамилиях из страниц книги для редакционной базы. Правила:
- Только то, что прямо написано на этих страницах. Не додумывай, не обобщай, не используй знания вне текста.
- Каждый факт подтверждается дословной цитатой: точная подстрока текста страницы, как есть, с ошибками распознавания, 1–3 предложения, не длиннее 600 знаков. Не исправляй и не сокращай внутри цитаты.
- printed_page — печатный номер страницы, на которой стоит цитата (из пометки [стр. N]).
- family — фамилия во множественном числе, как в тексте (Абаевы, Цаликовы). Если в тексте форма «Абаев» или «Абаевых», приведи к «Абаевы». Без фамилии факт не выписывай.
- summary — одна короткая фраза по-русски, без длинного тире, своими словами пересказ цитаты, без новых сведений.
- Не выписывай имена отдельных людей из переписей и списков. Не выписывай людей, суды, преступления.
- Если ничего подходящего нет, верни пустой список.
Ответ — только JSON: {"facts":[{"kind":"...","family":"...","summary":"...","quote":"...","printed_page":"..."}]}"""

def env():
    e = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
    return e['VITE_SUPABASE_URL'].strip('"')

def dump():
    url, key = env(), os.environ['SB']
    H = {'apikey': key, 'Authorization': f'Bearer {key}'}
    pages = {}
    for doc in BOOKS:
        rows, a = [], 0
        while True:
            q = f"{url}/rest/v1/source_pages?select=page_index,printed_page,content,metadata&document_id=eq.{doc}&order=page_index"
            r = urllib.request.Request(q, headers={**H, 'Range': f'{a}-{a+499}'})
            d = json.load(urllib.request.urlopen(r)); rows += d
            if len(d) < 500: break
            a += 500
        pages[doc] = [p for p in rows if not (p.get('metadata') or {}).get('low_quality') and (p.get('content') or '').strip()]
        print(BOOKS[doc][0], len(rows), 'годных', len(pages[doc]))
    json.dump(pages, open(f'{OUT}/pages.json', 'w'), ensure_ascii=False)

def chunks():
    pages = json.load(open(f'{OUT}/pages.json')); out = []
    for doc, ps in pages.items():
        name, kinds = BOOKS[doc]; cur = []; size = 0
        for p in ps:
            cur.append(p); size += len(p['content'])
            if size > 7000:
                out.append((doc, name, kinds, cur)); cur = []; size = 0
        if cur: out.append((doc, name, kinds, cur))
    return out

def request(doc, name, kinds, ps):
    text = '\n\n'.join(f"[стр. {p.get('printed_page') or p['page_index']+1}] (индекс {p['page_index']})\n{p['content']}" for p in ps)
    ask = 'Выпиши факты только этих видов:\n' + '\n'.join('- ' + KIND_RU[k] for k in kinds) + f'\n\nСтраницы:\n{text}'
    cid = f"{name}__{ps[0]['page_index']:04d}"
    return cid, {'model': MODEL, 'max_tokens': 2000, 'thinking': {'type': 'between_tools'},
                 'system': [{'type': 'text', 'text': SYSTEM, 'cache_control': {'type': 'ephemeral'}}],
                 'messages': [{'role': 'user', 'content': ask}]}

def plan():
    cs = chunks(); chars = sum(len(json.dumps(request(*c)[1]['messages'], ensure_ascii=False)) for c in cs)
    tin = chars / 1.88  # кириллица: 1,88 знака на токен (count_tokens на 12 кусках, 9.12)
    exp_out = len(cs) * 500; worst_out = len(cs) * 2000
    price = lambda o: tin * 1.0 / 1e6 + o * 5.0 / 1e6  # Sonnet 5.5 в пачке: $1 вход, $5 выход за 1 млн
    p = {'requests': len(cs), 'input_tokens_est': int(tin), 'expected_usd': round(price(exp_out), 2), 'worst_usd': round(price(worst_out), 2),
         'books': {}}
    for c in cs: p['books'][c[1]] = p['books'].get(c[1], 0) + 1
    json.dump(p, open(f'{OUT}/plan.json', 'w'), ensure_ascii=False, indent=1); print(json.dumps(p, ensure_ascii=False))

PART = os.environ.get('PART', 'a')
GROUPS = {'a': ('tmenov', 'tsagaeva-1', 'tsagaeva-2'), 'b': ('gutnov-2012', 'veka-1', 'veka-2'),
          'c': ('marzoev-1', 'marzoev-2', 'marzoev-3', 'marzoev-4', 'marzoev-5', 'marzoev-6')}

def send():
    import anthropic
    cs = [c for c in chunks() if c[1] in GROUPS[PART]]; client = anthropic.Anthropic()
    reqs = [{'custom_id': cid, 'params': params} for cid, params in (request(*c) for c in cs)]
    b = client.messages.batches.create(requests=reqs)
    open(f'{OUT}/batch_id_{PART}', 'w').write(b.id); print(b.id, b.processing_status, len(reqs))

def wait():
    import anthropic, time
    client = anthropic.Anthropic(); bid = open(f'{OUT}/batch_id_{PART}').read().strip()
    while True:
        b = client.messages.batches.retrieve(bid)
        if b.processing_status == 'ended': print('ended', b.request_counts); return
        time.sleep(60)

def fetch():
    import anthropic
    client = anthropic.Anthropic(); bid = open(f'{OUT}/batch_id_{PART}').read().strip()
    res, usage = {}, {'input': 0, 'output': 0, 'cache_read': 0, 'cache_write': 0}
    for r in client.messages.batches.results(bid):
        if r.result.type != 'succeeded': res[r.custom_id] = {'error': r.result.type}; continue
        m = r.result.message; u = m.usage
        usage['input'] += u.input_tokens; usage['output'] += u.output_tokens
        usage['cache_read'] += u.cache_read_input_tokens or 0; usage['cache_write'] += u.cache_creation_input_tokens or 0
        text = ''.join(b.text for b in m.content if b.type == 'text')
        try: facts = json.loads(text[text.index('{'):text.rindex('}') + 1]).get('facts', [])
        except Exception: facts = None
        res[r.custom_id] = {'stop': m.stop_reason, 'facts': facts, 'raw': None if facts is not None else text[:2000]}
    cost = usage['input'] * 1.0 / 1e6 + usage['output'] * 5.0 / 1e6 + usage['cache_read'] * 0.05 / 1e6 + usage['cache_write'] * 1.25 / 1e6
    json.dump({'usage': usage, 'cost': cost, 'results': res}, open(f'{OUT}/results_{PART}.json', 'w'), ensure_ascii=False)
    print('usage', usage, 'cost $%.2f' % cost, 'ошибок', sum(1 for v in res.values() if 'error' in v or v.get('facts') is None))

{'dump': dump, 'plan': plan, 'send': send, 'wait': wait, 'fetch': fetch}[sys.argv[1]]()
