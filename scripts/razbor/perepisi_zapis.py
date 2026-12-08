"""Запись фамилий из переписей (решение владельца 8.12.2026, вечер, п. 7): после второго прохода ИИ (все четыре
вопроса) и сверки 30 случайных со сканом (29/30, ошибок не больше 2).
Фамилия создаётся, только если у неё есть хотя бы одна прошедшая карточка (правила, п. 2). Фамилия через
public.resolve_family, адрес латиницей; сёла и дворы из переписей 1863 и 1886 (без имён) в family_villages;
карточки опубликованы, origin admin, источник с изданием и печатной страницей.
  SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… python3 scripts/razbor/perepisi_zapis.py plan|write
"""
import json, os, sys, urllib.parse
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from batch_all import OUT as ALL, ROOT  # noqa: E402
from batch_zapis import rest  # noqa: E402
from batch_odobrenie import req  # noqa: E402
from batch_familii import slug as make_slug  # noqa: E402
from perepisi_sverka30 import passed  # noqa: E402
from perepisi_sverka import family_key  # noqa: E402

OUT = ALL / "perepisi"
URL = {"gutnov-osetinskie-familii-2012": "https://search.rsl.ru/ru/record/01005418931",
       "marzoev-familii-osetii-1-2023": "https://www.soigsi.com/books/MarzoevOsetfamilii1.pdf",
       "marzoev-familii-osetii-2-2023": "https://www.soigsi.com/books/MarzoevOsetfamilii2.pdf",
       "marzoev-familii-osetii-3-2023": "https://www.soigsi.com/books/MarzoevOsetfamilii3.pdf",
       "marzoev-familii-osetii-4-2024": "https://www.soigsi.com/books/books24-25/MarzoevTsmity.pdf",
       "marzoev-familii-osetii-6-2025": "https://www.soigsi.com/books/books24-25/MarzoevDigora.pdf"}
TYPE = {"origin": "version", "legend": "legend", "village": "village", "document": "document"}


def plan():
    F = {f["name"]: f for f in json.load(open(ROOT / "data/razbor/perepisi-familii.json"))["create"]}
    have = {family_key(f["name"]) for f in rest("families?select=name&order=id")}
    have |= {family_key(a["alias"]) for a in rest("family_aliases?select=alias&order=alias")}
    slugs = {f["slug"] for f in rest("families?select=slug&order=id")}
    vill = {}
    for v in rest("villages?select=id,name&order=id"): vill.setdefault(v["name"].lower().replace("ё", "е"), v["id"])
    out, skipped = [], []
    by = {}
    for c in passed(): by.setdefault(c["family"], []).append(c)
    for name, cards in sorted(by.items()):
        if family_key(name) in have: skipped.append((name, "уже в каталоге")); continue
        f = F[name]; s = make_slug(name)
        if s in slugs: s += "-2"
        census = json.loads(f["census"].replace("'", '"')) if isinstance(f["census"], str) else f["census"]
        villages, miss = {}, []
        for c in census:
            vid = vill.get(c["village"].lower().replace("ё", "е"))
            if not vid: miss.append(c["village"]); continue
            year = 1863 if c["tom"] == "1863" else 1886
            villages.setdefault(vid, []).append({"год": year, "том": None if year == 1863 else c["tom"], "дворы": c["dvory"],
                                                 "страницы": c["pages"], "село в переписи": c["village"]})
        cards_out = [{"type": TYPE[c["type"]], "title": c["title"], "summary": c["summary"],
                      "source_title": f"{c['book']}, с. {c['printed_page'].strip()}", "source_url": URL[c["slug"]],
                      "sort_order": i, "status": "published", "origin": "admin"} for i, c in enumerate(cards)]
        out.append({"name": name, "slug": s, "cards": cards_out, "villages": villages, "miss": miss})
    json.dump({"create": out, "skipped": skipped}, open(OUT / "zapis-plan.json", "w"), ensure_ascii=False, indent=1)
    print(f"создать {len(out)}, карточек {sum(len(x['cards']) for x in out)}, сёл {sum(len(x['villages']) for x in out)}, "
          f"сёл не найдено {sum(len(x['miss']) for x in out)}; пропущено {skipped}")


def write():
    P = json.load(open(OUT / "zapis-plan.json"))
    bk = Path(os.path.expanduser("~/ironkarta-backups"))
    for t, o in (("families", "id"), ("surname_cards", "id"), ("family_villages", "id")):
        if (bk / f"{t}_before_perepisi_2026-12-08.json").exists(): continue  # первый бэкап не перетирать
        json.dump(rest(f"{t}?select=*&order={o}"), open(bk / f"{t}_before_perepisi_2026-12-08.json", "w"), ensure_ascii=False)
    made = {}
    for f in P["create"]:
        if not f["villages"]: print("без села, не создаю:", f["name"]); continue  # правила, п. 2
        fid = req("POST", "rpc/resolve_family", {"_name": f["name"]}); made[f["name"]] = fid
        req("PATCH", f"families?id=eq.{fid}&slug=like.family-*", {"slug": f["slug"]}, "return=minimal")
        old = {c["title"] for c in rest(f"surname_cards?select=title&family_id=eq.{fid}")}
        for c in f["cards"]:
            if c["title"] not in old: req("POST", "surname_cards", {**c, "family_id": fid}, "return=minimal")
        oldv = {v["village_id"] for v in rest(f"family_villages?select=village_id&family_id=eq.{fid}&source=eq.{urllib.parse.quote('перепись')}")}
        for vid, census in f["villages"].items():
            if vid in oldv: continue
            req("POST", "family_villages", {"family_id": fid, "village_id": vid, "source": "перепись", "page": "",
                                            "census": census}, "return=minimal")
    json.dump(made, open(OUT / "zapis-made.json", "w"), ensure_ascii=False, indent=1)
    print("создано", len(made))


if __name__ == "__main__":
    {"plan": plan, "write": write}[sys.argv[1]]()
