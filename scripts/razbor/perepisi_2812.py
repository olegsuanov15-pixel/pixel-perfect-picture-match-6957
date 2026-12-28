"""Шаг 4 (задание 26.12, 28.12): сводки переписей 1863 и 1886 годов без имён людей.

Один факт на фамилию, год и том: в каких сёлах жила фамилия и сколько дворов, с томом и страницами.
Берётся из family_villages.census (сёла уже привязаны по id с учётом тёзок и северных сёл, census_confirmed).
Только фамилии из data/razbor/napolnenie-2612/spisok-1284.json, которые ещё не наполнены.
Вид факта village (блок «Места рода»), цитаты нет: из переписи на сайт не идёт ни одно имя.

python3 scripts/razbor/perepisi_2812.py data/razbor/perepisi-2812/rows.json  -> data/razbor/perepisi-2812/fakty.json
"""
import json, sys, collections, re

DOCS = {
    (1863, None): "ded69dd8-957e-4781-a0af-098ac7498ffa",
    (1886, "1"): "181b5f74-0714-4e67-86e4-a01f75b93dfd",
    (1886, "2"): "e40b4c6c-27cf-4311-b43e-b095cbae6c97",
    (1886, "3"): "2677043b-c3e9-4ea3-b97d-8129e6851b5e",
    (1886, "4"): "6c532af6-2b7c-477f-a740-75987f36c27e",
    (1886, "5"): "16f1dcd1-d12e-4340-859c-cc3bb3fa11e4",
    (1886, "6"): "294daeed-8a5f-42e0-ba84-3464fb493ce8",
    (1886, "8"): "38b3a1d5-8086-4ccd-9ba8-61f503a7a798",
    (1886, "9"): "40b78587-49e6-47e1-b144-21f6de253d32",
}
SLUG = {
    (1863, None): "marzoev-gabolaev-imennoy-spisok-1863-2021",
    **{(1886, t): f"posemeynye-spiski-1886-t{t}-{y}" for t, y in
       [("1", 2011), ("2", 2013), ("3", 2014), ("4", 2016), ("5", 2017), ("6", 2020), ("8", 2022), ("9", 2023)]},
}


def dvor(n):
    if n % 10 == 1 and n % 100 != 11:
        return "двор"
    if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14:
        return "двора"
    return "дворов"


def pages_text(pages):
    nums = sorted({int(p) for p in pages if re.fullmatch(r"\d+", str(p))})
    out, i = [], 0
    while i < len(nums):
        j = i
        while j + 1 < len(nums) and nums[j + 1] == nums[j] + 1:
            j += 1
        out.append(str(nums[i]) if i == j else f"{nums[i]}–{nums[j]}")
        i = j + 1
    return ", ".join(out)


def join_ru(items):
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " и " + items[-1]


def norm(s):
    return re.sub(r"[^а-яёæ]", "", s.lower().replace("ё", "е").replace("ӕ", "æ"))


def page_index(slug, printed):
    """Печатная страница → page_index по pages.jsonl книги (для сверки со сканом)."""
    if slug not in page_index.cache:
        m = {}
        for line in open(f"sources-library/{slug}/pages.jsonl"):
            r = json.loads(line)
            if r.get("printed_page"):
                m.setdefault(str(r["printed_page"]), r["page_index"])
        page_index.cache[slug] = m
    return page_index.cache[slug].get(str(printed))


page_index.cache = {}


def main():
    rows = json.load(open(sys.argv[1]))
    spis = {x["id"] for x in json.load(open("data/razbor/napolnenie-2612/spisok-1284.json"))}
    groups = collections.defaultdict(list)
    for r in rows:
        if r["fid"] not in spis:
            continue
        for c in r["c"]:
            if not c.get("дворы"):
                continue
            groups[(r["fid"], r["fam"], c["год"], c.get("том"))].append({
                "village_id": r["vid"],
                "name": (f'{r["v"]} ({r["q"]})' if r.get("q") else r["v"]).replace(" И ", " и ").replace("(алагир)", "(Алагирское ущелье)").replace("(дигорск)", "(Дигорское ущелье)"),
                "census_name": c.get("село в переписи") or r["v"],
                "dvory": c["дворы"],
                "pages": [str(p) for p in c.get("страницы") or []],
            })
    facts = []
    for (fid, fam, year, tom), vs in sorted(groups.items(), key=lambda kv: (kv[0][1], kv[0][2], kv[0][3] or "")):
        vs.sort(key=lambda v: (-v["dvory"], v["name"]))
        total = sum(v["dvory"] for v in vs)
        label = [v["name"] + (f' (в переписи: {v["census_name"]})' if norm(v["census_name"]) != norm(v["name"].split(" (")[0]) else "") for v in vs]
        if len(vs) == 1:
            summary = f"В {year} году {fam} жили в селе {label[0]}: {total} {dvor(total)}."
        else:
            parts = ", ".join(f'{v["name"]} {v["dvory"]}' for v in vs)
            summary = f"В {year} году {fam} жили в сёлах {join_ru(label)}: {total} {dvor(total)} ({parts})."
        pages = [p for v in vs for p in v["pages"]]
        first = min((int(p) for p in pages if p.isdigit()), default=None)
        facts.append({
            "family_id": fid, "family": fam, "year": year, "tom": tom,
            "source_document_id": DOCS[(year, tom)], "slug": SLUG[(year, tom)],
            "printed_page": pages_text(pages), "source_page_index": page_index(SLUG[(year, tom)], first) if first else None,
            "summary": summary, "villages": vs,
        })
    json.dump(facts, open("data/razbor/perepisi-2812/fakty.json", "w"), ensure_ascii=False, indent=1)
    print("фактов", len(facts), "фамилий", len({f["family_id"] for f in facts}))


if __name__ == "__main__":
    main()
