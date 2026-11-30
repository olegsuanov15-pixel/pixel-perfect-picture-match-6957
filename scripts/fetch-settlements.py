import io
import json
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src" / "data" / "settlements.json"

# North Ossetia–Alania, South Ossetia and Abkhazia, with a little margin.
BOX = (39.7, 41.7, 45.2, 44.05)


LATIN = str.maketrans({
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e", "ж": "zh",
    "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o",
    "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "kh", "ц": "ts",
    "ч": "ch", "ш": "sh", "щ": "shch", "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya",
})


def russian_name(name, alternates):
    candidates = []
    for item in [name, *alternates.split(",")]:
        item = item.strip()
        letters = [char for char in item.lower() if char.isalpha()]
        if letters and all(("а" <= char <= "я") or char == "ё" for char in letters):
            candidates.append(item)
    if not candidates:
        return name
    target = "".join(char for char in name.lower() if char.isalpha())

    def score(item):
        folded = item.lower().translate(LATIN)
        return 0 if folded == target or target.startswith(folded[:5]) or folded.startswith(target[:5]) else 1

    candidates.sort(key=score)
    return candidates[0]


def rows_from(url):
    request = urllib.request.Request(url, headers={"User-Agent": "IronkartaMap/1.0"})
    with urllib.request.urlopen(request, timeout=300) as response:
        payload = response.read()
    archive = zipfile.ZipFile(io.BytesIO(payload))
    names = [item for item in archive.namelist() if item.endswith(".txt")]
    name = max(names, key=lambda item: archive.getinfo(item).file_size)
    print(" ", name, archive.getinfo(name).file_size)
    text = archive.read(name).decode("utf-8")
    for line in text.splitlines():
        yield line.split("\t")


def main():
    places = []
    seen = set()
    west, south, east, north = BOX
    for url in (
        "https://download.geonames.org/export/dump/GE.zip",
        "https://download.geonames.org/export/dump/RU.zip",
    ):
        print("reading", url)
        for row in rows_from(url):
            if len(row) < 11 or row[6] != "P":
                continue
            try:
                lat = float(row[4])
                lon = float(row[5])
            except ValueError:
                continue
            if not (west <= lon <= east and south <= lat <= north):
                continue
            label = russian_name(row[1], row[3] if len(row) > 3 else "").strip()
            if len(label) < 2 or "((" in label or "))" in label or label.startswith("("):
                continue
            if "микрорайон" in label.casefold():
                continue
            key = (label.casefold(), round(lat, 3), round(lon, 3))
            if key in seen:
                continue
            seen.add(key)
            places.append({
                "name": label,
                "latitude": round(lat, 5),
                "longitude": round(lon, 5),
                "kind": "city" if row[7] in {"PPLC", "PPLA", "PPLA2"} else "village",
            })
    places.sort(key=lambda item: item["name"])
    OUT.write_text(json.dumps(places, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"settlements {len(places)} bytes {OUT.stat().st_size}")


if __name__ == "__main__":
    main()
