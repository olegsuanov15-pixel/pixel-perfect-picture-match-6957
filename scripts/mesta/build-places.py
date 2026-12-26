"""
Справочник мест Осетии и подсказки городов мира (задание 26.12.2026, docs/otchet-2026-12-26-mesta.md).

Запуск: python3 scripts/mesta/build-places.py <папка-с-выгрузками>
В папке (скачиваются заранее, см. README в отчёте):
  cities15000.txt, GE.txt, RU.txt, alt-ru-os-ka.txt   GeoNames (CC BY 4.0)
  osm-rso.json, osm-south.json                        OSM через Overpass (ODbL)
  rso-poly.json                                       граница РСО-Алания (Nominatim, relation 110032)
Пишет:
  scripts/mesta/ossetia-places.json  справочник мест Осетии (тесты и проверка; на сайте он в таблице ossetia_places)
  src/data/place-catalog.json     подсказки стран и городов (дополняется, существующие записи не трогаются)
  scripts/mesta/ossetia-places.sql  заполнение таблицы ossetia_places
"""
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(sys.argv[1])
HERE = Path(__file__).resolve().parent

CYR = re.compile(r"[А-Яа-яЁё]")
PLACE_RANK = {"city": 0, "town": 1, "village": 2, "hamlet": 3}


def fold(value: str) -> str:
    v = value.strip().lower().replace("ё", "е").replace("æ", "а").replace("ӕ", "а").replace("ъ", "")
    v = re.sub(r"[-‐–—]", " ", v)
    return re.sub(r"\s+", " ", v).strip()


def dist_km(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


def inside(point, polygon):
    """point = (lat, lon); polygon = список колец GeoJSON [lon, lat]. Внешнее кольцо минус дыры."""
    def in_ring(ring):
        x, y = point[1], point[0]
        hit = False
        for i in range(len(ring)):
            x1, y1 = ring[i - 1]
            x2, y2 = ring[i]
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                hit = not hit
        return hit
    return in_ring(polygon[0]) and not any(in_ring(hole) for hole in polygon[1:])


def polygons(geometry):
    if geometry["type"] == "Polygon":
        return [geometry["coordinates"]]
    return geometry["coordinates"]


borders = json.loads((ROOT / "src/data/ossetia-borders.json").read_text())
SOUTH = [p for f in borders["features"] if f["properties"]["name"] == "Южная Осетия" for p in polygons(f["geometry"])]
NORTH = polygons(json.loads((SRC / "rso-poly.json").read_text())[0]["geojson"])


def region(lat, lon):
    if any(inside((lat, lon), p) for p in SOUTH):
        return "Южная Осетия"
    if any(inside((lat, lon), p) for p in NORTH):
        return "Северная Осетия"
    return None


# --- кандидаты: (основное имя, другие имена, широта, долгота, вид, источник) ---
candidates = []

# 1. Наши живые сёла (таблица villages): их название главное, как на сайте.
for item in (HERE / "villages-zhivye.txt").read_text().strip().split(";"):
    name, lat, lon = item.split("|")
    candidates.append({"name": name, "names": [name], "lat": float(lat), "lon": float(lon), "kind": "village", "source": "Иронкарта (villages)", "prio": 0})

# 2. OSM.
for file in ("osm-rso.json", "osm-south.json"):
    for el in json.loads((SRC / file).read_text())["elements"]:
        t = el["tags"]
        names = []
        for key in ("name:ru", "name", "name:os", "name:ka", "old_name:ru", "old_name", "alt_name:ru", "alt_name", "official_name:ru", "name:en"):
            for part in (t.get(key) or "").split(";"):
                if part.strip():
                    names.append(part.strip())
        main = next((n for n in names if CYR.search(n)), None)
        if not main:
            continue
        candidates.append({"name": main, "names": names, "lat": el["lat"], "lon": el["lon"], "kind": t.get("place", "village"), "source": "OpenStreetMap", "prio": 1})

# 3. GeoNames: населённые пункты (класс P) Грузии и России в рамке Осетии.
alt = {}
for line in (SRC / "alt-ru-os-ka.txt").open(encoding="utf-8"):
    c = line.rstrip("\n").split("\t")
    alt.setdefault(c[1], []).append((c[2], c[3], c[4] == "1", c[7] == "1" if len(c) > 7 else False, c[6] == "1" if len(c) > 6 else False))

FCODE_KIND = {"PPLC": "city", "PPLA": "city", "PPLA2": "town", "PPLA3": "town"}
for file in ("GE.txt", "RU.txt"):
    for line in (SRC / file).open(encoding="utf-8"):
        c = line.rstrip("\n").split("\t")
        if c[6] != "P":
            continue
        lat, lon = float(c[4]), float(c[5])
        if not (42.0 <= lat <= 44.0 and 43.3 <= lon <= 45.2):
            continue
        ru = [a for a in alt.get(c[0], []) if a[0] == "ru" and not a[3]]
        other = [a[1] for a in alt.get(c[0], []) if a[0] in ("os", "ka")]
        main = (next((a[1] for a in ru if a[2]), None) or (ru[0][1] if ru else None)
                or next((n for n in c[3].split(",") if CYR.search(n)), None))
        if not main:
            continue
        names = [main] + [a[1] for a in ru] + other + [c[1]]
        candidates.append({"name": main, "names": names, "lat": lat, "lon": lon, "kind": FCODE_KIND.get(c[7], "village"), "source": "GeoNames", "prio": 2})

# --- только Осетия ---
for cand in candidates:
    cand["region"] = region(cand["lat"], cand["lon"])
candidates = [c for c in candidates if c["region"]]

# --- склейка: общее написание и не дальше 1 км (города и посёлки: 5 км, у них центры в источниках расходятся) ---
manual = {k: v for k, v in json.loads((HERE / "aliases-manual.json").read_text()).items() if k != "_"}
places = []
for cand in sorted(candidates, key=lambda c: (c["prio"], PLACE_RANK.get(c["kind"], 3))):
    keys = {fold(n) for n in cand["names"]}
    match = None
    for place in places:
        # Города и посёлки: 5 км, у них центры в источниках расходятся. Точки GeoNames часто сдвинуты на несколько
        # километров от точки OSM того же села: тоже 5 км. Остальные сёла: 1 км, тёзки дальше остаются разными местами.
        town = min(PLACE_RANK.get(place["kind"], 3), PLACE_RANK.get(cand["kind"], 3)) <= 1
        radius = 5 if town or cand["source"] == "GeoNames" else 1
        if place["region"] == cand["region"] and keys & place["keys"] and dist_km((place["lat"], place["lon"]), (cand["lat"], cand["lon"])) <= radius:
            match = place
            break
    if match:
        match["keys"] |= keys
        match["names"] += [n for n in cand["names"] if n not in match["names"]]
        if cand["source"] not in match["sources"]:
            match["sources"].append(cand["source"])
        if PLACE_RANK.get(cand["kind"], 3) < PLACE_RANK.get(match["kind"], 3):
            match["kind"] = cand["kind"]
    else:
        places.append({"name": cand["name"], "names": list(dict.fromkeys(cand["names"])), "keys": keys, "lat": cand["lat"], "lon": cand["lon"],
                       "kind": cand["kind"], "region": cand["region"], "sources": [cand["source"]]})

missing = []
for main, extra in manual.items():
    hits = [p for p in places if fold(main) in p["keys"] and PLACE_RANK.get(p["kind"], 3) <= 2]
    if not hits:
        missing.append(main)
        continue
    best = min(hits, key=lambda p: PLACE_RANK.get(p["kind"], 3))
    best["names"] += [n for n in extra if n not in best["names"]]
    best["keys"] |= {fold(n) for n in extra}
    best["name"] = main
if missing:
    sys.exit(f"Нет в справочнике: {missing}")
# Обязательное написание принадлежит своему месту: «Орджоникидзе» у GeoNames ещё и отдельная точка в 5 км от
# Владикавказа. Такие соседние записи с этим названием убираем, чтобы тёзка не перебил город.
for main, extra in manual.items():
    owner = next(p for p in places if p["name"] == main)
    taken = {fold(n) for n in extra} | {fold(main)}
    for p in list(places):
        if p is owner or dist_km((p["lat"], p["lon"]), (owner["lat"], owner["lon"])) > 15:
            continue
        if fold(p["name"]) in taken:
            places.remove(p)
        else:
            p["names"] = [n for n in p["names"] if fold(n) not in taken]
            p["keys"] -= taken

out = []
for p in sorted(places, key=lambda p: (p["region"], p["name"])):
    aliases = sorted({n for n in p["names"] if fold(n) != fold(p["name"])}, key=str.lower)
    out.append({"name": p["name"], "aliases": aliases, "lat": round(p["lat"], 5), "lon": round(p["lon"], 5),
                "kind": p["kind"], "region": p["region"], "sources": p["sources"]})
(HERE / "ossetia-places.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")


def sql_text(v):
    return "'" + v.replace("'", "''") + "'"


rows = [f"({sql_text(p['name'])},array[{','.join(sql_text(a) for a in p['aliases'])}]::text[],{p['lat']},{p['lon']},{sql_text(p['kind'])},{sql_text(p['region'])},array[{','.join(sql_text(s) for s in p['sources'])}]::text[])" for p in out]
(HERE / "ossetia-places.sql").write_text(
    "-- Заполнение справочника мест Осетии (scripts/mesta/build-places.py). Повторный запуск заменяет всё содержимое.\n"
    "begin;\ndelete from public.ossetia_places;\n"
    "insert into public.ossetia_places (name, aliases, latitude, longitude, kind, region, sources) values\n"
    + ",\n".join(rows) + ";\ncommit;\n")

# --- подсказки: страны и города мира (GeoNames cities15000 с русскими названиями) ---
catalog = json.loads((ROOT / "src/data/place-catalog.json").read_text())
EXTRA_COUNTRY_ALIASES = json.loads((HERE / "countries-extra.json").read_text())
# Заплатки под отдельные отметки: опечатку «Росссия» теперь узнаёт нечёткое сравнение, а «Россия москва» это страна и город.
for c in catalog["countries"]:
    c["aliases"] = [a for a in c["aliases"] if a not in ("Росссия", "Россия москва")]
for name, info in EXTRA_COUNTRY_ALIASES.items():
    if name == "_":
        continue
    row = next((c for c in catalog["countries"] if c["name"] == name), None)
    if not row:
        row = {"name": name, "aliases": []}
        catalog["countries"].append(row)
    row["aliases"] += [a for a in info if a not in row["aliases"]]
catalog["countries"].sort(key=lambda c: c["name"])
by_code = {}
for c in catalog["countries"]:
    for a in c["aliases"]:
        if re.fullmatch(r"[A-Z]{2}", a):
            by_code[a] = c["name"]

added = 0
cities = catalog["cities"]
for line in (SRC / "cities15000.txt").open(encoding="utf-8"):
    c = line.rstrip("\n").split("\t")
    country = by_code.get(c[8])
    if not country:
        continue
    ru = [a for a in alt.get(c[0], []) if a[0] == "ru" and not a[3] and not a[4]]
    name = next((a[1] for a in ru if a[2]), None) or (ru[0][1] if ru else None)
    if not name:
        continue
    if country == "Россия" and region(float(c[4]), float(c[5])) == "Южная Осетия":
        continue
    lst = cities.setdefault(country, [])
    row = next((city for city in lst if fold(name) in {fold(n) for n in [city["name"], *city.get("aliases", [])]}), None)
    if row is not None:
        # Город уже в подсказках: добавляем латинское написание («Verviers» → «Вервье»).
        if fold(c[1]) != fold(name) and c[1] not in row.get("aliases", []):
            row["aliases"] = [*row.get("aliases", []), c[1]]
        continue
    entry = {"name": name}
    if fold(c[1]) != fold(name):
        entry["aliases"] = [c[1]]
    lst.append(entry)
    added += 1

# Места Осетии: Южная Осетия своим списком, Северная в «Россию».
for p in out:
    country = "Южная Осетия" if p["region"] == "Южная Осетия" else "Россия"
    lst = cities.setdefault(country, [])
    row = next((city for city in lst if fold(city["name"]) == fold(p["name"])), None)
    cyr = [a for a in p["aliases"] if CYR.search(a)]
    if row is None:
        lst.append({"name": p["name"], **({"aliases": cyr} if cyr else {})})
        added += 1
    else:
        merged = list(dict.fromkeys([*row.get("aliases", []), *cyr]))
        if merged:
            row["aliases"] = merged

for country in cities:
    cities[country].sort(key=lambda city: city["name"].lower())
(ROOT / "src/data/place-catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")) + "\n")
print(f"мест Осетии: {len(out)} (Южная: {sum(p['region'] == 'Южная Осетия' for p in out)}, Северная: {sum(p['region'] == 'Северная Осетия' for p in out)}); городов в подсказки добавлено: {added}")
