"""Памятники культуры «Потерянной Осетии» → src/data/monuments.json для слоя «Памятники» на карте.

    python3 scripts/build-monuments.py sources-library/lostosetia-2026/objects.json catalog.json \
        sources-library/as-ir-reestr-2023/rows.jsonl src/data/monuments.json [report.json]

catalog.json — выгрузка каталога из базы: [{"n": название, "k": canonical_key, "a": [alias_key, ...]}, ...]
  (select json_agg(json_build_object('n',f.name,'k',f.canonical_key,'a',
     (select coalesce(json_agg(a.alias_key),'[]') from family_aliases a where a.family_id=f.id))) from families f)

Берутся только «памятники культуры» с координатами; фото и описания не копируются.
Фамилия памятника связывается с нашей (поле "f" — название фамилии в каталоге), только если:
  1) family_key совпадает с названием нашей фамилии, или
  2) с любым её вариантом написания из family_aliases, или
  3) отличается от нашей на одну букву И обе формы стоят в одной строке реестра АС-ИР 2023.
«Санаев (Айляров)» — две фамилии: если части скобок указывают на разные наши фамилии
или одна из них не наша, каждая часть показывается отдельно.
"""
import json, re, sys, unicodedata

src, catalog_path, asir_path, out = sys.argv[1:5]
report_path = sys.argv[5] if len(sys.argv) > 5 else None

def canon(value):  # = public.canonical_family_name / src/lib/family-normalization.ts
    n = unicodedata.normalize("NFKC", value).strip()
    n = re.sub(r"\s+", " ", n).lower()
    if re.search(r"[a-z]", n):
        n = re.sub(r"off$", "ov", n); n = re.sub(r"eff$", "ev", n)
        pairs = {"shch": "щ", "sch": "щ", "yo": "ё", "zh": "ж", "kh": "х", "ts": "ц", "ch": "ч", "sh": "ш", "yu": "ю", "ya": "я"}
        n = re.sub(r"shch|sch|yo|zh|kh|ts|ch|sh|yu|ya", lambda m: pairs[m.group(0)], n)
        letters = dict(a="а", b="б", v="в", g="г", d="д", e="е", z="з", i="и", j="й", k="к", l="л", m="м", n="н", o="о", p="п", r="р", s="с", t="т", u="у", f="ф", h="х", c="к", y="ы", w="в", q="к", x="кс")
        n = re.sub(r"[a-z]", lambda m: letters.get(m.group(0), m.group(0)), n)
    n = re.sub(r"(ов|ев|ёв|ин)(а|ы)?$", r"\1ы", n)
    return n[:1].upper() + n[1:] if n else ""

def key(value):  # = public.family_key
    return canon(value).lower().replace("ё", "е")

def one_letter(a, b):
    if abs(len(a) - len(b)) > 1 or a == b:
        return False
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a):
        row = [i + 1]
        for j, y in enumerate(b):
            row.append(min(row[j] + 1, prev[j + 1] + 1, prev[j] + (x != y)))
        prev = row
    return prev[-1] == 1

catalog = json.load(open(catalog_path, encoding="utf-8"))
by_name = {c["k"]: c["n"] for c in catalog}
by_alias = {}
for c in catalog:
    for alias in c["a"]:
        if alias and alias != c["k"]:
            by_alias.setdefault(alias, set()).add(c["n"])
name_key = {c["n"]: c["k"] for c in catalog}

asir_rows = []
for line in open(asir_path, encoding="utf-8"):
    row = json.loads(line)
    forms = row["old_russian"] + row["new_russian_forms"] + row["ossetian_forms"] + row["english_forms"] + row["georgian"]
    asir_rows.append((row["row"], {key(form) for form in forms if form.strip()}))

report = {"alias": {}, "asir": {}, "near_left": {}, "split": []}

def resolve(name):
    """Название нашей фамилии для написания из памятника, или None."""
    k = key(name)
    if k in by_name:
        return by_name[k]
    owners = by_alias.get(k, set())
    if len(owners) == 1:
        report["alias"][name] = next(iter(owners))
        return next(iter(owners))
    near = sorted(n for n, nk in name_key.items() if one_letter(k, nk))
    linked = [n for n in near if any(k in forms and name_key[n] in forms for _, forms in asir_rows)]
    if len(linked) == 1:
        rows = [r for r, forms in asir_rows if k in forms and name_key[linked[0]] in forms]
        report["asir"][name] = [linked[0], rows]
        return linked[0]
    if near:
        report["near_left"][name] = near
    return None

# Решение владельца: это две разные фамилии, хотя написания отличаются на одну букву.
ALWAYS_SPLIT = {"Уртаевы (Муртаевы)"}

def entries(label):
    parts = [p.strip() for p in re.split(r"[()]", label) if p.strip()]
    if len(parts) == 1:
        found = resolve(parts[0])
        return [{"n": label, **({"f": found} if found else {})}]
    found = [resolve(p) for p in parts]
    known = [f for f in found if f]
    if not known:
        return [{"n": label}]
    # «Балауевы (Балауовы)», «Элкановы (Елкановы)», «Макиевы (Махъит?)» — одна фамилия в двух написаниях:
    # все части наши и об одной фамилии, или не найденная часть — пометка с «?» либо отличается на одну букву.
    target = name_key[known[0]]
    same = label not in ALWAYS_SPLIT and len(set(known)) == 1 and all(f or "?" in p or one_letter(key(p), target) for p, f in zip(parts, found))
    if same:
        return [{"n": label, "f": known[0]}]
    report["split"].append([label, [canon(p) for p in parts], found])
    return [{"n": canon(p), **({"f": f} if f else {})} for p, f in zip(parts, found)]

KIND = {
    "боевые укрепления и замки": "tower",
    "склепы и могильники": "crypt",
    "братские могилы": "crypt",
    "одиночные захоронения": "crypt",
    "ритуальные": "shrine",
    "жилые": "dwelling",
    "памятные знаки": "memorial",
}

def clean(value):
    return (value or "").strip().replace("состоянее", "состояние")

rows = []
for item in json.load(open(src, encoding="utf-8")):
    if not item["category"].startswith("памятники культуры") or item["latitude"] is None or item["longitude"] is None:
        continue
    lat, lng = float(item["latitude"]), float(item["longitude"])
    if not (41.5 < lat < 44.5 and 42.5 < lng < 45.5):
        print("вне Осетии, пропущен:", item["object_id"], item["name"], file=sys.stderr)
        continue
    purpose = clean(item["purpose"])
    families = []
    for entry in (entry for name in item["families"] if clean(name) for entry in entries(clean(name))):
        if entry not in families:  # «Уртаевы» и «Уртаевы (Муртаевы)» в одном списке — одна запись
            families.append(entry)
    row = {
        "id": item["object_id"],
        "name": clean(item["name"]).rstrip("."),
        "kind": KIND.get(purpose, "other"),
        "purpose": purpose,
        "gorge": clean(item["location"]),
        "society": clean(item["society"]),
        "status": clean(item["other_fields"].get("Статус")),
        "condition": clean(item["condition"]),
        "families": families,
        "lat": round(lat, 6),
        "lng": round(lng, 6),
    }
    rows.append({k: v for k, v in row.items() if v not in ("", [])})

rows.sort(key=lambda row: row["id"])
with open(out, "w", encoding="utf-8") as file:
    json.dump(rows, file, ensure_ascii=False, separators=(",", ":"))
    file.write("\n")
links = sum(1 for r in rows for f in r.get("families", []) if "f" in f)
print(len(rows), "памятников,", links, "связей с каталогом →", out, file=sys.stderr)
if report_path:
    json.dump(report, open(report_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
