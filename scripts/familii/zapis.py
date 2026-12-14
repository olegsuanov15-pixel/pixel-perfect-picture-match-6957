"""Запись плана сквозного прогона фамилий (ПАПКА/plan.json) через REST с ключом service_role из окружения.
SB_URL=... SB_KEY=... python3 scripts/familii/zapis.py ПАПКА. Фамилии создаются только через public.resolve_family.
Бэкап до записи: ~/ironkarta-backups/*_before_skvoznoy_2026-12-14.json. Итог: ПАПКА/zapis-itog.json."""
import json, os, sys, urllib.request, urllib.parse, urllib.error
from concurrent.futures import ThreadPoolExecutor
D = sys.argv[1]; U = os.environ["SB_URL"]; K = os.environ["SB_KEY"]
H = {"apikey": K, "Authorization": "Bearer " + K, "Content-Type": "application/json"}
def req(method, path, body=None, prefer="return=representation"):
    r = urllib.request.Request(f"{U}/rest/v1/{path}", method=method, data=json.dumps(body).encode() if body is not None else None, headers={**H, "Prefer": prefer})
    with urllib.request.urlopen(r) as resp:
        t = resp.read(); return json.loads(t) if t else None
plan = json.load(open(f"{D}/plan.json"))
itog = json.load(open(f"{D}/zapis-itog.json")) if os.path.exists(f"{D}/zapis-itog.json") else {"created": {}, "errors": []}
def create(n):
    try:
        fid = req("POST", "rpc/resolve_family", {"_name": n["name"]})
        req("PATCH", f"families?id=eq.{fid}", {"slug": n["slug"]}, "return=minimal")
        return n["slug"], fid
    except Exception as e:
        itog["errors"].append({"name": n["name"], "error": str(e)}); return n["slug"], None
todo = [n for n in plan["new"] if n["slug"] not in itog["created"]]
with ThreadPoolExecutor(8) as ex:
    for s, fid in ex.map(create, todo):
        if fid: itog["created"][s] = fid
print("создано", len(itog["created"]), "ошибок", len(itog["errors"]))
json.dump(itog, open(f"{D}/zapis-itog.json", "w"), ensure_ascii=False, indent=0)
def post_all(table, conflict, rows):
    """Пачками по 50; пачка с ошибкой — по одной строке, ошибки в итог."""
    n = 0
    for i in range(0, len(rows), 50):
        part = rows[i:i + 50]
        try:
            n += len(req("POST", f"{table}?on_conflict={conflict}", part, "return=representation,resolution=ignore-duplicates") or [])
        except Exception:
            for row in part:
                try: n += len(req("POST", f"{table}?on_conflict={conflict}", [row], "return=representation,resolution=ignore-duplicates") or [])
                except urllib.error.HTTPError as e: itog["errors"].append({"table": table, "row": row, "error": e.read().decode()[:300]})
    return n
rows = []
for n in plan["new"]:
    fid = itog["created"].get(n["slug"])
    if fid: rows += [{"alias": a["alias"], "family_id": fid, "source": a["source"]} for a in n["aliases"]]
rows += [{"alias": a["alias"], "family_id": a["family_id"], "source": a["source"]} for a in plan["alias_adds"]]
done = post_all("family_aliases", "alias", rows)
print("написаний добавлено", done, "из", len(rows))
links = []
for l in plan["links"]:
    fid = itog["created"].get(l["slug"])
    if fid: links.append({"family_id": fid, "village_id": l["village_id"], "source": "перепись", "site_name": l["site_name"], "census": l["census"]})
done = post_all("family_villages", "family_id,village_id,source", links)
print("связей с сёлами", done, "из", len(links))
itog["aliases"] = len(rows); itog["links"] = done
json.dump(itog, open(f"{D}/zapis-itog.json", "w"), ensure_ascii=False, indent=0)
