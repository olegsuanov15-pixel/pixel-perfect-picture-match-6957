"""Одноимённые сёла (задание владельца 12.12.2026): название, у которого в villages одна запись (или одна на ущелье),
а источники называют его в нескольких местах (как Фазикау, Цамад, Ногкау). Ничего не пишет в базу: только список для
владельца. Вход: папка с выгрузкой (villages.json, village_aliases.json, family_villages.json, docs.json, pages.json).
python3 scripts/sela/odnoimennye.py ПАПКА > docs/sela-odnoimennye-…md"""
import json, math, re, sys, collections
D = sys.argv[1]
villages = json.load(open(f"{D}/villages.json"))
aliases = json.load(open(f"{D}/village_aliases.json"))
links = json.load(open(f"{D}/family_villages.json"))
docs = {d["id"]: d for d in json.load(open(f"{D}/docs.json"))}
pages = json.load(open(f"{D}/pages.json"))
lost = json.load(open("src/data/abandoned-villages.json"))

def norm(w): return re.sub(r"[^а-я]", "", w.lower().replace("ё", "е").replace("ы", "и").replace("ъ", "").replace("æ", "а"))
def km(a, b):
    if None in (a[0], a[1], b[0], b[1]): return None
    dx = (a[1] - b[1]) * 111.32 * math.cos(math.radians((a[0] + b[0]) / 2)); dy = (a[0] - b[0]) * 110.57
    return math.hypot(dx, dy)
# Ущелье: «Алагирского ущелья», «в Куртатинском ущелье» → основа «алагир», «куртатин».
GORGE = r"([А-ЯЁ][а-яё]+?)(?:ск|цк)(?:ое|ого|ом|ому|им|ий|ая|ой|ую)\s+ущель"
def gstem(word): return norm(word)[:6]
# Крупные районы: разные названия одного ущелья (Фиагдонское = Куртатинское) и боковые ущелья внутри района.
REGION = {
    "дигорское": ["дигор", "урух", "сонгут", "стурди", "ираф", "уруссе", "донифа", "галиат", "моска", "кумбул", "фаснал", "задале", "камунт", "мацута"],
    "алагирское (с Цейским, Зругским, Закинским, Мамисонским)": ["алагир", "ардон", "архон", "цейск", "цей", "садон", "урсдо", "кассар", "адайко", "унал", "мизур", "нузал", "касар", "закин", "заккад", "зака", "зруг", "мамисо", "нарск", "нар", "згид", "бадск", "ход", "холст", "туал", "тиб"],
    "куртатинское (Фиагдонское, Хилакское)": ["куртат", "фиагдо", "хилак", "цимит", "цмити", "ларгвис", "хидик"],
    "тагаурское (Даргавское, Гизельдонское, Кобанское, Санибанское, Кармадонское)": ["тагаур", "даргав", "гизель", "кобан", "санибан", "саниба", "кармад", "геналд", "терск", "дарьял", "куртат-тагаур", "майрам", "тменик"],
    "Южная Осетия (Кударское, Джавское, Лиахвское, Ксанское и др.)": ["кудар", "джав", "лиахв", "ксан", "рукск", "рук", "чесел", "квайс", "магла", "кешел", "ерман", "гуфт", "зонкар", "мсхлеб", "цхинв", "знаур", "ленинг", "джоджо", "сбийск", "сба", "пацск", "кешелт", "кобинс"],
    "Трусовское (Грузия)": ["трусов", "трусо"],
}
def region(word):
    w = norm(word)
    for r, stems in REGION.items():
        if any(w.startswith(x) for x in stems): return r
    return None

by_key = collections.defaultdict(list)
for v in villages: by_key[norm(re.sub(r"\(.*?\)", "", v["name"]))].append(v)
names = {}
for v in villages: names.setdefault(norm(re.sub(r"\(.*?\)", "", v["name"])), v["name"].split(" (")[0])
nlinks = collections.Counter(l["village_id"] for l in links)

# 1) «Потерянная Осетия»: все записи с этим названием (основным или в скобках).
lost_by = collections.defaultdict(list)
for x in lost:
    for part in re.split(r"[(),]", x["name"]):
        k = norm(part)
        if len(k) >= 3: lost_by[k].append(x)

# 2) Книги: «с./аул/селение X … такого-то ущелья» в одной фразе (не дальше 60 знаков).
USE = [i for i, d in docs.items() if not re.search(r"Посемейные|Именной список|Осетия и осетины|История Осетии", d["title"])]
book_by = collections.defaultdict(list)
keys = {k for k in by_key if len(k) >= 4}
for p in pages:
    if p["document_id"] not in USE or (p.get("metadata") or {}).get("low_quality"): continue
    text = re.sub(r"\s+", " ", p["content"] or "")
    for m in re.finditer(r"(?:с\.|сел[а-яё]*|аул[а-яё]*|селени[а-яё]*)\s+([А-ЯЁ][а-яё-]+(?:\s[А-ЯЁ][а-яё-]+)?)([^.;]{0,60}?)" + GORGE, text):
        k = norm(m.group(1))
        if k not in keys: continue
        # Между селом и ущельем другое название: ущелье может относиться к нему, не берём.
        if re.search(r"[А-ЯЁ]", m.group(2)) or re.search(r"(?<![а-я])(?:и|а также|откуда|куда|оттуда|потом|затем|в)\s", m.group(2) + " "): continue
        book_by[k].append({"gorge": gstem(m.group(3)), "word": m.group(3), "doc": p["document_id"], "page": p["printed_page"], "frag": m.group(0)[:140]})

def short(doc_id, page):
    d = docs[doc_id]; t = d["title"]
    if str(page).startswith("http"): return f"«{t}», {page}"
    a = (d.get("author_or_organization") or "").split(";")[0].split(" (")[0]
    return f"{a + ', ' if a else ''}«{re.split(r'[.:] (?:Сборник|Часть|Из истории)', t)[0][:60]}», {d.get('publication_year') or ''}, с. {page}"

out = []
for k, recs in sorted(by_key.items(), key=lambda kv: names[kv[0]]):
    places = []  # место: район, точка, источник
    for x in lost_by.get(k, []):
        w = x.get("gorge") or x.get("society") or ""
        places.append({"where": w or "?", "r": region(w.split()[0]) if w else None, "pt": (x["lat"], x["lng"]), "src": f"«Потерянная Осетия», объект {x['id']}"})
    for b in book_by.get(k, []):
        places.append({"where": b["word"] + "ское ущелье", "r": region(b["word"]), "pt": (None, None), "src": short(b["doc"], b["page"]) if str(b["page"]).strip() else None})
    # Место без района (у «Потерянной Осетии» нет ущелья) не считается отдельным: по нему не понять, другое ли это село.
    places = [pl for pl in places if pl["src"] and pl["r"]]
    if not places: continue
    # Группы мест: разные районы — разные места; в одном районе — только точки «Потерянной Осетии» дальше 5 км.
    groups = []
    for pl in places:
        for grp in groups:
            same_r = pl["r"] and pl["r"] == grp["r"]
            far = [km(pl["pt"], o["pt"]) for o in grp["items"] if km(pl["pt"], o["pt"]) is not None]
            if (same_r and not (far and min(far) > 5)) or (far and min(far) <= 5) or (not pl["r"] and not far):
                grp["items"].append(pl); break
        else: groups.append({"r": pl["r"], "items": [pl]})
    # Одно место у записи в базе тоже считается (её точка или уточнение).
    if len(groups) < 2: continue
    if len(recs) >= len(groups): continue  # в базе уже столько же записей, сколько мест
    out.append((names[k], recs, groups))

print("# Одноимённые сёла: одно название в базе, несколько мест в источниках (12.12.2026)\n")
print("Собрано скриптом scripts/sela/odnoimennye.py, ничего не разделено. Место — ущелье из «Потерянной Осетии» или из фразы книги")
print("«с. X … такого-то ущелья»; точки «Потерянной Осетии» ближе 5 км и одно ущелье считаются одним местом.")
print("Нужно «ок» владельца по каждому названию, прежде чем разделять. Похожие написания здесь не сравниваются: только одно и то же название.\n")
print(f"Названий в списке: {len(out)}.\n")
for name, recs, groups in out:
    print(f"## {name}\n")
    for v in recs:
        q = f" ({v['qualifier']})" if v.get("qualifier") else ""
        pt = f"{v['lat']:.4f}, {v['lon']:.4f}" if v["lat"] is not None else "без точки"
        print(f"- **В базе:** {v['name']}{q}, точка {pt} ({v.get('coord_source') or 'источник точки не указан'}), связей с фамилиями: {nlinks[v['id']]}")
    for i, g in enumerate(groups, 1):
        where = [g["r"] or "район не определён"] + sorted({it["where"] for it in g["items"]})
        srcs = sorted({it["src"] for it in g["items"]})
        pts = [it["pt"] for it in g["items"] if it["pt"][0] is not None]
        ptxt = f"; точка {pts[0][0]:.4f}, {pts[0][1]:.4f}" if pts else ""
        print(f"- **Место {i}:** {where[0]} ({', '.join(where[1:])}){ptxt}. Источники: {'; '.join(srcs[:5])}{' и ещё ' + str(len(srcs) - 5) if len(srcs) > 5 else ''}")
    print()
