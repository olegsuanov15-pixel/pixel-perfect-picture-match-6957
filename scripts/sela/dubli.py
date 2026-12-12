"""Пары написаний одного села в villages (решение владельца 12.12.2026): разница в одной букве, «ы/и», «ъ», дефис.
«Верхний/Нижний/Стыр/Чысыл» и разные уточнения не склеиваются. Основное написание: то, что чаще у Гутнова 2012.
python3 scripts/sela/dubli.py ПАПКА → ПАПКА/dubli.json"""
import json, sys, re, math, collections
D = sys.argv[1]
vs = json.load(open(f"{D}/villages.json"))
fv = json.load(open(f"{D}/family_villages.json"))
pages = json.load(open(f"{D}/pages.json"))
GUT = "fdb9ed6f-dbbe-49ec-a8ed-5bb515cc634a"
gtext = " ".join(p["content"] or "" for p in pages if p["document_id"] == GUT).replace("ё", "е")
links = collections.Counter(x["village_id"] for x in fv)
PREFIX = re.compile(r"^(верхн|нижн|стыр|чысыл|старый|новый|ново|верх|нижн|ст\.|н\.|в\.)", re.I)
def norm(n):
    n = n.lower().replace("ё", "е").replace("ъ", "").replace("ь", "")
    n = re.sub(r"[-\s]", "", n)
    return n.replace("ы", "и").replace("й", "и")
def lev1(a, b):
    if a == b: return True
    if abs(len(a) - len(b)) > 1: return False
    if len(a) == len(b): return sum(x != y for x, y in zip(a, b)) == 1
    if len(a) > len(b): a, b = b, a
    return any(b[:i] + b[i + 1:] == a for i in range(len(b)))
def km(a, b):
    if None in (a["lat"], a["lon"], b["lat"], b["lon"]): return None
    dy = (a["lat"] - b["lat"]) * 111; dx = (a["lon"] - b["lon"]) * 111 * math.cos(math.radians(a["lat"]))
    return round(math.hypot(dx, dy), 1)
def gcount(name):
    w = name.replace("ё", "е"); st = w[:-1] if len(w) > 4 and w[-1] in "аиыяоеу" else w
    return len(re.findall(r"(?<![А-ЯЁа-яё])" + re.escape(st) + r"(?:а|я|у|ю|е|и|ы|о|ом|ем|ой|ей)?(?![а-яё])", gtext))
pairs = []
for i, a in enumerate(vs):
    for b in vs[i + 1:]:
        na, nb = norm(a["name"]), norm(b["name"])
        if len(na) < 4 or len(nb) < 4: 
            if na != nb: continue
        if bool(PREFIX.match(a["name"])) != bool(PREFIX.match(b["name"])): continue
        pa, pb = PREFIX.match(a["name"]), PREFIX.match(b["name"])
        if pa and pb and pa.group(0)[:4].lower() != pb.group(0)[:4].lower(): continue
        if (a.get("qualifier") or "") != (b.get("qualifier") or "") and a.get("qualifier") and b.get("qualifier"): continue
        if not lev1(na, nb): continue
        d = km(a, b)
        ga, gb = gcount(a["name"]), gcount(b["name"])
        main, other = (a, b) if (ga, links[a["id"]]) >= (gb, links[b["id"]]) else (b, a)
        pairs.append({"main": main["name"], "main_id": main["id"], "other": other["name"], "other_id": other["id"],
                      "q_main": main.get("qualifier"), "q_other": other.get("qualifier"),
                      "km": d, "gutnov": {main["name"]: max(ga, gb) if main is a and ga >= gb else (ga if main is a else gb), other["name"]: (gb if main is a else ga)},
                      "links": {main["name"]: links[main["id"]], other["name"]: links[other["id"]]},
                      "same_norm": na == nb})
json.dump(pairs, open(f"{D}/dubli.json", "w"), ensure_ascii=False, indent=1)
print(len(pairs), "пар")
for p in pairs: print(p["main"], p["q_main"] or "", "|", p["other"], p["q_other"] or "", "|", p["km"], "км |", p["gutnov"], p["links"])
