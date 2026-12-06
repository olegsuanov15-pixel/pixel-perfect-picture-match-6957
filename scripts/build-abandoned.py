"""Покинутые сёла «Потерянной Осетии» → src/data/abandoned-villages.json для вкладки «Селения» на карте.

    python3 scripts/build-abandoned.py sources-library/lostosetia-2026/objects.json catalog.json \
        sources-library/as-ir-reestr-2023/rows.jsonl src/data/monuments.json src/data/abandoned-villages.json [report.json]

catalog.json — как для scripts/build-monuments.py. Берутся категории «покинутые села ( развалины )» и
«покинутые села ( села на грани вымирания )» с координатами; фото и описания не копируются.
Фамилии связываются по тем же правилам, что у памятников (scripts/lostosetia_families.py).
Памятники «в этом селе» — из monuments.json: название памятника до первой точки совпадает с названием села
(без пояснений в скобках) и памятник не дальше 5 км от точки села.
"""
import json, math, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lostosetia_families import linker

src, catalog_path, asir_path, monuments_path, out = sys.argv[1:6]
report_path = sys.argv[6] if len(sys.argv) > 6 else None
entries, report = linker(catalog_path, asir_path)

STATE = {"покинутые села ( развалины )": "ruins", "покинутые села ( села на грани вымирания )": "dying"}

def clean(value):
    return (value or "").strip().replace("состоянее", "состояние")

def place_key(value):  # как placeKey в src/lib/villages.ts, без пояснений в скобках и точки в конце
    value = re.sub(r"\([^)]*\)", " ", value).strip().rstrip(".")
    return re.sub(r"\s+", " ", value.lower().replace("ё", "е")).strip()

def km(a_lat, a_lng, b_lat, b_lng):
    dy = (a_lat - b_lat) * 111.2
    dx = (a_lng - b_lng) * 111.2 * math.cos(math.radians((a_lat + b_lat) / 2))
    return math.hypot(dx, dy)

monuments = json.load(open(monuments_path, encoding="utf-8"))

rows = []
for item in json.load(open(src, encoding="utf-8")):
    state = STATE.get(item["category"])
    if not state or item["latitude"] is None or item["longitude"] is None:
        continue
    lat, lng = float(item["latitude"]), float(item["longitude"])
    if not (41.5 < lat < 44.5 and 42.5 < lng < 45.5):
        print("вне Осетии, пропущено:", item["object_id"], item["name"], file=sys.stderr)
        continue
    name = clean(item["name"]).rstrip(".")
    families = []
    for entry in (entry for label in item["families"] if clean(label) for entry in entries(clean(label))):
        if entry not in families:
            families.append(entry)
    key = place_key(name)
    inside = [
        {"id": m["id"], "name": m["name"]}
        for m in monuments
        if key and key != "?" and place_key(m["name"].split(".")[0]) == key and km(lat, lng, m["lat"], m["lng"]) <= 5
    ]
    row = {
        "id": item["object_id"],
        "name": name,
        "state": state,
        "gorge": clean(item["location"]),
        "society": clean(item["society"]),
        "condition": clean(item["condition"]),
        "families": families,
        "monuments": inside,
        "lat": round(lat, 6),
        "lng": round(lng, 6),
    }
    rows.append({k: v for k, v in row.items() if v not in ("", [])})

rows.sort(key=lambda row: row["id"])
with open(out, "w", encoding="utf-8") as file:
    json.dump(rows, file, ensure_ascii=False, separators=(",", ":"))
    file.write("\n")
links = sum(1 for r in rows for f in r.get("families", []) if "f" in f)
print(len(rows), "сёл,", links, "связей с каталогом,", sum(len(r.get("monuments", [])) for r in rows), "памятников в сёлах →", out, file=sys.stderr)
if report_path:
    json.dump(report, open(report_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
