"""Запись прохода Batch API в book_facts: второй проход «да» -> second_pass, «нет» -> rejected с причиной,
сверка со сканом дословно -> scan_checked, с расхождениями -> second_pass и расхождения в site_ref.scan.
SB=... python3 -I scripts/razbor/book_facts_load_batch.py"""
import hashlib, json, os, urllib.request
OUT = 'data/razbor/batch-facts'
env = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
URL = env['VITE_SUPABASE_URL'].strip('"'); KEY = os.environ['SB']
H = {'apikey': KEY, 'Authorization': f'Bearer {KEY}', 'Content-Type': 'application/json'}
def get(path):
    out, a = [], 0
    while True:
        d = json.load(urllib.request.urlopen(urllib.request.Request(f"{URL}/rest/v1/{path}", headers={**H, 'Range': f'{a}-{a+999}'})))
        out += d
        if len(d) < 1000: return out
        a += 1000
key = lambda doc, idx, kind, name, quote: (doc, idx or 0, kind, name, hashlib.md5(quote.encode()).hexdigest())
seen = {key(r['source_document_id'], r['source_page_index'], r['kind'], r['family_name_in_book'], r['quote'])
        for r in get('book_facts?select=source_document_id,source_page_index,kind,family_name_in_book,quote')}
sec = json.load(open(f'{OUT}/second.json'))['verdicts']
scan = {x['id']: x for x in json.load(open(f'{OUT}/sverka30.json'))['items']}
rows, stat = [], {}
for part in 'abc':
    for i, f in enumerate(json.load(open(f'{OUT}/checked_{part}.json'))['ok']):
        fid = f'{part}{i:04d}'; v = sec.get(fid, {}); s = scan.get(fid)
        status = 'second_pass' if v.get('ok') else 'rejected'
        if s and s.get('found') and s.get('same_text'): status = 'scan_checked'
        name = f['family'].strip()[:100]; quote = f['quote'].strip()[:2000]
        k = key(f['doc'], f['page_index'], f['kind'], name, quote)
        if k in seen: continue
        seen.add(k)
        ref = {'batch': part, 'fact': fid, 'second_pass': v.get('reason')}
        if s: ref['scan'] = {'found': s.get('found'), 'same_text': s.get('same_text'), 'diffs': s.get('diffs'), 'scan_page': s.get('scan_page')}
        rows.append(dict(family_name_in_book=name, kind=f['kind'], summary=(f.get('summary') or quote)[:400].replace(' — ', ', '),
                         quote=quote, source_document_id=f['doc'], printed_page=(str(f.get('printed_page') or '')[:20] or None),
                         source_page_index=f['page_index'] if f['page_index'] > 0 else None, status=status,
                         reject_reason=('второй проход ИИ 9.12: ' + (v.get('reason') or 'не прошёл'))[:1000] if status == 'rejected' else None,
                         loaded_from=f"batch-facts/{f['book']}", site_ref=ref))
        stat[status] = stat.get(status, 0) + 1
print('к записи', len(rows), stat)
for i in range(0, len(rows), 500):
    urllib.request.urlopen(urllib.request.Request(f"{URL}/rest/v1/book_facts", data=json.dumps(rows[i:i+500]).encode(), headers={**H, 'Prefer': 'return=minimal'}, method='POST'))
print('записано', len(rows))
