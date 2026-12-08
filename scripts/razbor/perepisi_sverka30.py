"""Сверка 30 случайных карточек фамилий из переписей со сканом (правила, п. 3; решение владельца 8.12.2026, п. 7).
Берутся карточки, прошедшие второй проход; страница рисуется из файла книги и распознаётся tesseract,
цитата ищется на странице и следующей (как scripts/razbor/sverka30.py). Ошибок не больше 2: выкладка.
  python3 scripts/razbor/perepisi_sverka30.py [seed]  → data/razbor/batch-all/perepisi/sverka30.json
"""
import json, random, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from batch_all import OUT as ALL, ROOT  # noqa: E402
from sverka30 import ocr, score  # noqa: E402

OUT = ALL / "perepisi"


def passed():
    C = json.load(open(OUT / "proverka.json"))["ok"]
    V = json.load(open(OUT / "proverka2" / "results.json"))["verdicts"]
    return [c for n, c in enumerate(C) if all(V.get(f"c{n}", {}).get(x) for x in "abvg")]


def main(seed=8122027):
    C = passed()
    idx = {}
    for slug in {c["slug"] for c in C}:
        idx[slug] = {str(p.get("printed_page") or p["page_index"] + 1): p["page_index"] for p in map(json.loads, open(ROOT / "sources-library" / slug / "pages.jsonl"))}
    res = []
    for c in random.Random(seed).sample(C, min(30, len(C))):
        i = idx[c["slug"]].get(c["printed_page"].strip())
        text = ocr(c["slug"], i) + "\n" + ocr(c["slug"], i + 1) if i is not None else ""
        s = score(c["quote"], text)
        res.append({"family": c["family"], "book": c["book"], "page": c["printed_page"], "score": s, "title": c["title"], "quote": c["quote"]})
        print(f"{s:.2f} | {c['family']} | {c['book'][:30]}, с. {c['printed_page']} | {c['title']}")
    json.dump(res, open(OUT / "sverka30.json", "w"), ensure_ascii=False, indent=1)
    print(f"выбрано {len(res)} из {len(C)}; цитата на скане (≥0.9): {sum(x['score'] >= 0.9 for x in res)}")


if __name__ == "__main__":
    main(*(int(a) for a in sys.argv[1:]))
