"""Сквозной сбор осетинских фамилий по всей библиотеке (задание 14.12.2026, п. А). В базу не пишет.
python3 scripts/familii/sbor.py ПАПКА  (в папке: pages.json, families.json, family_aliases.json) -> ПАПКА/kandidaty.json
Источники и правила — docs/pravila-ironkarta.md, раздел 2 «Полный список фамилий»."""
import json, re, sys, collections
D = sys.argv[1]
sys.path.insert(0, "scripts")
from lostosetia_families import key

pages = [p for p in json.load(open(f"{D}/pages.json")) if not (p.get("metadata") or {}).get("low_quality")]
families = json.load(open(f"{D}/families.json"))
aliases = json.load(open(f"{D}/family_aliases.json"))
LIB = "/Users/oleg/ironkarta/sources-library"
lost = json.load(open(f"{LIB}/lostosetia-2026/objects.json"))
asir = [json.loads(l) for l in open(f"{LIB}/as-ir-reestr-2023/rows.jsonl", encoding="utf-8")]

DOC = {"oo": "26dcb507", "spisok1863": "ded69dd8", "gutnov": "fdb9ed6f"}
CENSUS1886 = ("16f1dcd1", "181b5f74", "2677043b", "294daeed", "38b3a1d5", "40b78587", "6c532af6", "e40b4c6c")
TEXT = {"fdb9ed6f": "Гутнов 2012", "95dc7f89": "Века и люди 1", "588c42d4": "Века и люди 2", "cc131f03": "Марзоев 1",
        "6f2165e5": "Марзоев 2", "62c2745b": "Марзоев 3", "e46fc014": "Марзоев 4", "98e8744b": "Марзоев 5",
        "c036dc6f": "Марзоев 6", "0c3ee87d": "Цагаева 1", "500a986f": "Цагаева 2", "99a3df2f": "Тменов",
        "1ea1ae0c": "Тагаурские князья", "26dcb507": "Осетия и осетины", "0b599008": "Генеалогия X", "41201146": "Генеалогия X",
        "4d4000bf": "Генеалогия X", "783706b8": "Генеалогия V", "aac7ca97": "Генеалогия V", "f14d4328": "Генеалогия I"}
GEO = re.compile(r"(швили|дзе|ели|ули|иани|ани)$")

known = {}  # ключ -> id нашей фамилии
for f in families:
    known[f["canonical_key"]] = f["id"]
for a in aliases:
    known.setdefault(a["alias_key"], a["family_id"])
fam_name = {f["id"]: f["name"] for f in families}
asir_rows = collections.defaultdict(set)
for r in asir:
    for form in r["old_russian"] + r["new_russian_forms"] + r["ossetian_forms"] + r["georgian"]:
        if form.strip(): asir_rows[key(form)].add(r["row"])

# Группы: каждая запись источника — набор форм, которые источник приравнивает.
records = []  # {"forms": [..], "src": "...", "doc": id, "page": p, "kind": "словарь|список|перепись|текст|потерянная"}
def clean(f):
    f = re.sub(r"[«»\"'()\[\].;:]", "", f).strip(" ,-–—")
    f = re.sub(r"\s+", " ", f)
    return f
def good(f):
    return bool(re.fullmatch(r"[А-ЯЁÆ][а-яёæъь]+(?:-[А-ЯЁ][а-яё]+)?", f)) and len(f) >= 4

def plural(f):
    if re.search(r"(ов|ев|ёв|ин)$", f): return f + "ы"
    return f

by_doc = collections.defaultdict(list)
for p in pages: by_doc[p["document_id"][:8]].append(p)
for v in by_doc.values(): v.sort(key=lambda p: p["page_index"])

# 1. Словарь «Осетинские фамилии», Челехсаты, с. 885–905: «Ирон / Ирон - Русская, Русская, Грузинская».
for p in by_doc[DOC["oo"]]:
    try: pp = int(p["printed_page"])
    except: continue
    if not 885 <= pp <= 905: continue
    text = re.sub(r"-\s*\n\s*(?=[а-яё])", "", p["content"] or "")  # перенос внутри слова
    text = re.sub(r",[ \t]*\n[ \t]*(?![^\n]*\s[-–—]\s)", ", ", text)  # перенос после запятой, если следующая строка не новая статья
    text = re.sub(r",[ \t]*\n", "\n", text)
    for line in text.split("\n"):
        m = re.match(r"^\s*(.+?)\s+[-–—]\s+(.+)$", line)
        if not m: continue
        left = [clean(x) for x in re.split(r"[/()]|\s(?=[А-ЯЁÆ])", m.group(1))]
        right = [clean(x) for x in re.split(r"[,/]|\s[-–—]\s", m.group(2))]
        forms = [x for x in left + right if good(x)]
        rus = [x for x in right if good(x) and not GEO.search(x)]
        if rus: records.append({"forms": forms, "main": rus[0], "src": f"Челехсаты, «Осетия и осетины», 2009, с. {pp}", "page": pp, "kind": "словарь"})

# 2. Список Чичинадзе, там же, с. 867–871: «Грузинская - Ирон «Русская/Русская»».
for p in by_doc[DOC["oo"]]:
    try: pp = int(p["printed_page"])
    except: continue
    if not 867 <= pp <= 871: continue
    text = re.sub(r"-\s*\n\s*(?=[а-яё])", "", p["content"] or "")
    for m in re.finditer(r"(?m)^\s*([А-ЯЁ][а-яё]+(?:швили|дзе|ели|ули))\s*-\s*([^\n]*?)«([^»]+)»", text):
        rus = [clean(x) for x in re.split(r"[/,]", m.group(3))]
        rus = [x for x in rus if good(x) and not GEO.search(x)]
        osse = [clean(x) for x in re.split(r"[/]", m.group(2))]
        if rus: records.append({"forms": [m.group(1)] + [x for x in osse if good(x)] + rus, "main": rus[0], "src": f"Челехсаты, «Осетия и осетины», 2009, с. {pp} (список Чичинадзе)", "page": pp, "kind": "словарь"})

# 3. «Потерянная Осетия», поле «Связь с фамилиями»: «Балауевы (Балауовы)» — источник даёт обе формы одной фамилии.
for o in lost:
    fam = o.get("families") or []
    if isinstance(fam, str):
        try: fam = json.loads(fam.replace("'", '"'))
        except: fam = []
    for item in fam:
        # Скобки здесь не всегда другое написание («Тхостовы (Алборовы)»), поэтому каждая форма — отдельная запись.
        for x in re.split(r"[()/,]", item):
            x = clean(x)
            if good(x) and re.search(r"(ы|та|тæ)$", x):
                records.append({"forms": [x], "main": x, "src": f"«Потерянная Осетия», объект {o['object_id']}", "page": o["url"], "kind": "потерянная"})

# 4. Именной список 1863 года: указатель «аул — фамилии (опознанные издателями)», только множественная форма.
for p in by_doc[DOC["spisok1863"]]:
    lines = [l.strip() for l in (p["content"] or "").split("\n")]
    plur = [l for l in lines if re.fullmatch(r"[А-ЯЁ][а-яё]+(?:овы|евы|ёвы|ины|ты)", l)]
    if len(plur) < 3: continue
    for l in plur: records.append({"forms": [l], "main": l, "src": f"«Именной список… 1863 года», 2021, с. {p['printed_page']}", "page": p["printed_page"], "kind": "перепись"})

# 5. Посемейные списки 1886 года: глава двора «ФАМИЛИЕВ Имя Отчество» — берём только фамилию.
c1886 = collections.Counter(); c1886_src = {}
for d in CENSUS1886:
    for p in by_doc[d]:
        for m in re.finditer(r"\b([А-ЯЁ]{3,}(?:ОВ|ЕВ|ИН))\s+[А-ЯЁ][а-яё]+", p["content"] or ""):
            f = plural(m.group(1).capitalize())
            c1886[f] += 1; c1886_src.setdefault(f, (d, p["printed_page"]))
for f, n in c1886.items():
    if n >= 2 and good(f): records.append({"forms": [f], "main": f, "src": f"«Посемейные списки… 1886 год», с. {c1886_src[f][1]}", "page": c1886_src[f][1], "kind": "перепись", "doc": c1886_src[f][0]})

# 5а. Разбор переписей 8.12 (data/razbor/perepisi.json, scripts/razbor/perepisi.py): фамилия, село, том, страницы, без имён.
CENSUS_ROWS = json.load(open("/Users/oleg/ironkarta/data/razbor/perepisi.json"))["rows"]
for r in CENSUS_ROWS:
    f = r["surname"]
    if not good(f): continue
    where = "«Именной список… 1863 года», 2021" if r["tom"] == "1863" else f"«Посемейные списки… 1886 год», т. {r['tom']}"
    records.append({"forms": [f], "main": f, "src": f"{where}, с. {', '.join(r['pages'][:3])} ({r['village']})", "page": r["pages"][0], "kind": "перепись"})

# 6. Текст книг: форма на -овы/-евы как род — после слов «фамилия, род, колено, потомки» или в перечне из трёх и больше.
PL = r"[А-ЯЁ][а-яё]{2,}(?:овы|евы|ёвы)"
CTX = re.compile(r"(фамили\w*|род\w*|колен\w*|потомк\w*|предк\w*|тухум\w*|ветв\w*)\s*(?:—|-|:)?\s*$", re.I)
for d, label in TEXT.items():
    for p in by_doc[d]:
        t = re.sub(r"-\s*\n\s*(?=[а-яё])", "", p["content"] or "")
        t = re.sub(r"\s+", " ", t)
        hits = set()
        for m in re.finditer(rf"(?:{PL})(?:\s*(?:,|и)\s*(?:{PL}))+", t):  # перечень
            words = re.findall(PL, m.group(0))
            if len(words) >= 3: hits.update(words)
        for m in re.finditer(PL, t):
            if CTX.search(t[max(0, m.start() - 25):m.start()]): hits.add(m.group(0))
        for w in hits: records.append({"forms": [w], "main": w, "src": f"{label}, с. {p['printed_page']}", "page": p["printed_page"], "kind": "текст", "doc": d})

# Сведение: формы одной записи — одна фамилия. Если формы записи попадают в две разные наши фамилии — не клеим, в спорные.
parent = {}
def find(x):
    while parent.setdefault(x, x) != x: parent[x] = parent[parent[x]]; x = parent[x]
    return x
def owner(k): return known.get(k)
conflicts = []
for r in records:
    ks = [key(f) for f in r["forms"]]
    ours = {owner(k) for k in ks if owner(k)}
    if len(ours) > 1:
        conflicts.append({"forms": r["forms"], "src": r["src"], "ours": sorted(fam_name[i] for i in ours)}); r["skip"] = True; continue
    for k in ks[1:]:
        a, b = find(ks[0]), find(k)
        if a == b: continue
        oa = {owner(x) for x in (a, b) if owner(x)}
        parent[b] = a
# Группы и привязка к нашим фамилиям; группа, тянущая две наши фамилии через цепочку, тоже в спорные.
groups = collections.defaultdict(lambda: {"forms": collections.defaultdict(set), "kinds": set(), "srcs": [], "main": None})
for r in records:
    if r.get("skip"): continue
    g = groups[find(key(r["forms"][0]))]
    for f in r["forms"]: g["forms"][f].add(r["src"])
    g["kinds"].add(r["kind"]); g["srcs"].append({"src": r["src"], "kind": r["kind"]})
    if r["kind"] in ("словарь", "потерянная") and not g["main"]: g["main"] = r["main"]
    if not g["main"]: g["main"] = r["main"]
# Группы, ведущие к одной нашей фамилии, — одна группа.
merged = {}
for root, g in list(groups.items()):
    ours = sorted({owner(key(f)) for f in g["forms"] if owner(key(f))})
    if len(ours) == 1 and ours[0] in merged:
        m = merged[ours[0]]
        for f, s_ in g["forms"].items(): m["forms"][f] |= s_
        m["kinds"] |= g["kinds"]; m["srcs"] += g["srcs"]; del groups[root]
    elif len(ours) == 1: merged[ours[0]] = g
out = []; dropped = []
for root, g in groups.items():
    ours = sorted({owner(key(f)) for f in g["forms"] if owner(key(f))})
    if len(ours) > 1:
        conflicts.append({"forms": sorted(g["forms"]), "src": "цепочка записей", "ours": sorted(fam_name[i] for i in ours)}); continue
    in_asir = any(key(f) in asir_rows for f in g["forms"])
    # Новая фамилия без словаря Челехсаты: нужна строка в реестре АС-ИР или два разных вида источников (перепись и книга и т. п.).
    if not ours and "словарь" not in g["kinds"] and not in_asir and len(g["kinds"]) < 2:
        dropped.append({"main": g["main"], "kinds": sorted(g["kinds"]), "srcs": g["srcs"][:3]}); continue
    out.append({"main": g["main"], "family_id": ours[0] if ours else None, "our_name": fam_name[ours[0]] if ours else None,
                "forms": {f: sorted(s) for f, s in g["forms"].items()}, "kinds": sorted(g["kinds"]), "asir": in_asir,
                "srcs": g["srcs"]})
for c in conflicts:  # отдельные строки АС-ИР у наших фамилий — по правилу это разные фамилии
    rows = [asir_rows.get(key(n), set()) for n in c["ours"]]
    c["asir_separate"] = all(rows) and not set.intersection(*rows)
json.dump({"groups": out, "conflicts": conflicts, "dropped": dropped}, open(f"{D}/kandidaty.json", "w"), ensure_ascii=False, indent=0)
new = [g for g in out if not g["family_id"]]
print("записей", len(records), "групп", len(out), "наших", len(out) - len(new), "новых", len(new), "спорных", len(conflicts), "отсеяно (нет в словаре и АС-ИР)", len(dropped))
c = collections.Counter(" + ".join(g["kinds"]) for g in new)
for k, n in c.most_common(): print(n, k)
