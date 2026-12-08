"""Сёла на сайте (family_details.home_villages), у которых нет ни источника на сайте, ни подтверждения
переписью 1863/1886 или Марзоевым «Фамилии Осетии» (family_villages). Решение владельца 8.12.2026:
перед запуском такие сёла скрыть с сайта (не удалять), список показать владельцу.

  SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… python3 scripts/razbor/sela_bez_istochnika.py <папка выгрузки каталога>
Пишет docs/sela-bez-istochnika.md и data/razbor/sela-bez-istochnika.json.
"""
import json, re, os, sys, urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def rest(path):
    url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    rows, off = [], 0
    while True:
        req = urllib.request.Request(f"{url}/rest/v1/{path}&order=id&offset={off}&limit=1000",
                                     headers={"apikey": key, "Authorization": f"Bearer {key}"})
        r = json.load(urllib.request.urlopen(req)); rows += r; off += 1000
        if len(r) < 1000: return rows


def main(catdir):
    names = {f["id"]: f["name"] for f in json.load(open(Path(catdir) / "cat-families.json"))}
    det = json.load(open(Path(catdir) / "cat-family_details.json"))
    fv = rest("family_villages?select=id,family_id,village_id,source,site_name,census_confirmed")
    conf = defaultdict(set)   # (family, village) → чем подтверждено
    for r in fv:
        if r["census_confirmed"]: conf[(r["family_id"], r["village_id"])].add("перепись")
        if r["source"].startswith("Марзоев (сост.)"): conf[(r["family_id"], r["village_id"])].add("Марзоев")
    site = {(r["family_id"], r["site_name"]): r["village_id"] for r in fv if r["site_name"]}
    # Село названо в опубликованной карточке фамилии или в одобренной цитате её родословной — источник есть
    # (у Суановых Тли и Ксурт из Гутнова, у Кулаевых Хонсар из «Потерянной Осетии»), 8.12.2026, вечер.
    text = defaultdict(str)
    for c in rest("surname_cards?select=family_id,title,summary&status=eq.published"):
        text[c["family_id"]] += " " + (c["title"] or "") + " " + (c["summary"] or "")
    for c in rest("lineage_claims?select=subject_family_id,object_family_id,quote&status=eq.approved"):
        for f in (c["subject_family_id"], c["object_family_id"]):
            if f: text[f] += " " + (c["quote"] or "")
    text = {k: v.lower().replace("ё", "е") for k, v in text.items()}

    def in_cards(fid, raw):
        names = re.split(r"\s*(?:→|,|;|\s[—–-]\s|\sи\s)\s*", re.sub(r"\([^)]*\)", " ", raw))
        names = [n.strip().lower().replace("ё", "е") for n in names if n.strip()]
        names = [n for n in names if not re.search(r"ущелье|общество|осетия", n)]
        stem = lambda n: n[:-1] if len(n) > 4 and n[-1] in "аеиоуыяь" else n
        return bool(names) and all(re.search(r"(?<![а-я])" + re.escape(stem(n)), text.get(fid, "")) for n in names[:1])
    out, stat = [], defaultdict(int)
    for d in det:
        srcs = {s.get("village") for s in (d.get("home_village_sources") or [])}
        for v in d.get("home_villages") or []:
            stat["всего"] += 1
            if v in srcs: stat["есть источник на сайте"] += 1; continue
            vid = site.get((d["family_id"], v))
            c = conf.get((d["family_id"], vid)) if vid else None
            if c: stat["подтверждено: " + " и ".join(sorted(c))] += 1; continue
            if in_cards(d["family_id"], v): stat["подтверждено: карточка или цитата фамилии"] += 1; continue
            stat["не подтверждено"] += 1
            out.append({"family": names.get(d["family_id"], "?"), "family_id": d["family_id"], "village": v,
                        "v_table": bool(vid)})
    out.sort(key=lambda x: (x["family"], x["village"]))
    json.dump(out, open(ROOT / "data/razbor/sela-bez-istochnika.json", "w"), ensure_ascii=False, indent=1)
    by = defaultdict(list)
    for x in out: by[x["family"]].append(x["village"] + ("" if x["v_table"] else " *"))
    md = ["# Сёла на сайте без источника и без подтверждения", "",
          "Решение владельца 8.12.2026: перед запуском скрыть с сайта, из базы не удалять. Ниже список на просмотр.", "",
          "Считалось после разбора переписей 1863 и 1886 годов и Марзоева «Фамилии Осетии», вып. 1–4 и 6 (вып. 5 ждёт проверки).", "",
          "| Что | Сёл |", "|---|---|"] + [f"| {k} | {n} |" for k, n in sorted(stat.items(), key=lambda x: -x[1])] + [
          "", f"Фамилий: {len(by)}. Звёздочка: такого села нет в таблице сёл (название не нашлось на карте и в источниках).", "",
          "| Фамилия | Сёла |", "|---|---|"] + [f"| {f} | {', '.join(v)} |" for f, v in sorted(by.items())]
    (ROOT / "docs/sela-bez-istochnika.md").write_text("\n".join(md) + "\n")
    print(dict(stat), "фамилий", len(by))


if __name__ == "__main__":
    main(sys.argv[1])
