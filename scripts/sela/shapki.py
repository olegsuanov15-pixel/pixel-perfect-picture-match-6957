"""Выгрузка сёл с заставками из villages и village_aliases в src/data/sela-shapki.json.

Заставка привязана к селу по id из таблицы villages (src/data/village-heroes.ts), а не по названию или адресу
страницы. Этот файл даёт сайту для каждого такого id название, все написания из village_aliases и координаты,
чтобы страница села находила свою заставку при любом написании и после склеек и переименований.

Запускать после каждой склейки, разделения или переименования сёл (вместе с scripts/sela/napisaniya.py):
    SB_URL=… SB_KEY=… python3 scripts/sela/shapki.py
Если села с заставкой больше нет в villages (склеено в другое), скрипт останавливается: id в village-heroes.ts
нужно заменить на id села, в которое его склеили.
"""
import json, os, re, sys, urllib.request

U = os.environ["SB_URL"].rstrip("/"); K = os.environ["SB_KEY"]


def get(path):
    r = urllib.request.Request(f"{U}/rest/v1/{path}", headers={"apikey": K, "Authorization": "Bearer " + K})
    return json.load(urllib.request.urlopen(r))


src = open("src/data/village-heroes.ts", encoding="utf-8").read()
ids = re.findall(r'"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"\s*:', src)
if not ids:
    sys.exit("в village-heroes.ts нет id сёл")
rows = {v["id"]: v for v in get("villages?select=id,name,qualifier,lat,lon&id=in.(" + ",".join(ids) + ")")}
missing = [i for i in ids if i not in rows]
if missing:
    sys.exit("нет в villages (склеено или удалено?): " + ", ".join(missing))
aliases = get("village_aliases?select=village_id,alias&village_id=in.(" + ",".join(ids) + ")")
out = {}
for i in ids:
    v = rows[i]
    # Только написания-названия, без описаний вида «Урсдон. Крепость «Уаллагкау». Башня 3».
    names = [v["name"]] + sorted({a["alias"].strip() for a in aliases if a["village_id"] == i
                                  and re.fullmatch(r"[А-ЯЁ][А-ЯЁа-яё-]*(?: [А-ЯЁа-яё-]+){0,2}", a["alias"].strip())})
    out[i] = {"name": v["name"], "qualifier": v["qualifier"], "names": names, "lat": v["lat"], "lon": v["lon"]}
json.dump({"_": "Создано scripts/sela/shapki.py из villages и village_aliases, вручную не править.", "villages": out},
          open("src/data/sela-shapki.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(out), "сёл с заставками:", ", ".join(o["name"] for o in out.values()))
