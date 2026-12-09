"""Сверка фактов book_facts со сканом (задание 10.12).
П. 2: sample30 — 30 случайных из data/razbor/publish/candidates.json, по смыслу, обычные вызовы.
П. 3: dump (SB=...) | send | wait | fetch — каждая цитата Тменова и Цагаевой из second_pass, Batch API, картинки страниц.
ANTHROPIC_API_KEY=... venv/python -I scripts/razbor/book_facts_scan_all.py <шаг> [tmpdir]"""
import base64, io, json, os, random, re, subprocess, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
OUT = 'data/razbor/publish'; LIB = 'sources-library'; MODEL = 'claude-sonnet-5-5'
TMP = sys.argv[2] if len(sys.argv) > 2 else '/tmp'
DIRS = {'tmenov': 'tmenov-srednevekovye-pamyatniki-1984', 'tsagaeva-1': 'tsagaeva-toponimiya-severnoy-osetii-1-1971',
        'tsagaeva-2': 'tsagaeva-toponimiya-severnoy-osetii-2-1975', 'gutnov-2012': 'gutnov-osetinskie-familii-2012',
        'veka-1': 'gutnov-veka-i-lyudi-1-2001', 'veka-2': 'gutnov-veka-i-lyudi-2-2004',
        **{f'marzoev-{i}': f'marzoev-familii-osetii-{i}-{2023 if i < 4 else 2024 if i == 4 else 2025}' for i in range(1, 7)}}
OFFSET = lambda book: 1 if book.startswith('marzoev') else 0  # по сверке 9.12: у Марзоева скан на страницу дальше

def render(book, n):
    from PIL import Image
    d = f'{LIB}/{DIRS[book]}'; out = f'{TMP}/{book}-{n}'
    if os.path.exists(f'{d}/book.djvu'):
        if not os.path.exists(out + '.pnm'):
            subprocess.run(['ddjvu', '-format=pnm', f'-page={n}', '-scale=150', f'{d}/book.djvu', out + '.pnm'], check=True, capture_output=True)
        im = Image.open(out + '.pnm')
    else:
        png = next((f'{TMP}/{x}' for x in os.listdir(TMP) if x.startswith(f'{book}-{n}-') and x.endswith('.png')), None)
        if not png:
            subprocess.run(['pdftoppm', '-r', '150', '-f', str(n), '-l', str(n), '-png', f'{d}/book.pdf', out], check=True, capture_output=True)
            png = next(f'{TMP}/{x}' for x in os.listdir(TMP) if x.startswith(f'{book}-{n}-') and x.endswith('.png'))
        im = Image.open(png)
    im = im.convert('L'); im.thumbnail((1500, 2100)); buf = io.BytesIO(); im.save(buf, 'JPEG', quality=80)
    return base64.b64encode(buf.getvalue()).decode()

def images(book, idx):
    n = idx + OFFSET(book); out = []
    for p in (n, n + 1):
        try: out.append({'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/jpeg', 'data': render(book, p)}})
        except Exception: pass
    return out

ASK2 = """На картинках скан страницы книги и следующей за ней. Найди на скане эту цитату и проверь факт.
Фамилия: {family}. Вид факта: {kind} (migration — переселение, event — событие, monument — памятник рода).
Пересказ на сайте: «{summary}»
Цитата: «{quote}»
1) found: есть ли цитата на скане (сравни по скану, а не по смыслу);
2) quote_from_scan: цитата ровно как на скане (буквы, «æ», знаки), без переносов слов;
3) meaning_ok: пересказ говорит то же, что цитата на скане, про эту фамилию, без догадок и добавлений; вид факта верен; для памятника источник прямо говорит, что он построен фамилией, принадлежит ей, родовой, или фамилия названа в описании самого памятника;
4) meaning_error: если meaning_ok=false, коротко что не так.
Ответ только JSON: {{"found": true|false, "quote_from_scan": "...", "family_on_scan": "...", "meaning_ok": true|false, "meaning_error": "..."}}"""

def parse(t):
    try: return json.loads(t[t.index('{'):t.rindex('}') + 1])
    except Exception: return {'found': False, 'raw': t[:300]}

def sample30():
    import anthropic
    c = anthropic.Anthropic(); keep = json.load(open(f'{OUT}/candidates.json'))['keep']
    random.seed(1012); sample = random.sample(keep, 30); usage = {'input': 0, 'output': 0}
    def one(f):
        book = f['loaded_from'].split('/')[1]
        m = c.messages.create(model=MODEL, max_tokens=1500, thinking={'type': 'between_tools'},
            messages=[{'role': 'user', 'content': images(book, f['source_page_index']) + [{'type': 'text', 'text': ASK2.format(family=f['family_name_in_book'], kind=f['kind'], summary=f['summary'], quote=f['quote'])}]}])
        usage['input'] += m.usage.input_tokens; usage['output'] += m.usage.output_tokens
        return {'id': f['id'], 'book': book, 'printed_page': f['printed_page'], 'kind': f['kind'], 'family': f['family_name_in_book'],
                'summary': f['summary'], 'quote': f['quote'], **parse(''.join(b.text for b in m.content if b.type == 'text'))}
    with ThreadPoolExecutor(6) as ex: res = list(ex.map(one, sample))
    cost = usage['input'] * 2 / 1e6 + usage['output'] * 10 / 1e6
    json.dump({'usage': usage, 'cost': cost, 'items': res}, open(f'{OUT}/sverka30.json', 'w'), ensure_ascii=False, indent=1)
    for r in res: print(r['book'], r['printed_page'], r['family'], r['kind'], 'найдена' if r.get('found') else 'НЕТ', 'смысл ок' if r.get('meaning_ok') else 'СМЫСЛ: ' + str(r.get('meaning_error')))
    print('найдено', sum(1 for r in res if r.get('found')), 'ошибок по смыслу', sum(1 for r in res if not r.get('meaning_ok')), 'cost $%.2f' % cost)


ASK3 = """На картинках скан страницы книги и следующей за ней (книга распознана OCR, «æ» и редкие буквы часто искажены).
Найди на скане цитату и проверь факт. Фамилия (как распознано): {family}. Вид факта: {kind} (monument — памятник рода, village — село или место, связанное с фамилией).
Пересказ: «{summary}»
Цитата (OCR): «{quote}»
1) found: есть ли эта цитата на скане;
2) quote_from_scan: цитата ровно как на скане (буквы, «æ», знаки), без переносов слов;
3) family_on_scan: фамилия ровно как на скане (во множественном числе, именительный падеж, например «Кочиевы»);
4) meaning_ok: пересказ верен по скану, про эту фамилию, без догадок; для monument источник прямо говорит, что памятник построен фамилией, принадлежит ей, родовой, или фамилия названа в описании самого памятника; для village источник прямо связывает место с фамилией;
5) summary_from_scan: пересказ, исправленный по скану (буквы названий и фамилий), без добавлений сверх цитаты;
6) village: название селения, где находится памятник или место, как в книге, в именительном падеже, только если оно прямо названо в цитате или в заголовке статьи на скане; иначе null;
7) error: если meaning_ok=false или found=false, коротко что не так.
Ответ только JSON: {{"found": true|false, "quote_from_scan": "...", "family_on_scan": "...", "meaning_ok": true|false, "summary_from_scan": "...", "village": "..."|null, "error": "..."}}"""

def dump():
    sys.path.insert(0, 'scripts/razbor')
    env = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
    URL = env['VITE_SUPABASE_URL'].strip('"'); KEY = os.environ['SB']
    H = {'apikey': KEY, 'Authorization': f'Bearer {KEY}'}
    out, a = [], 0
    lf = urllib.parse.quote('("batch-facts/tmenov","batch-facts/tsagaeva-1","batch-facts/tsagaeva-2")')
    while True:
        d = json.load(urllib.request.urlopen(urllib.request.Request(f"{URL}/rest/v1/book_facts?select=id,family_id,family_name_in_book,kind,summary,quote,printed_page,source_page_index,status,loaded_from,site_ref&loaded_from=in.{lf}&status=in.(second_pass,scan_checked)&order=id", headers={**H, 'Range': f'{a}-{a+999}'})))
        out += d; a += 1000
        if len(d) < 1000: break
    json.dump(out, open(f'{OUT}/tt.json', 'w'), ensure_ascii=False, indent=1)
    print(len(out), {b: sum(1 for r in out if r['loaded_from'].endswith(b)) for b in ('tmenov', 'tsagaeva-1', 'tsagaeva-2')})

def send():
    import anthropic
    rows = json.load(open(f'{OUT}/tt.json')); c = anthropic.Anthropic(); ids = {}
    for part, pred in (('tm', lambda b: b == 'tmenov'), ('ts', lambda b: b.startswith('tsagaeva'))):
        reqs = []
        for i, f in enumerate(r for r in rows if pred(r['loaded_from'].split('/')[1])):
            book = f['loaded_from'].split('/')[1]
            reqs.append({'custom_id': f['id'], 'params': {'model': MODEL, 'max_tokens': 2000, 'thinking': {'type': 'between_tools'},
                'messages': [{'role': 'user', 'content': images(book, f['source_page_index']) + [{'type': 'text', 'text': ASK3.format(family=f['family_name_in_book'], kind=f['kind'], summary=f['summary'], quote=f['quote'])}]}]}})
        b = c.messages.batches.create(requests=reqs); ids[part] = b.id; print(part, b.id, len(reqs))
    json.dump(ids, open(f'{OUT}/batch_ids_tt.json', 'w'))

def fetch():
    import anthropic
    c = anthropic.Anthropic(); ids = json.load(open(f'{OUT}/batch_ids_tt.json'))
    for bid in ids.values():
        while c.messages.batches.retrieve(bid).processing_status != 'ended': time.sleep(60)
    res, u, miss = {}, {'input': 0, 'output': 0}, 0
    for bid in ids.values():
        for r in c.messages.batches.results(bid):
            if r.result.type != 'succeeded': miss += 1; continue
            m = r.result.message; u['input'] += m.usage.input_tokens; u['output'] += m.usage.output_tokens
            res[r.custom_id] = parse(''.join(b.text for b in m.content if b.type == 'text'))
    cost = u['input'] / 1e6 + u['output'] * 5 / 1e6
    json.dump({'usage': u, 'cost': cost, 'items': res}, open(f'{OUT}/tt_scan.json', 'w'), ensure_ascii=False, indent=1)
    v = list(res.values())
    print(u, 'cost $%.2f' % cost, 'ответов', len(v), 'сбоев', miss, 'найдено', sum(1 for x in v if x.get('found')), 'смысл ок', sum(1 for x in v if x.get('found') and x.get('meaning_ok')))

{'sample30': sample30, 'dump': dump, 'send': send, 'fetch': fetch}[sys.argv[1]]()
