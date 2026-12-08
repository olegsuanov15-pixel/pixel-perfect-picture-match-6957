"""Сверка 30 случайных одобренных связей со сканом (правила, п. 3: после одобрения пакетом — 30 случайных, ошибок не больше 2).
Страница рисуется из файла книги (djvu: page_index, pdf: page_index + 1), распознаётся tesseract (rus),
цитата ищется на странице и следующей: доля совпадения лучшего окна. Смысл связи читает человек по выводу.

  SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… python3 scripts/razbor/sverka30.py '<шаблон reason для like>' [seed]
Результат: data/razbor/batch-all/sverka30-<seed>.json
"""
import difflib, json, random, re, subprocess, sys, urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from batch_all import BOOKS, OUT as ALL, ROOT  # noqa: E402
from batch_zapis import rest  # noqa: E402

TMP = Path("/private/tmp/claude-501/s/079172768171/scratchpad/scan")


def norm(t):
    t = re.sub(r"([а-яёæӕ])-\s+([а-яёæӕ])", r"\1\2", t.lower())
    t = re.sub(r"[—–‑-]", "-", t).replace("ё", "е").replace("ӕ", "ае").replace("æ", "ае")
    return re.sub(r"[^\w\- ]", "", re.sub(r"\s+", " ", t)).strip()


def book_file(slug):
    d = ROOT / "sources-library" / slug
    for f in ("book.djvu", "book.pdf", f"{slug}.djvu", f"{slug}.pdf"):
        if (d / f).exists(): return d / f
    raise FileNotFoundError(slug)


def ocr(slug, idx):
    TMP.mkdir(parents=True, exist_ok=True)
    f = book_file(slug); out = TMP / f"{slug}-{idx}"
    txt = Path(f"{out}.txt")
    if txt.exists(): return txt.read_text()
    if f.suffix == ".djvu":
        subprocess.run(["ddjvu", "-format=tiff", f"-page={idx}", "-scale=300", str(f), f"{out}.tif"], check=True, capture_output=True)
        img = f"{out}.tif"
    else:
        subprocess.run(["pdftoppm", "-r", "300", "-gray", "-png", "-f", str(idx + 1), "-l", str(idx + 1), "-singlefile", str(f), str(out)], check=True, capture_output=True)
        img = f"{out}.png"
    subprocess.run(["tesseract", img, str(out), "-l", "rus"], check=True, capture_output=True)
    return txt.read_text()


def score(quote, text):
    q, t = norm(quote), norm(text)
    if not q: return 0.0
    if q in t: return 1.0
    best, n = 0.0, len(q)
    for i in range(0, max(1, len(t) - n + 1), max(1, n // 6)):
        best = max(best, difflib.SequenceMatcher(None, q, t[i:i + n + n // 8]).ratio())
    return round(best, 3)


def main(pattern, seed=8122026):
    by_id = {b["id"]: s for s, b in BOOKS.items()}
    rows = rest(f"lineage_claims?select=id,relation,subject_family_id,subject_ancestor_id,object_family_id,object_ancestor_id,source_document_id,source_page_index,page,quote&status=eq.approved&reason=like.{urllib.parse.quote(pattern)}&order=id")
    fams = {f["id"]: f["name"] for f in rest("families?select=id,name&order=id")}
    anc = {a["id"]: a["name"] for a in rest("ancestors?select=id,name&order=id")}
    rows = [r for r in rows if r["source_document_id"] in by_id]
    sample = random.Random(seed).sample(rows, min(30, len(rows)))
    res = []
    for r in sample:
        slug = by_id[r["source_document_id"]]
        text = ocr(slug, r["source_page_index"]) + "\n" + ocr(slug, r["source_page_index"] + 1)
        s = score(r["quote"], text)
        name = lambda f, a: fams.get(f) or anc.get(a) or "?"
        res.append({"id": r["id"], "book": BOOKS[slug]["short"], "page": r["page"], "score": s,
                    "claim": f"{name(r['subject_family_id'], r['subject_ancestor_id'])} — {r['relation']} — {name(r['object_family_id'], r['object_ancestor_id'])}",
                    "quote": r["quote"]})
        print(f"{s:.2f} | {res[-1]['claim']} | {res[-1]['book'][:40]}, с. {r['page']} | «{r['quote'][:170]}»")
    json.dump(res, open(ALL / f"sverka30-{seed}.json", "w"), ensure_ascii=False, indent=1)
    print(f"из {len(rows)} выбрано {len(res)}; цитата найдена на скане (≥0.9): {sum(x['score'] >= 0.9 for x in res)}")


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 8122026)
