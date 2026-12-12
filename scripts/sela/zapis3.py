"""Запись 12.12.2026: роли сёл по строгому правилу (родовое только «основали / выходцы из / вышли из / предок поселился /
назвав его / предание»), у ушедших из родовых — прежняя цитата и источник, роль «жил»; пропущенные сёла (книга прямо
говорит, что фамилия жила в селе) — связь в family_villages и цитата в home_village_sources. Ключ — из SB_KEY.
python3 scripts/sela/zapis3.py ПАПКА ПАПКА_ПРОШЛОЙ_КЛАССИФИКАЦИИ [--dry]"""
import json, os, sys, urllib.request
D, OLD = sys.argv[1], sys.argv[2]; dry = "--dry" in sys.argv
U = os.environ["SB_URL"].rstrip("/"); K = os.environ["SB_KEY"]
H = {"apikey": K, "Authorization": "Bearer " + K, "Content-Type": "application/json", "Prefer": "return=minimal"}
klassy = json.load(open(f"{D}/klassy.json"))
old = json.load(open(f"{OLD}/klassy.json"))
details = {d["family_id"]: d for d in json.load(open(f"{D}/family_details.json"))}
ROLE = {"rodovoe": "родовое", "pereselenie": "переселение", "zhil": "жил"}
old_rod = {(f, r["village"]): r for f, v in old.items() for r in v["rows"] if r["kind"] == "rodovoe"}
def src_of(credit): return credit.rsplit(", с. ", 1)[0].rsplit(", объект", 1)[0]
def entry(village, role, credit, page, url=None, quote=None, order=None):
    e = {"kind": "селение", "village": village, "role": role, "credit": credit, "source": src_of(credit), "page": str(page), "added": "2026-12-12"}
    if url: e["url"] = url
    if quote: e["quote"] = quote
    if order is not None: e["order"] = order
    return e
stats = {"families": 0, "entries": 0, "kept_old_quote": 0, "links": 0}
links = []
for name, v in klassy.items():
    fid = v["family_id"]
    keep = [e for e in (details[fid].get("home_village_sources") or []) if not e.get("role")]
    new = []
    for r in v["rows"]:
        if not r["kind"]: continue
        if r["kind"] == "rodovoe":
            new.append(entry(r["village"], "родовое", r["credit"], r["page"], r.get("url"), r["quote"], r["order"])); continue
        was = old_rod.get((name, r["village"]))
        if was:  # ушло из родовых: та же цитата и источник
            new.append(entry(r["village"], ROLE[r["kind"]], was["credit"], was["page"], was.get("url"), was["quote"])); stats["kept_old_quote"] += 1
        else:
            new.append(entry(r["village"], ROLE[r["kind"]], r["credit"], r["page"], r.get("url"), r.get("quote")))
    for m in v.get("missed", []):
        new.append(entry(m["village"], "жил", m["credit"], m["page"], m.get("url"), m["quote"]))
        site = str(m["page"]).startswith("http")
        links.append({"family_id": fid, "village_id": m["village_id"], "source": src_of(m["credit"]) if not site else "Потерянная Осетия",
                      "page": None if site else str(m["page"]), "site_name": None})
    value = keep + new
    if value == (details[fid].get("home_village_sources") or []): continue
    stats["families"] += 1; stats["entries"] += len(new)
    if not dry:
        req = urllib.request.Request(f"{U}/rest/v1/family_details?family_id=eq.{fid}", method="PATCH", data=json.dumps({"home_village_sources": value}).encode(), headers=H)
        urllib.request.urlopen(req)
stats["links"] = len(links)
if not dry and links:
    for i in range(0, len(links), 100):
        req = urllib.request.Request(f"{U}/rest/v1/family_villages", method="POST", data=json.dumps(links[i:i + 100]).encode(), headers=H)
        urllib.request.urlopen(req)
json.dump(links, open(f"{D}/links.json", "w"), ensure_ascii=False, indent=1)
print(("ПРОБА " if dry else "ЗАПИСАНО ") + json.dumps(stats, ensure_ascii=False))
