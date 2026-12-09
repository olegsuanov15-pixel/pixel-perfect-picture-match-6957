"""Сверка 30 фактов второго прохода со сканом (картинка страницы, модель читает скан).
ANTHROPIC_API_KEY=... venv/python -I scripts/razbor/book_facts_scan.py -> data/razbor/batch-facts/sverka30.json"""
import base64, io, json, random, subprocess, sys
from PIL import Image
OUT = 'data/razbor/batch-facts'; LIB = 'sources-library'; TMP = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
DIRS = {'tmenov': 'tmenov-srednevekovye-pamyatniki-1984', 'tsagaeva-1': 'tsagaeva-toponimiya-severnoy-osetii-1-1971',
        'tsagaeva-2': 'tsagaeva-toponimiya-severnoy-osetii-2-1975', 'gutnov-2012': 'gutnov-osetinskie-familii-2012',
        'veka-1': 'gutnov-veka-i-lyudi-1-2001', 'veka-2': 'gutnov-veka-i-lyudi-2-2004',
        **{f'marzoev-{i}': f'marzoev-familii-osetii-{i}-{2023 if i < 4 else 2024 if i == 4 else 2025}' for i in range(1, 7)}}
import os
def render(book, n):
    d = f'{LIB}/{DIRS[book]}'; out = f'{TMP}/{book}-{n}'
    if os.path.exists(f'{d}/book.djvu'):
        subprocess.run(['ddjvu', '-format=pnm', f'-page={n}', '-scale=150', f'{d}/book.djvu', out + '.pnm'], check=True); im = Image.open(out + '.pnm')
    else:
        subprocess.run(['pdftoppm', '-r', '150', '-f', str(n), '-l', str(n), '-png', f'{d}/book.pdf', out], check=True)
        im = Image.open(next(f'{TMP}/{x}' for x in os.listdir(TMP) if x.startswith(f'{book}-{n}') and x.endswith('.png')))
    im = im.convert('L'); im.thumbnail((1500, 2100)); buf = io.BytesIO(); im.save(buf, 'JPEG', quality=80)
    return base64.b64encode(buf.getvalue()).decode()

ASK = """На картинке скан страницы книги. Есть ли на ней эта цитата? Сравни по скану, а не по смыслу.
Цитата: «{q}»
Ответ только JSON: {{"found": true|false, "same_text": true|false, "diffs": ["расхождение: в цитате X, на скане Y", ...], "family_on_scan": "как фамилия написана на скане"}}"""

def main():
    import anthropic
    c = anthropic.Anthropic()
    sec = json.load(open(f'{OUT}/second.json'))['verdicts']; fs = []
    for part in 'abc':
        for i, f in enumerate(json.load(open(f'{OUT}/checked_{part}.json'))['ok']):
            if sec.get(f'{part}{i:04d}', {}).get('ok'): fs.append({**f, 'id': f'{part}{i:04d}'})
    random.seed(912)
    pick = lambda pred, n: random.sample([f for f in fs if pred(f['book'])], n)
    sample = pick(lambda b: b == 'tmenov', 10) + pick(lambda b: b.startswith('tsagaeva'), 10) + pick(lambda b: b in ('gutnov-2012', 'veka-1', 'veka-2'), 5) + pick(lambda b: b.startswith('marzoev'), 5)
    res = []; usage = {'input': 0, 'output': 0}
    for f in sample:
        best = None
        for n in (f['page_index'], f['page_index'] + 1, f['page_index'] - 1):
            img = render(f['book'], n)
            m = c.messages.create(model='claude-sonnet-5-5', max_tokens=800, thinking={'type': 'between_tools'},
                messages=[{'role': 'user', 'content': [{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/jpeg', 'data': img}}, {'type': 'text', 'text': ASK.format(q=f['quote'])}]}])
            usage['input'] += m.usage.input_tokens; usage['output'] += m.usage.output_tokens
            t = ''.join(b.text for b in m.content if b.type == 'text')
            try: v = json.loads(t[t.index('{'):t.rindex('}') + 1])
            except Exception: v = {'found': False, 'raw': t[:300]}
            v['scan_page'] = n
            if v.get('found'): best = v; break
            best = best or v
        res.append({'id': f['id'], 'book': f['book'], 'printed_page': f['printed_page'], 'kind': f['kind'], 'family': f['family'], 'quote': f['quote'], **best})
        print(f['book'], f['printed_page'], f['family'], 'найдена' if best.get('found') else 'НЕТ', 'дословно' if best.get('same_text') else best.get('diffs'))
    cost = usage['input'] * 2 / 1e6 + usage['output'] * 10 / 1e6
    json.dump({'usage': usage, 'cost': cost, 'items': res}, open(f'{OUT}/sverka30.json', 'w'), ensure_ascii=False, indent=1)
    print('найдено', sum(1 for r in res if r.get('found')), 'дословно', sum(1 for r in res if r.get('same_text')), 'cost $%.2f' % cost)
main()
