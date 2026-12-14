"""План записи сквозного прогона фамилий (14.12.2026): из ПАПКА/kandidaty.json и выгрузки базы.
В базу не пишет. python3 scripts/familii/plan.py ПАПКА -> ПАПКА/plan.json и сводка в stdout.
В ПАПКЕ: kandidaty.json, families.json, family_aliases.json, villages.json, village_aliases.json, fv.json (family_villages)."""
import json, re, sys, collections
D = sys.argv[1]
sys.path.insert(0, "scripts")
from lostosetia_families import key
TR = dict(zip("абвгдеёжзийклмнопрстуфхцчшщъыьэюяæ", ["a","b","v","g","d","e","e","zh","z","i","y","k","l","m","n","o","p","r","s","t","u","f","kh","ts","ch","sh","shch","","y","","e","yu","ya","ae"]))
def slug(name): return "".join(TR.get(c, c) for c in name.lower()).replace(" ", "-")
def place_key(v):
    v = re.sub(r"\([^)]*\)", " ", v).strip().rstrip(".")
    return re.sub(r"\s+", " ", v.lower().replace("ё", "е")).strip()

K = json.load(open(f"{D}/kandidaty.json"))
families = json.load(open(f"{D}/families.json"))
aliases = json.load(open(f"{D}/family_aliases.json"))
villages = json.load(open(f"{D}/villages.json"))
valiases = json.load(open(f"{D}/village_aliases.json"))
fv = json.load(open(f"{D}/fv.json"))
census_rows = json.load(open("/Users/oleg/ironkarta/data/razbor/perepisi.json"))["rows"]
fam_by_id = {f["id"]: f for f in families}
known = {f["canonical_key"]: f["id"] for f in families}
for a in aliases: known.setdefault(a["alias_key"], a["family_id"])
slugs = {f["slug"] for f in families}

def alias_ok(form, owner_key_set):
    k = key(form)
    return len(re.sub(r"[^а-яёæ]", "", form.lower())) >= 4 and k not in owner_key_set

# 1. Склейки: словарь приравнивает две наши фамилии, у АС-ИР они не в разных строках.
merges, keep_apart = [], []
seen = set()
for c in K["conflicts"]:
    pair = tuple(sorted(c["ours"]))
    if pair in seen: continue
    seen.add(pair)
    (keep_apart if c["asir_separate"] else merges).append({"pair": pair, "src": c["src"]})

# 2. Новые фамилии и написания.
new, alias_adds = [], []
taken = set(known)  # ключи, уже занятые нашими фамилиями
for g in K["groups"]:
    if g["family_id"]: continue
    taken.update(key(f) for f in g["forms"])
for g in K["groups"]:
    forms = g["forms"]
    if g["family_id"]:
        fid = g["family_id"]
        for f, srcs in forms.items():
            k = key(f)
            if k in known: continue
            if len(re.sub(r"[^а-яёæ]", "", f.lower())) < 4: continue
            alias_adds.append({"family_id": fid, "family": fam_by_id[fid]["name"], "alias": f, "source": "написание: " + srcs[0]})
            known[k] = fid
        continue
    main = g["main"]
    s = slug(main); n = 2
    while s in slugs: s = f"{slug(main)}-{n}"; n += 1
    slugs.add(s)
    al = []
    for f, srcs in forms.items():
        if key(f) == key(main) or len(re.sub(r"[^а-яёæ]", "", f.lower())) < 4: continue
        al.append({"alias": f, "source": "написание: " + srcs[0]})
    census_only = set(g["kinds"]) == {"перепись"}
    new.append({"name": main, "slug": s, "aliases": al, "kinds": g["kinds"], "census_only": census_only,
                "keys": sorted({key(f) for f in forms}), "mentions": sorted({x["src"] for x in g["srcs"]})})

# 3. Сёла новых фамилий по переписям: только северные; одноимённое — туда же, куда уже стоят связи этого села и тома.
vkey = collections.defaultdict(list)
for v in villages:
    vkey[place_key(v["name"])].append(v)
for a in valiases:
    v = next((x for x in villages if x["id"] == a["village_id"]), None)
    if v: vkey[place_key(a["alias"])].append(v)
south = lambda v: (v.get("qualifier") or "").lower() in ("южная осетия", "кударское ущелье")
used = collections.defaultdict(collections.Counter)  # (село в переписи, том) -> village_id
for r in fv:
    for c in r.get("census") or []:
        used[(place_key(c.get("село в переписи") or ""), str(c.get("том") or c.get("год")))][r["village_id"]] += 1
new_by_key = {k: n for n in new for k in n["keys"]}
links = collections.defaultdict(list); unresolved = collections.Counter()
for r in census_rows:
    n = new_by_key.get(key(r["surname"]))
    if not n: continue
    tom = r["tom"]; pk = place_key(r["village"])
    cands = [v for v in {v["id"]: v for v in vkey.get(pk, [])}.values() if not south(v)]
    vid = None
    if len(cands) == 1: vid = cands[0]["id"]
    elif used.get((pk, tom)):
        vid = used[(pk, tom)].most_common(1)[0][0]
    if not vid:
        unresolved[f"{r['village']} ({'1863' if tom == '1863' else '1886, т. ' + tom})"] += 1; continue
    links[(n["slug"], vid)].append({"год": 1863 if tom == "1863" else 1886, "том": None if tom == "1863" else tom,
                                     "дворы": r["dvory"], "страницы": r["pages"], "село в переписи": r["village"]})
vname = {v["id"]: v["name"] + (f" ({v['qualifier']})" if v.get("qualifier") else "") for v in villages}
plan = {"merges": merges, "keep_apart": keep_apart, "new": new, "alias_adds": alias_adds,
        "links": [{"slug": s, "village_id": v, "site_name": vname[v], "census": c} for (s, v), c in links.items()],
        "unresolved_villages": unresolved.most_common(), "dropped": K["dropped"]}
json.dump(plan, open(f"{D}/plan.json", "w"), ensure_ascii=False, indent=0)
print("склеек", len(merges), [m["pair"] for m in merges]); print("не клеим (АС-ИР раздельно)", len(keep_apart))
print("новых фамилий", len(new), "из них только перепись", sum(n["census_only"] for n in new))
print("написаний новым", sum(len(n["aliases"]) for n in new), "написаний нашим", len(alias_adds))
print("связей с сёлами у новых", len(links), "фамилий с сёлами", len({s for s, _ in links}), "строк переписи без села", sum(unresolved.values()))
print("не нашли село:", unresolved.most_common(15))
