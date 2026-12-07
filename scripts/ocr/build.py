# python scripts/ocr/build.py <файл-в-_inbox без .djvu> <папка-slug>: текст из sources-library/_ocr/<файл>/<n>.txt → <slug>/pages.jsonl
# printed_page проверяется по соседним страницам; metadata: quality (доля нормальных русских слов), low_quality (ниже 93%, в поиск связей не идёт).
# Нужен pymorphy3 и pymorphy3-dicts-ru (pip, в отдельном venv).
import json, os, re, sys, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from quality import score
lib = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "sources-library")
book, slug = sys.argv[1], sys.argv[2]
src = f"{lib}/_ocr/{book}"
n = len([f for f in os.listdir(src) if f.endswith(".txt")])
texts = {i: open(f"{src}/{i}.txt").read().replace("\x00", "").replace("\x0c", "").strip() for i in range(1, n + 1)}
# Кандидат номера: строка из одних цифр (допускаем окружающие тире/точки) в первых или последних строках.
def candidate(t):
    lines = [l.strip() for l in t.splitlines() if l.strip()]
    for l in lines[:2] + lines[-2:]:
        m = re.fullmatch(r"[-—–.•*\s]*(\d{1,3})[-—–.•*\s]*", l)
        if m: return int(m.group(1))
    return None
cand = {i: candidate(t) for i, t in texts.items()}
# Номер подтверждён, если сдвиг (номер − индекс) совпадает с соседями; пропущенный восстанавливаем, если соседи с двух сторон согласны.
off = {i: c - i for i, c in cand.items() if c is not None}
def local(i, side):
    rng = range(i - 1, max(0, i - 12), -1) if side < 0 else range(i + 1, min(n, i + 12) + 1)
    c = collections.Counter(off[j] for j in rng if j in off)
    return c.most_common(1)[0] if c else (None, 0)
printed, inferred = {}, set()
for i in range(1, n + 1):
    (lo, lc), (ro, rc) = local(i, -1), local(i, 1)
    if i in off and (off[i] == lo or off[i] == ro):
        printed[i] = cand[i] + 0
    elif lo is not None and lo == ro and lc >= 2 and rc >= 2 and i + lo > 0:
        printed[i] = i + lo; inferred.add(i)
rows = []
for i, t in texts.items():
    if not t: continue
    q, words = score(t)
    low = words < 10 and q is not None and q < 0.8 or words >= 10 and q < 0.93
    meta = {"ocr": "tesseract-rus", "quality": None if q is None else round(q, 3), "words": words}
    if low: meta["low_quality"] = True
    if i in inferred: meta["printed_page_inferred"] = True
    rows.append(dict(page_index=i, printed_page=str(printed.get(i, "")), content=t, metadata=meta))
os.makedirs(f"{lib}/{slug}", exist_ok=True)
with open(f"{lib}/{slug}/pages.jsonl", "w") as o:
    for r in rows: o.write(json.dumps(r, ensure_ascii=False) + "\n")
good = sum(1 for r in rows if not r["metadata"].get("low_quality"))
text_pages = [r for r in rows if r["metadata"]["words"] >= 30]
tg = sum(1 for r in text_pages if not r["metadata"].get("low_quality"))
print(f"{slug}: страниц в файле {n}, с текстом {len(rows)}, хороших {good} ({good/len(rows):.0%}); "
      f"из страниц с основным текстом (≥30 слов) хороших {tg}/{len(text_pages)} ({tg/len(text_pages):.0%}); "
      f"номеров распознано {len(printed)-len(inferred)}, восстановлено по соседям {len(inferred)}, без номера {len(rows)-len([r for r in rows if r['printed_page']])}")
