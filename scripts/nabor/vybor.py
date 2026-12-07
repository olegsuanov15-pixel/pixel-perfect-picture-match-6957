#!/usr/bin/env python3
"""Следующие N фамилий для сбора: сначала кандидаты со статьёй у Гутнова (kandidaty.json), потом пустые фамилии каталога.
  python3 scripts/nabor/vybor.py N   → JSON [{name,id,slug}] в stdout
Пропускает сделанные (progress.json: done) и те, что уже в работе в незаписанных пачках."""
import json, sys, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[2]; N = ROOT / "data/nabor"
TR = dict(zip("абвгдеёжзийклмнопрстуфхцчшщъыьэюяæ", ["a","b","v","g","d","e","e","zh","z","i","y","k","l","m","n","o","p","r","s","t","u","f","kh","ts","ch","sh","shch","","y","","e","yu","ya","ae"]))
def slug(name): return "".join(TR.get(c, c) for c in name.lower()).replace(" ", "-")
prog = json.loads((N / "progress.json").read_text())
busy = set(prog.get("done", []))
for b in prog.get("batches", {}).values(): busy |= set(b["families"])
fams = json.loads((N / "families.json").read_text())
byname = {f["name"]: f for f in fams}
kand = [k["name"] for k in json.loads((N / "kandidaty.json").read_text())]
rest = [f["name"] for f in fams if not f.get("cards") and not f.get("det")]
order = list(dict.fromkeys(kand + rest))
out = []
for name in order:
    if name in busy or name not in byname: continue
    f = byname[name]
    s = f["slug"] if not f["slug"].startswith("family-") else slug(name)
    out.append({"name": name, "id": f["id"], "slug": s})
    if len(out) >= int(sys.argv[1]): break
print(json.dumps(out, ensure_ascii=False))
