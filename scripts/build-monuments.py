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
import json, os, sys

src, catalog_path, asir_path, out = sys.argv[1:5]
report_path = sys.argv[5] if len(sys.argv) > 5 else None

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lostosetia_families import linker

entries, report = linker(catalog_path, asir_path)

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
