"""Памятники культуры «Потерянной Осетии» → src/data/monuments.json для слоя «Памятники» на карте.

    python3 scripts/build-monuments.py sources-library/lostosetia-2026/objects.json src/data/monuments.json

Берутся только объекты категории «памятники культуры» с координатами. Фото и тексты описаний не копируются:
название, тип (назначение), ущелье, общество, статус, состояние, фамилии и номер объекта для ссылки на lostosetia.ru.
"""
import json, sys

src, out = sys.argv[1], sys.argv[2]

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
    value = (value or "").strip()
    return value.replace("состоянее", "состояние")

rows = []
for item in json.load(open(src, encoding="utf-8")):
    if not item["category"].startswith("памятники культуры"):
        continue
    if item["latitude"] is None or item["longitude"] is None:
        continue
    lat, lng = float(item["latitude"]), float(item["longitude"])
    if not (41.5 < lat < 44.5 and 42.5 < lng < 45.5):
        print("вне Осетии, пропущен:", item["object_id"], item["name"], lat, lng, file=sys.stderr)
        continue
    purpose = clean(item["purpose"])
    row = {
        "id": item["object_id"],
        "name": clean(item["name"]).rstrip("."),
        "kind": KIND.get(purpose, "other"),
        "purpose": purpose,
        "gorge": clean(item["location"]),
        "society": clean(item["society"]),
        "status": clean(item["other_fields"].get("Статус")),
        "condition": clean(item["condition"]),
        "families": [clean(name) for name in item["families"] if clean(name)],
        "lat": round(lat, 6),
        "lng": round(lng, 6),
    }
    rows.append({key: value for key, value in row.items() if value not in ("", [])})

rows.sort(key=lambda row: row["id"])
with open(out, "w", encoding="utf-8") as file:
    json.dump(rows, file, ensure_ascii=False, separators=(",", ":"))
    file.write("\n")
print(len(rows), "памятников →", out, file=sys.stderr)
