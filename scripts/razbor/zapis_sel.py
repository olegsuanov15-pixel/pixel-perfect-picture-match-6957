#!/usr/bin/env python3
"""Заполнение villages, village_aliases, family_villages (миграция 20261208130000_villages.sql).

Без ключа: только план (data/razbor/sela-plan.json и сводка). Запись:
  SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY="$(pbpaste)" python3 scripts/razbor/zapis_sel.py <папка выгрузки каталога> --write
Ключ берётся только из окружения и никуда не пишется.

Источники сёл: src/data/village-places.ts (OSM), src/data/abandoned-villages.json («Потерянная Осетия»),
надёжные сёла переписей (1863: заголовок аула; 1886: село названо в итоговой записи).
Правила (pravila, п. 6): одно селение = одна запись (то же название и до 1 км); «Верхний X» и «Нижний X»
разные; одно название дальше 5 км — разные сёла, с уточнением (ущелье, общество); координаты только в
рамке Осетии (42.0–43.6, 43.3–45.2), иначе без координат. Село переписи с тем же названием ставится
в имеющуюся запись только если она одна; иначе новая запись с уточнением по обществу тома.
Связка «фамилия — село»: сёла с сайта (home_villages) по точному названию; перепись даёт отметку
census в той же связке («подтверждено переписью») или отдельную связку с источником «перепись».
"""
import json, math, os, re, sys, urllib.request
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from perepisi_sverka import family_key, vkey  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
FRAME = (42.0, 43.6, 43.3, 45.2)
SOC = {"1": "Тагаурское общество", "2": "Владикавказский округ, 1-й участок", "3": "Владикавказский округ, 1-й участок",
       "4": "Куртатинское общество", "5": "Владикавказский округ, 2-й участок", "6": "Алагирское общество",
       "8": "Алагирское общество", "9": "Дигорское общество", "1863": "Осетинский округ, 1863"}


def km(a, b):
    if None in (a["lat"], b["lat"]): return None
    dy = (a["lat"] - b["lat"]) * 111.2; dx = (a["lon"] - b["lon"]) * 111.2 * math.cos(math.radians(a["lat"]))
    return math.hypot(dx, dy)


def inside(lat, lon):
    return FRAME[0] <= lat <= FRAME[1] and FRAME[2] <= lon <= FRAME[3]


def load_places():
    src = (ROOT / "src/data/village-places.ts").read_text(encoding="utf-8")
    out = []
    for m in re.finditer(r'\{\s*name:\s*"([^"]+)",\s*latitude:\s*([\d.]+),\s*longitude:\s*([\d.]+)([^}]*)\}', src):
        regions = re.findall(r'"([^"]+)"', re.search(r"regions:\s*\[([^\]]*)\]", m.group(4)).group(1)) if "regions" in m.group(4) else []
        if "ambiguous" in m.group(4): continue      # точки «посередине, по источнику не ясно» — не селения
        out.append({"name": m.group(1), "lat": float(m.group(2)), "lon": float(m.group(3)), "region": regions[0] if regions else None,
                    "kind": "живое", "coord_source": "OSM", "source": "village-places (OSM)"})
    for a in json.load(open(ROOT / "src/data/abandoned-villages.json", encoding="utf-8")):
        out.append({"name": a["name"], "lat": a["lat"], "lon": a["lng"], "region": a.get("gorge") or a.get("society"),
                    "kind": "покинутое" if a.get("state") in ("abandoned", "ruined") else "живое" if a.get("state") == "alive" else "неизвестно",
                    "coord_source": f"Потерянная Осетия, объект {a['id']}", "source": "Потерянная Осетия"})
    return out


def pt(v):
    return f"точка {v['lat']:.3f}, {v['lon']:.3f}" if v["lat"] is not None else v["coord_source"] or v["source"]


def build(catdir, write=False):
    villages = []                       # {name, qualifier, kind, lat, lon, coord_source, source, aliases:set}
    by_key = defaultdict(list)
    notes = []

    def add(rec, qualifier=None):
        v = {**rec, "qualifier": qualifier, "aliases": set()}
        if v["lat"] is not None and not inside(v["lat"], v["lon"]) and "Моздок" not in v["name"]:
            notes.append(f"{v['name']}: координаты вне рамки Осетии, без координат"); v["lat"] = v["lon"] = None; v["coord_source"] = None
        villages.append(v); by_key[vkey(v["name"])].append(v); return v

    for p in load_places():
        # одно название ближе 5 км или без координат с тем же написанием — то же селение (pravila, п. 6)
        same = [v for v in by_key[vkey(p["name"])] if ((d := km(v, p)) is not None and d <= 5) or (d is None and v["name"] == p["name"])]
        if same:
            v = same[0]
            if p["name"] != v["name"]: v["aliases"].add((p["name"], p["source"]))
            if v["kind"] == "неизвестно": v["kind"] = p["kind"]
            continue
        far = by_key[vkey(p["name"])]
        if far:
            for v in far:                           # тёзки дальше 1 км: всем уточнение (ущелье/общество)
                if not v["qualifier"]: v["qualifier"] = v.get("region") or pt(v)
            add(p, p.get("region") or pt(p))
        else:
            add(p)

    perepisi = json.load(open(ROOT / "data/razbor/perepisi.json"))["rows"]
    cen_v = {}                                       # (село переписи, том) → запись villages
    for r in perepisi:
        if r["how"] not in ("заголовок аула", "назван в итоге") or (r["village"], r["tom"]) in cen_v: continue
        cands = by_key.get(vkey(r["village"]), [])
        soc = SOC[r["tom"]]
        hit = cands[0] if len(cands) == 1 else next((v for v in cands if v["qualifier"] and soc.split()[0][:5].lower() in v["qualifier"].lower()), None)
        if hit is None and cands:
            # одноимённых несколько, по обществу тома не выбирается: не ставить (pravila, п. 6), владельцу списком
            notes.append(f"{r['village']} (т. {r['tom']}): одноимённых сёл {len(cands)}, по обществу не выбирается, связи по переписи не поставлены")
            cen_v[(r["village"], r["tom"])] = None
            continue
        if hit is None:
            hit = add({"name": r["village"], "lat": None, "lon": None, "kind": "неизвестно", "coord_source": None,
                       "source": f"перепись {'1863' if r['tom'] == '1863' else '1886, т. ' + r['tom']}", "region": soc},
                      None)
        elif r["village"] != hit["name"]:
            hit["aliases"].add((r["village"], f"перепись {'1863' if r['tom'] == '1863' else '1886, т. ' + r['tom']}"))
        cen_v[(r["village"], r["tom"])] = hit

    # каталог
    cat = Path(catdir)
    fams = {f["id"]: f for f in json.load(open(cat / "cat-families.json"))}
    keys = defaultdict(set)
    for f in fams.values(): keys[family_key(f["name"])].add(f["id"])
    for a in json.load(open(cat / "cat-family_aliases.json")): keys[family_key(a["alias"])].add(a["family_id"])
    links = {}                                       # (family_id, id(village), source) → link
    unmatched_site = []
    for d in json.load(open(cat / "cat-family_details.json")):
        src = {s["village"]: s for s in d.get("home_village_sources") or [] if s.get("village") and s.get("kind", "селение") == "селение"}
        for raw in d.get("home_villages") or []:
            s = src.get(raw) or {}
            base = re.sub(r"\([^)]*\)", "", raw)
            for x in [y.strip() for y in re.split(r",|;", base) if y.strip() and not y.strip().lower().startswith(("позже", "ранее"))]:
                cands = by_key.get(vkey(x), [])
                if len(cands) != 1:
                    unmatched_site.append(f"{fams.get(d['family_id'], {}).get('name')}: «{x}» ({'нет в таблице' if not cands else f'одноимённых {len(cands)}'})"); continue
                source = s.get("source") or "сайт, источник не указан"
                links[(d["family_id"], id(cands[0]), source)] = {"family_id": d["family_id"], "v": cands[0], "source": source,
                                                                 "page": s.get("page"), "site_name": raw, "census": []}
    for r in perepisi:
        ids = keys.get(family_key(r["surname"]))
        v = cen_v.get((r["village"], r["tom"]))
        if not ids or len(ids) != 1 or v is None: continue
        fid = next(iter(ids))
        mark = {"год": 1863 if r["tom"] == "1863" else 1886, "том": None if r["tom"] == "1863" else r["tom"],
                "страницы": r["pages"], "дворы": r["dvory"], "село в переписи": r["village"]}
        site = [l for (f, vid, _), l in links.items() if f == fid and vid == id(v) and not l["source"].startswith("перепись")]
        if site:
            for l in site: l["census"].append(mark)
        else:
            key = (fid, id(v), "перепись")
            links.setdefault(key, {"family_id": fid, "v": v, "source": "перепись", "page": None, "site_name": None, "census": []})["census"].append(mark)

    plan = {"villages": len(villages), "с координатами": sum(1 for v in villages if v["lat"] is not None),
            "с уточнением": sum(1 for v in villages if v["qualifier"]), "названий (alias)": sum(len(v["aliases"]) for v in villages),
            "связок фамилия — село": len(links), "из них с сайта": sum(1 for l in links.values() if l["source"] != "перепись"),
            "с сайта, подтверждено переписью": sum(1 for l in links.values() if l["source"] != "перепись" and l["census"]),
            "только по переписи": sum(1 for l in links.values() if l["source"] == "перепись"),
            "сёл с сайта не сопоставлено": len(unmatched_site), "заметки": len(notes)}
    out = {"plan": plan, "notes": notes, "unmatched_site": unmatched_site,
           "villages": [{k: (sorted(v[k]) if k == "aliases" else v[k]) for k in ("name", "qualifier", "kind", "lat", "lon", "coord_source", "source", "aliases")} for v in villages]}
    (ROOT / "data/razbor/sela-plan.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(plan, ensure_ascii=False, indent=1))
    if write: post(villages, links)


def post(villages, links):
    url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    H = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json", "Prefer": "return=representation"}

    def api(path, body=None):
        req = urllib.request.Request(f"{url}/rest/v1/{path}", data=None if body is None else json.dumps(body, ensure_ascii=False).encode(),
                                     headers=H, method="GET" if body is None else "POST")
        return json.load(urllib.request.urlopen(req))

    # Повторный запуск: сёла, уже записанные раньше, берутся из базы, не пишутся второй раз.
    have = {(r["name"].lower(), (r["qualifier"] or "").lower()): r["id"] for r in api("villages?select=id,name,qualifier&limit=10000")}
    for v in villages: v["id"] = have.get((v["name"].lower(), (v["qualifier"] or "").lower()))
    new = [v for v in villages if not v["id"]]
    for i in range(0, len(new), 200):
        chunk = new[i:i + 200]
        rows = api("villages", [{k: v[k] for k in ("name", "qualifier", "kind", "lat", "lon", "coord_source", "source")} for v in chunk])
        for v, r in zip(chunk, rows): v["id"] = r["id"]
    # Одно название у села один раз (без учёта регистра); источники перечисляются через «; ».
    merged = {}
    for v in villages:
        for a, s in sorted(v["aliases"]):
            k = (v["id"], a.lower())
            if k in merged:
                if s not in merged[k]["source"].split("; "): merged[k]["source"] += "; " + s
            else:
                merged[k] = {"village_id": v["id"], "alias": a, "source": s}
    al = list(merged.values())
    for i in range(0, len(al), 500): api("village_aliases", al[i:i + 500])
    fl = [{"family_id": l["family_id"], "village_id": l["v"]["id"], "source": l["source"], "page": l["page"],
           "site_name": l["site_name"], "census": l["census"]} for l in links.values()]
    for i in range(0, len(fl), 500): api("family_villages", fl[i:i + 500])
    print(f"записано: сёл {len(villages)}, названий {len(al)}, связок {len(fl)}")


if __name__ == "__main__":
    build(sys.argv[1], "--write" in sys.argv)
