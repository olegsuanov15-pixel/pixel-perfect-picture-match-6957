import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = Path(os.environ["TEMP"]) / "iron-geo" / "disputed.geojson"
OUT = ROOT / "src" / "data" / "ossetia-borders.json"
KEEP = {"Abkhazia": "Абхазия", "South Ossetia": "Южная Осетия"}


def simplify(ring, tolerance):
    if len(ring) < 4:
        return ring

    def point_line(point, start, end):
        if start == end:
            return ((point[0] - start[0]) ** 2 + (point[1] - start[1]) ** 2) ** 0.5
        dx, dy = end[0] - start[0], end[1] - start[1]
        length = (dx * dx + dy * dy) ** 0.5 or 1
        return abs(dy * point[0] - dx * point[1] + end[0] * start[1] - end[1] * start[0]) / length

    def recur(points):
        if len(points) < 3:
            return points
        start, end = points[0], points[-1]
        index, distance = 0, 0.0
        for i in range(1, len(points) - 1):
            current = point_line(points[i], start, end)
            if current > distance:
                index, distance = i, current
        if distance > tolerance:
            return recur(points[: index + 1])[:-1] + recur(points[index:])
        return [start, end]

    simplified = [[round(point[0], 5), round(point[1], 5)] for point in recur(ring)]
    if simplified[0] != simplified[-1]:
        simplified.append(simplified[0])
    return simplified


def simplify_geometry(geometry, tolerance):
    kind = geometry["type"]
    if kind == "Polygon":
        return {"type": "Polygon", "coordinates": [simplify(ring, tolerance) for ring in geometry["coordinates"]]}
    if kind == "MultiPolygon":
        return {
            "type": "MultiPolygon",
            "coordinates": [[simplify(ring, tolerance) for ring in polygon] for polygon in geometry["coordinates"]],
        }
    return None


def main():
    payload = json.loads(SRC.read_text(encoding="utf-8"))
    features = []
    for feature in payload["features"]:
        props = feature["properties"]
        label = props.get("BRK_NAME") or props.get("GEOUNIT") or props.get("NAME")
        if label not in KEEP:
            continue
        geometry = simplify_geometry(feature["geometry"], 0.004)
        if not geometry:
            continue
        features.append({"type": "Feature", "properties": {"name": KEEP[label]}, "geometry": geometry})
    OUT.write_text(
        json.dumps({"type": "FeatureCollection", "features": features}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"features {len(features)} bytes {OUT.stat().st_size}")


if __name__ == "__main__":
    main()
