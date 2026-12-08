#!/usr/bin/env python3
"""Сверка разбора переписей (data/razbor/perepisi.json) с каталогом и сёлами Гутнова.

Каталог: выгрузка families, family_aliases, family_details (публичный API), путь — аргумент.
Совпадение фамилии: только точный family_key (как public.family_key) с названием или alias (правило 2).
Подтверждение села Гутнова: только строки, где село переписи надёжно (1863: заголовок аула;
1886: село названо в итоговой записи). Сёла «по порядку оглавления» в подтверждение не идут.
Выход: data/razbor/perepisi-sverka.json и отчёт в stdout.
"""
import json, re, sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def family_key(v):
    n = re.sub(r"\s+", " ", v.strip()).lower()
    n = re.sub(r"(ов|ев|ёв|ин)(а|ы)?$", r"\1ы", n)
    return n.replace("ё", "е")


PREF = {"верхний": "в", "верх": "в", "в.": "в", "стыр": "в", "нижний": "н", "нижн": "н", "н.": "н", "дал": "н"}


def vkey(name):
    """(приставка, основа): «Верхний Унал» → ('в','унал'), «Ардонское» → ('', 'ардон')."""
    w = re.sub(r"[()«»]", " ", name.lower().replace("ё", "е")).replace("-", " ").split()
    pref = ""
    while len(w) > 1 and (w[0] in PREF or w[0].rstrip(".") in ("в", "н")):
        pref = PREF.get(w[0], w[0].rstrip(".")); w = w[1:]
    base = "".join(w)
    base = re.sub(r"(ское|ский|ском|ского|ское|ах|е|а|ы)$", "", base) if len(base) > 5 else base
    return pref, base[:6]


def same_village(g, c):
    (gp, gb), (cp, cb) = vkey(g), vkey(c)
    if not gb or gb[:4] != cb[:4] or gb[:min(len(gb), len(cb), 6)] != cb[:min(len(gb), len(cb), 6)]:
        return None
    if gp and cp and gp != cp:
        return None          # Верхний и Нижний — разные сёла (правило 6)
    return "точно" if gp == cp else "без уточнения Верхний/Нижний"


def skeleton(name):
    """Согласные основы: «Цмити», «Цимити», «Цымыти» → «цмт». Только подсказка, не подтверждение."""
    pref, _ = vkey(name)
    w = re.sub(r"\([^)]*\)", "", name.lower().replace("ё", "е"))
    w = re.sub(r"^(верхний|нижний|стыр|стур)\s+", "", w)
    return pref, re.sub(r"[^бвгджзйклмнпрстфхцчшщ]", "", w)[:5]


def main(catdir):
    cat = Path(catdir)
    fams = {f["id"]: f for f in json.load(open(cat / "cat-families.json"))}
    keys = defaultdict(set)
    for f in fams.values():
        keys[family_key(f["name"])].add(f["id"])
    for a in json.load(open(cat / "cat-family_aliases.json")):
        keys[family_key(a["alias"])].add(a["family_id"])
    det = {d["family_id"]: d for d in json.load(open(cat / "cat-family_details.json"))}

    data = json.load(open(ROOT / "data/razbor/perepisi.json"))
    by_fam = defaultdict(list); missing = defaultdict(int); ambiguous = {}
    for r in data["rows"]:
        ids = keys.get(family_key(r["surname"]))
        if not ids:
            missing[r["surname"]] += r["dvory"]; continue
        if len(ids) > 1:
            ambiguous[r["surname"]] = sorted(fams[i]["name"] for i in ids); continue
        by_fam[next(iter(ids))].append(r)

    res, confirmed_f, differ_f, nogut_f = [], 0, 0, 0
    for fid, rows in sorted(by_fam.items(), key=lambda x: fams[x[0]]["name"]):
        d = det.get(fid) or {}
        # Сёла на сайте (home_villages); источник — из home_village_sources, если он там указан.
        src = {}
        for s in d.get("home_village_sources") or []:
            if s.get("village") and s.get("kind", "селение") == "селение":
                src.setdefault(s["village"], s)
        gut = []
        for v in d.get("home_villages") or []:
            s = src.get(v) or {}
            # «Мидаггагкау, Калак, Кадисар» и «Верхний и Нижний Сба» — по отдельности; пояснения в скобках и «позже …» отбрасываются
            base = re.sub(r"\([^)]*\)", "", v)
            parts = [x.strip() for x in re.split(r",|;", base) if x.strip() and not x.strip().lower().startswith(("позже", "ранее"))]
            for x in parts:
                m = re.match(r"(?i)(верхний|нижний)\s+и\s+(верхний|нижний)\s+(.+)", x)
                for y in ([f"{m.group(1)} {m.group(3)}", f"{m.group(2)} {m.group(3)}"] if m else [x]):
                    gut.append({"village": y, "site": v, "page": s.get("page"), "source": s.get("source") or "источник не указан"})
        sure = [r for r in rows if r["how"] in ("заголовок аула", "назван в итоге")]
        order = [r for r in rows if r["how"] == "по порядку"]
        checks = []
        for g in gut:
            hits = [(r, same_village(g["village"], r["village"])) for r in sure]
            hits = [(r, h) for r, h in hits if h]
            weak = [r for r in order if same_village(g["village"], r["village"])] if not hits else []
            sk = skeleton(g["village"])
            alike = [r for r in rows if not hits and len(sk[1]) >= 3 and skeleton(r["village"]) == sk]
            checks.append({"alike": sorted({f'{r["village"]} (т. {r["tom"]})' for r in alike}), "gutnov": g["village"], "site": g["site"], "gutnov_page": g["page"], "source": g["source"],
                           "only_by_order": [{"tom": r["tom"], "village": r["village"], "dvory": r["dvory"], "pages": r["pages"]} for r in weak],
                           "confirmed": [{"tom": r["tom"], "village": r["village"], "dvory": r["dvory"], "pages": r["pages"], "match": h} for r, h in hits]})
        if not gut: nogut_f += 1
        elif all(c["confirmed"] for c in checks): confirmed_f += 1
        elif any(c["confirmed"] for c in checks): confirmed_f += 1; differ_f += 1
        else: differ_f += 1
        res.append({"family_id": fid, "family": fams[fid]["name"], "slug": fams[fid].get("slug"), "gutnov": checks,
                    "census": [{k: r[k] for k in ("tom", "village", "how", "dvory", "pages")} for r in rows]})
    out = {"families_found": len(by_fam), "with_gutnov_villages": len(by_fam) - nogut_f,
           "confirmed_any": confirmed_f, "differ_any": differ_f, "without_gutnov_villages": nogut_f,
           "census_surnames_missing": len(missing), "ambiguous": ambiguous,
           "missing": sorted(missing.items(), key=lambda x: -x[1]), "families": res}
    (ROOT / "data/razbor/perepisi-sverka.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({k: v for k, v in out.items() if k not in ("families", "missing")}, ensure_ascii=False, indent=1))
    print("в каталоге фамилий:", len(fams))


if __name__ == "__main__":
    main(sys.argv[1])
