#!/usr/bin/env python3
"""Проверка файлов data/nabor/<slug>.json: каждая цитата дословно в тексте страницы.

Нормализация как у колонки source_pages.content_norm в базе: перенос «слово-\\n слово» склеивается,
пробелы схлопываются. Цитата не нашлась на своей странице: выкидывается (вместе с фактом, который на ней
держится), причина пишется в docs/spornoe.md. Цитаты из сканов с OCR (Цагаева, Тменов) не выкидываются,
а уходят в очередь сверки docs/nabor-sverka.md и в базу пока не пишутся.

Запуск: python3 scripts/nabor/proverka.py [slug ...]   (без аргументов: все файлы)
Результат: data/nabor/<slug>.checked.json и сводка на экран.
"""
import json, re, sys, pathlib, datetime

ROOT = pathlib.Path(__file__).resolve().parents[2]
LIB = ROOT / "sources-library"
NABOR = ROOT / "data" / "nabor"
BOOKS = json.loads((ROOT / "scripts/nabor/books.json").read_text())
SPORNOE = ROOT / "docs" / "spornoe.md"
SVERKA = ROOT / "docs" / "nabor-sverka.md"

def norm(text: str) -> str:
    text = re.sub(r"([^\W\d_])-\s*\n\s*([^\W\d_])", r"\1\2", text)
    return re.sub(r"\s+", " ", text)

_pages = {}
def page(book: str, idx: int) -> str | None:
    if book not in _pages:
        _pages[book] = {}
        for line in open(LIB / book / "pages.jsonl", encoding="utf-8"):
            r = json.loads(line)
            _pages[book][r["page_index"]] = (norm(r["content"]), (r.get("metadata") or {}).get("low_quality", False))
    return _pages[book].get(idx)

def check(q: dict) -> str:
    """ok | ocr | нет книги | нет страницы | low_quality | не найдена"""
    book, idx, quote = q.get("book"), q.get("page_index"), (q.get("quote") or "").strip()
    if book not in BOOKS: return "нет книги"
    if not quote or len(quote) < 15: return "пустая цитата"
    p = page(book, idx) if isinstance(idx, int) else None
    if p is None: return "нет страницы"
    text, low = p
    found = norm(quote) in text
    # цитата может переходить на следующую страницу
    if not found and page(book, idx + 1):
        found = norm(quote) in text + " " + page(book, idx + 1)[0]
    if not found: return "не найдена"
    if low: return "low_quality"
    return "ocr" if BOOKS[book]["ocr_check"] else "ok"

def quotes_of(item: dict):
    if "quotes" in item: return item["quotes"]
    return [item]

def run(path: pathlib.Path, spornoe: list, sverka: list):
    data = json.loads(path.read_text(encoding="utf-8"))
    fam = data.get("family", path.stem)
    out = dict(data); stat = {"ok": 0, "drop": 0, "ocr": 0}
    for key in ("villages", "cards", "claims", "people", "monuments"):
        kept = []
        for item in data.get(key, []) or []:
            res = [check(q) for q in quotes_of(item)]
            if all(r == "ok" for r in res):
                kept.append(item); stat["ok"] += 1
            elif all(r in ("ok", "ocr") for r in res):
                stat["ocr"] += 1
                sverka.append(f"- {fam} · {key} · {item.get('title') or item.get('village') or item.get('person') or item.get('relation')}: "
                              + "; ".join(f"{BOOKS[q['book']]['short']}, стр. файла {q['page_index']}: «{q['quote'][:160]}»" for q in quotes_of(item)))
            else:
                stat["drop"] += 1
                bad = [f"{q.get('book')} idx {q.get('page_index')}: {r}" for q, r in zip(quotes_of(item), res) if r not in ("ok", "ocr")]
                spornoe.append(f"- {fam} · {key} · выкинуто, цитата не подтвердилась ({'; '.join(bad)}): «{(quotes_of(item)[0].get('quote') or '')[:160]}»")
        out[key] = kept
    for s in data.get("spornoe", []) or []:
        spornoe.append(f"- {fam} · {s}")
    out["checked"] = stat
    (path.parent / f"{path.stem}.checked.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    return fam, stat

def append(file: pathlib.Path, title: str, lines: list):
    if not lines: return
    head = "" if file.exists() else f"# {title}\n\n"
    stamp = datetime.date.today().isoformat()
    with open(file, "a", encoding="utf-8") as f:
        f.write(head + f"\n## Проверка {stamp}\n\n" + "\n".join(lines) + "\n")

if __name__ == "__main__":
    names = sys.argv[1:]
    files = [NABOR / f"{n}.json" for n in names] if names else sorted(p for p in NABOR.glob("*.json") if not p.name.endswith(".checked.json") and p.name not in ("families.json", "progress.json"))
    spornoe, sverka = [], []
    for f in files:
        if not f.exists(): print("нет файла", f.name); continue
        fam, stat = run(f, spornoe, sverka)
        print(f"{fam:20} подтверждено {stat['ok']:3}  выкинуто {stat['drop']:3}  на сверку со сканом {stat['ocr']:3}")
    append(SPORNOE, "Спорное: решает владелец", spornoe)
    append(SVERKA, "Очередь сверки со сканом (Цагаева, Тменов)", sverka)
