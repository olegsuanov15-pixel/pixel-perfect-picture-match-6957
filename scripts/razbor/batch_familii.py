"""Фамилии, которых нет в каталоге, из отложенных связей пакетного разбора (решение владельца 8.12.2026):
создаётся, если у фамилии есть своё содержимое — своя статья (Гутнов 2012 или Марзоев «Фамилии Осетии») или сёла;
иначе связь в спорное. Новая фамилия только через public.resolve_family; адрес латиницей, как у остальных.

  SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… python3 scripts/razbor/batch_familii.py plan|write
"""
import json, re, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from batch_all import OUT as ALL, ROOT  # noqa: E402
from batch_zapis import rest  # noqa: E402
from batch_odobrenie import req  # noqa: E402
from perepisi_sverka import family_key  # noqa: E402
TR = dict(zip("абвгдеёжзийклмнопрстуфхцчшщъыьэюяæ", ["a","b","v","g","d","e","e","zh","z","i","y","k","l","m","n","o","p","r","s","t","u","f","kh","ts","ch","sh","shch","","y","","e","yu","ya","ae"]))


def slug(name):  # как scripts/nabor/vybor.py
    return "".join(TR.get(c, c) for c in name.lower()).replace(" ", "-")

NOT_FAMILY = re.compile(r"общество|ущелье|село", re.I)


def content():
    M = json.load(open(ROOT / "data/razbor/marzoev.json"))
    art = {}
    for vol, d in M.items():
        for a in d["articles"]:
            for t in a["title"].split(" / "):
                art.setdefault(family_key(t), []).append({"vol": vol, "title": a["title"], "pages": a["pages"], "villages": a.get("villages", [])})
    gut = {}
    for l in open(ROOT / "sources-library/gutnov-osetinskie-familii-2012/pages.jsonl"):
        p = json.loads(l)
        for m in re.finditer(r"(?m)^\s*([А-ЯЁ]{3,}(?:[- ][А-ЯЁ]{3,})?)\s*\(", p["content"]):
            gut.setdefault(family_key(m.group(1).title()), []).append(p["page_index"] + 1)
    return art, gut


def plan():
    P = json.load(open(ALL / "odobrenie.json"))
    names = sorted({n.strip() for x in P["hold"] if x["why"].startswith("нет в каталоге") for n in x["why"].split(":", 1)[1].split("(")[0].split(",")})
    art, gut = content()
    have = {family_key(f["name"]) for f in rest("families?select=name&order=id")}
    out = {"create": [], "spornoe": []}
    for n in names:
        k = family_key(n)
        if NOT_FAMILY.search(n): out["spornoe"].append({"name": n, "why": "не фамилия (общество)"}); continue
        if k in have: continue
        a, g = art.get(k, []), gut.get(k, [])
        if not a and not g: out["spornoe"].append({"name": n, "why": "нет своей статьи и сёл в одобренных источниках"}); continue
        out["create"].append({"name": n, "slug": slug(n), "marzoev": [{"vol": x["vol"], "pages": x["pages"], "villages": [[v["village"], v.get("village_id"), (v.get("pages") or [None])[0]] for v in x["villages"]]} for x in a],
                              "gutnov_pages": g})
    json.dump(out, open(ALL / "familii.json", "w"), ensure_ascii=False, indent=1)
    print(f"создать {len(out['create'])}, в спорное {len(out['spornoe'])}")
    for c in out["create"]:
        src = [f"Гутнов 2012, с. {', '.join(map(str, c['gutnov_pages'][:2]))}"] if c["gutnov_pages"] else []
        src += [f"Марзоев вып. {m['vol']}, с. {m['pages']}" + (f", сёла: {', '.join(v[0] for v in m['villages'][:4])}" if m["villages"] else "") for m in c["marzoev"]]
        print(f"  {c['name']} → /{c['slug']}: {'; '.join(src)}")


def write():
    F = json.load(open(ALL / "familii.json"))
    for t, o in (("families", "id"), ("family_aliases", "alias"), ("family_villages", "id")):
        rows = rest(f"{t}?select=*&order={o}")
        json.dump(rows, open(Path.home() / f"ironkarta-backups/{t}_before_familii_2026-12-08.json", "w"), ensure_ascii=False)
    slugs = {f["slug"] for f in rest("families?select=slug&order=id")}
    vill = {(v["name"].lower()): v["id"] for v in rest("villages?select=id,name&order=id")}
    made = {}
    for c in F["create"]:
        fid = req("POST", "rpc/resolve_family", {"_name": c["name"]})
        made[c["name"]] = fid
        s = c["slug"] if c["slug"] not in slugs else f"{c['slug']}-2"
        req("PATCH", f"families?id=eq.{fid}&slug=like.family-*", {"slug": s}, "return=minimal"); slugs.add(s)
        for m in c["marzoev"]:
            for name, vid, page in m["villages"]:
                vid = vid or vill.get(name.split(" (")[0].lower())
                if not vid: continue
                try:
                    req("POST", "family_villages", {"family_id": fid, "village_id": vid,
                                                    "source": f"Марзоев И. Т. (сост.) «Фамилии Осетии», вып. {m['vol']}", "page": str(page or "")}, "return=minimal")
                except RuntimeError as e:
                    print("  село не записано:", c["name"], v, str(e)[:120])
    # черновики связей: сторона с этой фамилией получает id
    keys = {family_key(n): i for n, i in made.items()}
    drafts = rest("lineage_claims?select=id,subject_family_id,subject_name,object_family_id,object_name&status=eq.draft&reason=like.*8.12.2026*&order=id")
    n = 0
    for d in drafts:
        patch = {}
        for s in ("subject", "object"):
            if not d[f"{s}_family_id"] and d[f"{s}_name"] and family_key(d[f"{s}_name"]) in keys:
                patch[f"{s}_family_id"] = keys[family_key(d[f"{s}_name"])]
        if patch:
            req("PATCH", f"lineage_claims?id=eq.{d['id']}&status=eq.draft", patch, "return=minimal"); n += 1
    json.dump(made, open(ALL / "familii-made.json", "w"), ensure_ascii=False, indent=1)
    print(f"фамилий создано {len(made)}, черновиков связано {n}")


if __name__ == "__main__":
    {"plan": plan, "write": write}[sys.argv[1]]()
