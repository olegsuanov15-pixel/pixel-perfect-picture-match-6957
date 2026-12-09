"""Загрузка уже извлечённых фактов в book_facts (задание 9.12, вечер, п. 4).
SB=<service key> python3 -I scripts/razbor/book_facts_load.py rows.json
Строки собирает collect.py (копия в ~/ironkarta-backups/book-facts/). Повторы отсеиваются по ключу таблицы."""
import hashlib, json, os, sys, urllib.request
env = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
URL = env['VITE_SUPABASE_URL'].strip('"'); KEY = os.environ['SB']
H = {'apikey': KEY, 'Authorization': f'Bearer {KEY}', 'Content-Type': 'application/json'}
def get(path):
    out, a = [], 0
    while True:
        r = urllib.request.Request(f"{URL}/rest/v1/{path}", headers={**H, 'Range': f'{a}-{a+999}'})
        d = json.load(urllib.request.urlopen(r)); out += d
        if len(d) < 1000: return out
        a += 1000
names = {f['id']: f['name'] for f in get('families?select=id,name')}
REL = {'descends_from': 'от', 'branched_from': 'ветвь от', 'sibling_of': 'брат', 'related_unspecified': 'родственны'}
def summary(r):
    s = r['summary'] or ''
    for code, word in REL.items(): s = s.replace(f' — {code} — ', f' {word} ').replace(code, word)
    return (s.strip() or r['quote'])[:400]
def page(p):
    if not p: return None
    p = str(p)
    if len(p) <= 20: return p
    parts = p.split(','); return f"{parts[0]}–{parts[-1]}"[:20]
rows = json.load(open(sys.argv[1])); seen = set(); out = []
for r in rows:
    name = r['family_name_in_book'] or names.get(r['family_id'] or '')
    if not name or not r['quote'] or len(r['quote']) > 2000: continue
    row = dict(family_id=r['family_id'] if r['family_id'] in names else None, family_name_in_book=name[:100], kind=r['kind'], summary=summary(r),
               quote=r['quote'], source_document_id=r['source_document_id'], printed_page=page(r['printed_page']),
               source_page_index=r['source_page_index'] if (r['source_page_index'] or 0) > 0 else None, status=r['status'], loaded_from=r['loaded_from'])
    key = (row['source_document_id'], row['source_page_index'] or 0, row['kind'], row['family_name_in_book'], hashlib.md5(row['quote'].encode()).hexdigest())
    if key in seen: continue
    seen.add(key); out.append(row)
print('к записи', len(out))
for i in range(0, len(out), 500):
    req = urllib.request.Request(f"{URL}/rest/v1/book_facts", data=json.dumps(out[i:i+500]).encode(), headers={**H, 'Prefer': 'return=minimal'}, method='POST')
    urllib.request.urlopen(req)
print('записано', len(out))
