# python scripts/ocr/build.py <файл-в-_inbox без расширения> <папка-slug> [tesseract-rus|text-layer]: текст из sources-library/_ocr/<файл>/<n>.txt → <slug>/pages.jsonl
# printed_page: из текста или со скана (pagenum.py), проверяется по соседним страницам; metadata: quality (доля нормальных русских слов), low_quality (ниже 93%, в поиск связей не идёт).
# Нужен pymorphy3 и pymorphy3-dicts-ru (pip, в отдельном venv).
import json, os, re, sys, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from quality import score
lib = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "sources-library")
book, slug = sys.argv[1], sys.argv[2]
# Третий аргумент: откуда текст. По умолчанию наше распознавание; text-layer — готовый слой из файла (djvutxt / pdftotext).
origin = sys.argv[3] if len(sys.argv) > 3 else "tesseract-rus"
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
def scan_numbers(i):
    """Кандидаты номера, распознанные со скана (scripts/ocr/pagenum.py), если в тексте номера нет."""
    f = f"{src}/{i}.num"
    return [int(v) for v in open(f).read().split() if v.isdigit()] if os.path.exists(f) else []
cands = {i: [candidate(t)] if candidate(t) is not None else scan_numbers(i) for i, t in texts.items()}
# Сдвиг = номер − индекс. Кандидат подтверждён, если ещё хотя бы 2 страницы (MIN_SUPPORT) в пределах 12 соседних дают тот же сдвиг
# и этот сдвиг самый частый в окне ±30 страниц:
# случайное число из таблицы или обрывок номера («8» вместо «98») так не сойдётся.
offs = {i: {c - i for c in cs} for i, cs in cands.items() if cs}
def support(i, o, w=12):
    return sum(1 for j in range(i - w, i + w + 1) if j != i and o in offs.get(j, ()))
def leading(i, w=30):
    """Самый частый сдвиг в широком окне: серия совпавших случайных чисел (номера записей в таблице) его не перебьёт."""
    c = collections.Counter(o for j in range(i - w, i + w + 1) for o in offs.get(j, ()))
    return c.most_common(1)[0][0] if c else None
MIN_SUPPORT = int(os.environ.get("MIN_SUPPORT", "2"))
printed, inferred = {}, set()
for i, os_ in offs.items():
    o = max(os_, key=lambda o: support(i, o))
    if support(i, o) >= MIN_SUPPORT and o == leading(i) and i + o > 0:
        printed[i] = i + o
# Вклейки и пропуски меняют сдвиг на единицы, не на десятки: всё, что дальше 15 от основного сдвига книги, — ошибка.
if printed:
    main = collections.Counter(v - i for i, v in printed.items()).most_common(1)[0][0]
    printed = {i: v for i, v in printed.items() if abs(v - i - main) <= 15}
# Между двумя подтверждёнными страницами с одинаковым сдвигом нумерация сплошная: вклейка без номера
# или пропуск номеров дали бы разный сдвиг по краям.
anchors = sorted(printed)
for a, b in zip(anchors, anchors[1:]):
    if printed[a] - a == printed[b] - b:
        for i in range(a + 1, b):
            printed[i] = i + printed[a] - a; inferred.add(i)
rows = []
for i, t in texts.items():
    if not t: continue
    q, words = score(t)
    low = words < 10 and q is not None and q < 0.8 or words >= 10 and q < 0.93
    meta = {"ocr": origin, "quality": None if q is None else round(q, 3), "words": words}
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
