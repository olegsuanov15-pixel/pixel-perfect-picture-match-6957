"""Где упоминается фамилия: public/data/upominaniya/<первый знак id>.json = {family_id: {"m": [...], "census_only": bool}}.
Из ПАПКА/kandidaty.json (scripts/familii/sbor.py) и ПАПКА/families.json (свежая выгрузка). Имён людей нет: только книга и страница.
python3 scripts/familii/upominaniya.py ПАПКА"""
import json, re, sys, collections, os
D = sys.argv[1]
sys.path.insert(0, "scripts")
from lostosetia_families import key
K = json.load(open(f"{D}/kandidaty.json"))
fams = json.load(open(f"{D}/families.json"))
aliases = json.load(open(f"{D}/family_aliases.json"))
owner = {f["canonical_key"]: f["id"] for f in fams}
for a in aliases: owner.setdefault(a["alias_key"], a["family_id"])
FULL = {"Гутнов 2012": "Гутнов Ф. Х., «Осетинские фамилии», 2012", "Века и люди 1": "Гутнов Ф. Х., «Века и люди», вып. 1, 2001",
        "Века и люди 2": "Гутнов Ф. Х., «Века и люди», вып. 2, 2004", "Цагаева 1": "Цагаева А. Дз., «Топонимия Северной Осетии», ч. 1, 1971",
        "Цагаева 2": "Цагаева А. Дз., «Топонимия Северной Осетии», ч. 2, 1975", "Тменов": "Тменов В. Х., «Средневековые историко-архитектурные памятники Северной Осетии», 1984",
        "Тагаурские князья": "«Тагаурские князья в Северной Осетии»", "Осетия и осетины": "Челехсаты, «Осетия и осетины», 2009"}
for i in range(1, 7): FULL[f"Марзоев {i}"] = f"Марзоев И. Т. (сост.), «Фамилии Осетии», вып. {i}"
def full(src):
    m = re.match(r"^(.+?), с\. (.+)$", src)
    if m and m.group(1) in FULL: return f"{FULL[m.group(1)]}, с. {m.group(2)}"
    if src.startswith("Генеалогия"): return src.replace("Генеалогия", "«Генеалогия народов Кавказа», вып.", 1)
    return src
out = collections.defaultdict(dict)
for g in K["groups"]:
    fid = g["family_id"] or next((owner[key(f)] for f in g["forms"] if key(f) in owner), None)
    if not fid: continue
    srcs = []
    for s in g["srcs"]:
        t = full(s["src"])
        if t not in srcs: srcs.append(t)
    # Книги сначала, переписи в конце; одна строка на книгу и страницу.
    srcs.sort(key=lambda t: (("Посемейные" in t or "Именной список" in t), t))
    prev = out[fid[0]].get(fid, {"m": [], "census_only": True})
    prev["m"] = list(dict.fromkeys(prev["m"] + srcs))
    prev["census_only"] = prev["census_only"] and set(g["kinds"]) == {"перепись"}
    out[fid[0]][fid] = prev
os.makedirs("public/data/upominaniya", exist_ok=True)
for ch, data in out.items():
    json.dump(data, open(f"public/data/upominaniya/{ch}.json", "w"), ensure_ascii=False, separators=(",", ":"))
print("фамилий", sum(len(v) for v in out.values()), "файлов", len(out), "только перепись", sum(x["census_only"] for v in out.values() for x in v.values()))
