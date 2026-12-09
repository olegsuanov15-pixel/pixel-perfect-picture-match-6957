"""Проверка цитат прохода Batch API: цитата должна быть дословной подстрокой страницы (после схлопывания пробелов).
python3 -I scripts/razbor/book_facts_check.py a [b c] -> data/razbor/batch-facts/checked_<part>.json"""
import json, re, sys
OUT = 'data/razbor/batch-facts'
sys.argv += []
src = open('scripts/razbor/book_facts_batch.py').read().rsplit('\n{', 1)[0]
exec(src.split("def env():")[0])  # BOOKS
pages = json.load(open(f'{OUT}/pages.json'))
by_name = {BOOKS[d][0]: d for d in BOOKS}
norm = lambda t: re.sub(r'\s+', ' ', t.replace('­', '').replace('-\n', '')).strip().lower()
for part in sys.argv[1:]:
    res = json.load(open(f'{OUT}/results_{part}.json'))['results']; ok, bad = [], []
    for cid, r in res.items():
        name, start = cid.rsplit('__', 1); doc = by_name[name]; start = int(start)
        ps = [p for p in pages[doc] if p['page_index'] >= start][:8]
        for f in r.get('facts') or []:
            q = (f.get('quote') or '').strip(); fam = (f.get('family') or '').strip()
            if not q or not fam or f.get('kind') not in BOOKS[doc][1]: bad.append({**f, 'why': 'вид или пусто', 'cid': cid}); continue
            hit = next((p for p in ps if norm(q) in norm(p['content'])), None)
            if not hit:
                bad.append({**f, 'why': 'цитаты нет на странице', 'cid': cid}); continue
            ok.append({**f, 'doc': doc, 'book': name, 'page_index': hit['page_index'], 'printed_page': str(hit.get('printed_page') or f.get('printed_page') or ''), 'cid': cid})
    json.dump({'ok': ok, 'bad': bad}, open(f'{OUT}/checked_{part}.json', 'w'), ensure_ascii=False, indent=0)
    kinds = {}
    for f in ok: kinds[(f['book'], f['kind'])] = kinds.get((f['book'], f['kind']), 0) + 1
    print(part, 'цитата сошлась', len(ok), 'нет', len(bad), kinds)
