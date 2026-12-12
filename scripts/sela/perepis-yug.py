"""Проверка (решение владельца 12.12.2026): переписи 1863 и 1886 годов составлены по Терской области (Владикавказский
округ), Южная Осетия в них не входила. Скрипт находит связи family_villages с источником «перепись» на сёлах Южной Осетии
(уточнение «южная осетия» или точка внутри полигона Южной Осетии из src/data/ossetia-borders.json). Каждую такую связь
переносят на одноимённое северное село по странице переписи (участок, приход, соседние аулы); если северного села в базе нет
или по странице не понять, связь не трогают и выносят в список «не решено».
Запускать после каждой загрузки переписей: SB_URL=… SB_KEY=… python3 scripts/sela/perepis-yug.py"""
import json, os, urllib.parse, urllib.request
U = os.environ["SB_URL"].rstrip("/"); K = os.environ["SB_KEY"]
def get(path):
    out, o = [], 0
    while True:
        r = urllib.request.Request(f"{U}/rest/v1/{path}&limit=1000&offset={o}", headers={"apikey": K, "Authorization": "Bearer " + K})
        b = json.load(urllib.request.urlopen(r)); out += b; o += 1000
        if len(b) < 1000: return out
poly = [f for f in json.load(open("src/data/ossetia-borders.json"))["features"] if f["properties"]["name"] == "Южная Осетия"][0]["geometry"]["coordinates"][0]
def inside(lon, lat):
    c = False
    for i in range(len(poly)):
        (x1, y1), (x2, y2) = poly[i], poly[i - 1]
        if (y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1: c = not c
    return c
villages = {v["id"]: v for v in get("villages?select=id,name,qualifier,lat,lon&order=id")}
fams = {f["id"]: f["name"] for f in get("families?select=id,name&order=id")}
south = {i for i, v in villages.items() if (v["qualifier"] or "").lower().startswith("юж") or (v["lat"] is not None and inside(v["lon"], v["lat"]))}
links = get("family_villages?select=id,family_id,village_id,census&source=eq." + urllib.parse.quote("перепись") + "&order=id")
bad = [x for x in links if x["village_id"] in south]
for x in bad:
    v = villages[x["village_id"]]
    north = [w for w in villages.values() if w["name"] == v["name"] and w["id"] not in south]
    pages = "; ".join(f'{c["год"]}: т. {c["том"] or "—"}, с. {", ".join(c["страницы"])} («{c["село в переписи"]}»)' for c in x["census"] or [])
    print(f'{fams.get(x["family_id"])} · {v["name"]}{" (" + v["qualifier"] + ")" if v["qualifier"] else ""} · {pages} · северные одноимённые: {", ".join(w["name"] + (" (" + w["qualifier"] + ")" if w["qualifier"] else "") for w in north) or "нет"}')
print("связей переписи на сёлах Южной Осетии:", len(bad))
