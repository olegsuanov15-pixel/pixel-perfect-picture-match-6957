"""Build compact map geometry from Natural Earth files already downloaded beside this script's input dir.

Reads %TEMP%/iron-geo and writes src/data/countries.json, src/data/disputed.json, src/data/world-cities.json.
Settlements are built separately by scripts/fetch-settlements.py.
"""
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = Path(os.environ["TEMP"]) / "iron-geo"
OUT = ROOT / "src" / "data"

KEEP_DISPUTED = {
    "Abkhazia": "Абхазия",
    "South Ossetia": "Южная Осетия",
    "N. Cyprus": "Северный Кипр",
    "Northern Cyprus": "Северный Кипр",
    "Kosovo": "Косово",
    "Somaliland": "Сомалиленд",
    "Transnistria": "Приднестровье",
    "Taiwan": "Тайвань",
}


def coords_of(geometry):
    kind = geometry["type"]
    rings = []
    if kind == "Polygon":
        rings.append(geometry["coordinates"][0])
    elif kind == "MultiPolygon":
        for polygon in geometry["coordinates"]:
            rings.append(polygon[0])
    return rings


def simplify(ring, tolerance):
    if len(ring) < 4:
        return ring

    def point_line(point, start, end):
        if start == end:
            return ((point[0] - start[0]) ** 2 + (point[1] - start[1]) ** 2) ** 0.5
        dx, dy = end[0] - start[0], end[1] - start[1]
        length = (dx * dx + dy * dy) ** 0.5
        return abs(dy * point[0] - dx * point[1] + end[0] * start[1] - end[1] * start[0]) / length

    def recur(points):
        if len(points) < 3:
            return points
        start, end = points[0], points[-1]
        index, distance = 0, 0
        for i in range(1, len(points) - 1):
            current = point_line(points[i], start, end)
            if current > distance:
                index, distance = i, current
        if distance > tolerance:
            return recur(points[: index + 1])[:-1] + recur(points[index:])
        return [start, end]

    simplified = recur(ring)
    if simplified[0] != simplified[-1]:
        simplified.append(simplified[0])
    return simplified


def project(ring):
    parts = []
    for index, (lon, lat) in enumerate(ring):
        x = ((lon + 180) / 360) * 1000
        y = ((85 - max(-60, min(85, lat))) / 145) * 500
        parts.append(f"{'M' if index == 0 else 'L'}{x:.2f},{y:.2f}")
    return "".join(parts) + "Z"


def feature_path(geometry, tolerance):
    paths = []
    for ring in coords_of(geometry):
        simple = simplify([(point[0], point[1]) for point in ring], tolerance)
        if len(simple) >= 4:
            paths.append(project(simple))
    return paths


def load(name):
    return json.load(open(SRC / name, encoding="utf-8"))


def main():
    countries = []
    for feature in load("countries.geojson")["features"]:
        props = feature["properties"]
        name = props.get("NAME_RU") or props.get("NAME_EN") or props.get("NAME") or props.get("ADMIN")
        if not name or name == "Antarctica":
            continue
        paths = feature_path(feature["geometry"], 0.12)
        if paths:
            countries.append({"name": name, "path": "".join(paths)})
    countries.sort(key=lambda item: item["name"])

    disputed = []
    for feature in load("disputed.geojson")["features"]:
        props = feature["properties"]
        label = props.get("BRK_NAME") or props.get("GEOUNIT") or props.get("NAME")
        if label not in KEEP_DISPUTED:
            continue
        paths = feature_path(feature["geometry"], 0.015)
        if not paths:
            continue
        disputed.append({
            "name": KEEP_DISPUTED[label],
            "english": label,
            "path": "".join(paths),
        })

    cities = []
    for feature in load("cities.geojson")["features"]:
        props = feature["properties"]
        name = props.get("name") or props.get("NAME")
        geometry = feature["geometry"]
        if geometry["type"] != "Point" or not name:
            continue
        lon, lat = geometry["coordinates"][:2]
        rank = props.get("pop_max") or props.get("POP_MAX") or 0
        if rank and rank < 200000 and not (39 < lon < 50 and 41 < lat < 45):
            continue
        cities.append({"name": name, "latitude": round(lat, 4), "longitude": round(lon, 4)})

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "countries.json").write_text(json.dumps(countries, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (OUT / "disputed.json").write_text(json.dumps(disputed, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (OUT / "world-cities.json").write_text(json.dumps(cities, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"countries {len(countries)} disputed {len(disputed)} cities {len(cities)}")
    print("disputed names:", ", ".join(item["name"] for item in disputed))


if __name__ == "__main__":
    main()
