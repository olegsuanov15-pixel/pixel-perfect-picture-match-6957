"""Запись ролей сёл (klassy.json) в family_details.home_village_sources. Идемпотентно: прежние записи с role
заменяются, остальные (подписи сёл и памятников) не трогаются. Ключ service берётся из переменной окружения SB_KEY.
python3 scripts/sela/zapis.py ПАПКА [--dry]"""
import json, os, sys, urllib.request
D = sys.argv[1]; dry = "--dry" in sys.argv
U = os.environ["SB_URL"].rstrip("/"); K = os.environ["SB_KEY"]
klassy = json.load(open(f"{D}/klassy.json"))
details = {d["family_id"]: d for d in json.load(open(f"{D}/details.json"))}
ROLE = {"rodovoe": "родовое", "pereselenie": "переселение", "zhil": "жил"}
n = 0; changed = 0; plan = {}
for name, v in klassy.items():
    fid = v["family_id"]
    old = [e for e in (details[fid].get("home_village_sources") or []) if not e.get("role")]
    new = []
    for r in v["rows"]:
        if not r["kind"]: continue
        e = {"kind": "селение", "village": r["village"], "role": ROLE[r["kind"]], "credit": r["credit"],
             "source": r["credit"].rsplit(", с. ", 1)[0].rsplit(", объект", 1)[0], "page": str(r["page"]), "added": "2026-12-10"}
        if r.get("url"): e["url"] = r["url"]
        if r["kind"] == "rodovoe": e["quote"] = r["quote"]; e["order"] = r["order"]
        new.append(e); n += 1
    value = old + new
    if value == (details[fid].get("home_village_sources") or []): continue
    plan[name] = new; changed += 1
    if dry: continue
    req = urllib.request.Request(f"{U}/rest/v1/family_details?family_id=eq.{fid}", method="PATCH",
        data=json.dumps({"home_village_sources": value}).encode(),
        headers={"apikey": K, "Authorization": "Bearer " + K, "Content-Type": "application/json", "Prefer": "return=minimal"})
    urllib.request.urlopen(req)
json.dump(plan, open(f"{D}/plan.json", "w"), ensure_ascii=False, indent=1)
print(("ПРОБА: " if dry else "записано: ") + f"фамилий {changed}, записей сёл {n}")
