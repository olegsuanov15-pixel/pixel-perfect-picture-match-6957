"""Второй проход по фактам с дословной цитатой (задание 9.12, вечер, п. 7).
ANTHROPIC_API_KEY=... venv/python -I scripts/razbor/book_facts_second.py send|wait|fetch"""
import json, os, sys, time
OUT = 'data/razbor/batch-facts'; MODEL = 'claude-sonnet-5-5'
RULES = """Ты второй редактор. Для каждого факта проверь по одной лишь цитате:
1) цитата прямо говорит то, что сказано в summary, про эту фамилию, без догадок;
2) family — осетинская фамилия (род), а не название места, не имя человека, не народ и не сословие;
3) вид факта верен:
 - monument: источник прямо говорит, что памятник (башня, склеп, святилище, жилая башня, дом) построен фамилией, принадлежал ей, родовой, или фамилия названа в описании самого памятника. Просто «в селе жили X» не годится;
 - village: источник прямо связывает село или место с фамилией (основали, жили, родовое, названо по фамилии);
 - migration: фамилия или её часть переселилась, ушла, осела где-то;
 - event: историческое событие, где фамилия участвует как род;
4) нет имён людей из переписей, нет суда и преступлений.
Ответ только JSON: {"verdicts":[{"id":"...","ok":true|false,"reason":"коротко"}]}"""

def facts():
    out = []
    for part in 'abc':
        for i, f in enumerate(json.load(open(f'{OUT}/checked_{part}.json'))['ok']):
            out.append({**f, 'id': f'{part}{i:04d}'})
    return out

def send():
    import anthropic
    fs = facts(); reqs = []
    for k in range(0, len(fs), 20):
        group = fs[k:k + 20]
        text = '\n\n'.join(json.dumps({'id': f['id'], 'kind': f['kind'], 'family': f['family'], 'summary': f['summary'], 'quote': f['quote']}, ensure_ascii=False) for f in group)
        reqs.append({'custom_id': f'g{k:05d}', 'params': {'model': MODEL, 'max_tokens': 3000, 'thinking': {'type': 'between_tools'},
                     'system': RULES, 'messages': [{'role': 'user', 'content': 'Факты:\n\n' + text}]}})
    b = anthropic.Anthropic().messages.batches.create(requests=reqs)
    open(f'{OUT}/batch_id_second', 'w').write(b.id); print(b.id, len(reqs), 'запросов', len(fs), 'фактов')

def wait():
    import anthropic
    c = anthropic.Anthropic(); bid = open(f'{OUT}/batch_id_second').read().strip()
    while c.messages.batches.retrieve(bid).processing_status != 'ended': time.sleep(60)
    print('ended')

def fetch():
    import anthropic
    c = anthropic.Anthropic(); bid = open(f'{OUT}/batch_id_second').read().strip()
    v, u = {}, {'input': 0, 'output': 0}; miss = 0
    for r in c.messages.batches.results(bid):
        if r.result.type != 'succeeded': miss += 1; continue
        m = r.result.message; u['input'] += m.usage.input_tokens; u['output'] += m.usage.output_tokens
        t = ''.join(b.text for b in m.content if b.type == 'text')
        try:
            for x in json.loads(t[t.index('{'):t.rindex('}') + 1])['verdicts']: v[x['id']] = x
        except Exception: miss += 1
    cost = u['input'] / 1e6 + u['output'] * 5 / 1e6
    json.dump({'usage': u, 'cost': cost, 'verdicts': v}, open(f'{OUT}/second.json', 'w'), ensure_ascii=False)
    print(u, 'cost $%.2f' % cost, 'вердиктов', len(v), 'да', sum(1 for x in v.values() if x.get('ok')), 'сбоев', miss)

{'send': send, 'wait': wait, 'fetch': fetch}[sys.argv[1]]()
