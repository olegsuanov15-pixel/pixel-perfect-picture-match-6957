"""Фамилии из переписей 1863/1886, которых нет в каталоге (очередь владельца, п. 7, 8.12.2026).

Правило (pravila, п. 2): новая фамилия только со своим содержимым — своя статья в одобренном источнике,
хотя бы одна карточка и одно село. Перепись даёт только село и число дворов (имён людей не берём),
поэтому одна перепись фамилию не создаёт: нужна ещё своя статья у Гутнова (2012) или в «Фамилиях Осетии».
Сёла из переписи «по порядку» (т. 8 хвост, т. 9) в подтверждение не идут.

  SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… python3 scripts/razbor/perepisi_familii.py plan
Результат: data/razbor/perepisi-familii.json и раздел в docs/perepisi-net-v-kataloge.md (не трогает базу).
"""
import json, sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from batch_familii import content, slug  # noqa: E402
from batch_zapis import rest  # noqa: E402
from perepisi_sverka import family_key  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
MIN_DVORY = 5


def plan():
    have = {family_key(f["name"]) for f in rest("families?select=name&order=id")}
    have |= {family_key(a["alias"]) for a in rest("family_aliases?select=alias&order=alias")}
    rows = json.load(open(ROOT / "data/razbor/perepisi.json"))["rows"]
    by = defaultdict(list)
    for r in rows:
        if family_key(r["surname"]) not in have: by[r["surname"]].append(r)
    art, gut = content()
    out = {"create": [], "list": []}
    for name, rs in sorted(by.items(), key=lambda x: -sum(r["dvory"] for r in x[1])):
        firm = [r for r in rs if r["how"] != "по порядку"]
        dvory = sum(r["dvory"] for r in rs)
        if dvory < MIN_DVORY: continue
        k = family_key(name)
        a, g = art.get(k, []), gut.get(k, [])
        item = {"name": name, "slug": slug(name), "dvory": dvory,
                "villages": sorted({r["village"] for r in firm}),
                "census": [{"village": r["village"], "tom": r["tom"], "dvory": r["dvory"], "pages": r["pages"]} for r in firm],
                "gutnov_pages": g, "marzoev": [{"vol": x["vol"], "pages": x["pages"]} for x in a]}
        (out["create"] if (a or g) and firm else out["list"]).append(item)
    json.dump(out, open(ROOT / "data/razbor/perepisi-familii.json", "w"), ensure_ascii=False, indent=1)
    print(f"нет в каталоге с {MIN_DVORY}+ дворами: {len(out['create']) + len(out['list'])}; со своей статьёй: {len(out['create'])}; только перепись: {len(out['list'])}")
    for c in out["create"][:60]:
        src = ([f"Гутнов с. {', '.join(map(str, c['gutnov_pages'][:2]))}"] if c["gutnov_pages"] else []) + [f"ФО вып. {m['vol']} с. {m['pages']}" for m in c["marzoev"]]
        print(f"  {c['name']} ({c['dvory']} дв.; {', '.join(c['villages'][:3])}): {'; '.join(src)}")


if __name__ == "__main__":
    {"plan": plan}[sys.argv[1]]()
