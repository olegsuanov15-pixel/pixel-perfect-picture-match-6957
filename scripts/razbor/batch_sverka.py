"""Сверка пробы пакетного режима (data/razbor/batch-v4/results.json) с разбором вып. 4 скриптом
(data/razbor/marzoev.json) и с одобренными связями в базе. Пишет docs/proba-batch-v4.md.

  SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… python3 scripts/razbor/batch_sverka.py <папка выгрузки каталога>
"""
import difflib, json, os, re, sys, urllib.request
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from perepisi_sverka import family_key, same_village  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
SLUG = "marzoev-familii-osetii-4-2024"


def norm(t):
    t = re.sub(r"([^\W\d_])-\s*\n\s*([^\W\d_])", r"\1\2", t)
    t = t.replace("¬", "")
    return re.sub(r"\s+", " ", t).strip()


def rest(path):
    url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    rows, off = [], 0
    while True:
        r = json.load(urllib.request.urlopen(urllib.request.Request(
            f"{url}/rest/v1/{path}&offset={off}&limit=1000", headers={"apikey": key, "Authorization": f"Bearer {key}"})))
        rows += r; off += 1000
        if len(r) < 1000: return rows


def main(catdir):
    R = json.load(open(ROOT / "data/razbor/batch-v4/results.json"))
    plan = {c["custom_id"]: c for c in json.load(open(ROOT / "data/razbor/batch-v4/plan.json"))["chunks"]}
    pages = {}
    for l in open(ROOT / "sources-library" / SLUG / "pages.jsonl"):
        p = json.loads(l)
        if p["printed_page"].isdigit(): pages[int(p["printed_page"])] = norm(p["content"])
    fams = json.load(open(Path(catdir) / "cat-families.json"))
    byk = {family_key(f["name"]): f for f in fams}
    for a in json.load(open(Path(catdir) / "cat-family_aliases.json")):
        byk.setdefault(family_key(a["alias"]), next((f for f in fams if f["id"] == a["family_id"]), None))
    anc = {a["id"]: a["name"] for a in rest("ancestors?select=id,name&order=id")}
    names = {f["id"]: f["name"] for f in fams}
    appr = rest("lineage_claims?select=relation,subject_family_id,subject_ancestor_id,object_family_id,object_ancestor_id,page,status&status=eq.approved&order=id")

    def nm(fid, aid): return names.get(fid) or anc.get(aid)
    approved = defaultdict(set)   # фамилия → {(relation, объект)}
    for c in appr:
        s = nm(c["subject_family_id"], c["subject_ancestor_id"]); o = nm(c["object_family_id"], c["object_ancestor_id"])
        if s and o: approved[s].add((c["relation"], o))

    def quote_status(q, pg):
        qn = norm(q)
        if len(qn) < 10: return "пустая"
        for d, lab in ((0, "дословно"), (1, "дословно, на следующей странице"), (-1, "дословно, на предыдущей странице")):
            if pg + d in pages and qn in pages[pg + d] + (" " + pages[pg + d + 1] if d == 0 and pg + 1 in pages else ""):
                return lab
        best = 0
        for d in (0, 1, -1):
            t = pages.get(pg + d, "")
            if not t: continue
            m = difflib.SequenceMatcher(None, qn, t, autojunk=False).find_longest_match(0, len(qn), 0, len(t))
            best = max(best, m.size / len(qn))
        return "почти дословно (≥80%)" if best >= 0.8 else "не найдена"

    def stem_in(name, q):
        st = re.sub(r"(овы|евы|ины|ы|и)$", "", name.lower())[:max(3, min(5, len(name) - 2))]
        return st in norm(q).lower().replace("ё", "е")

    claims, vills, errs, stat_q = [], [], [], Counter()
    for cid, r in R["results"].items():
        if "error" in r:
            errs.append(f"{plan[cid]['title']}: {r['error']}"); continue
        for c in r["claims"]:
            st = quote_status(c["quote"], c["printed_page"]); stat_q[st] += 1
            prob = []
            for side in ("subject", "object"):
                if not stem_in(c[side]["name"], c["quote"]): prob.append(f"{c[side]['name']} нет в цитате")
                if c[side]["type"] == "family" and family_key(c[side]["name"]) not in byk: prob.append(f"фамилии {c[side]['name']} нет в каталоге")
            if c["subject"]["type"] == "ancestor" and c["object"]["type"] == "family" and c["relation"] == "descends_from":
                prob.append("направление: предок «от фамилии»")
            ap = approved.get(c["subject"]["name"], set())
            agree = (c["relation"], c["object"]["name"]) in ap
            other = sorted({o for rel, o in ap if rel == c["relation"]} - {c["object"]["name"]}) if c["subject"]["type"] == "family" else []
            claims.append({**c, "article": plan[cid]["title"], "quote_status": st, "problems": prob,
                           "agrees_with_approved": agree, "approved_other": other})
        for v in r["villages"]:
            st = quote_status(v["quote"], v["printed_page"]); stat_q["сёла: " + st] += 1
            vills.append({**v, "article": plan[cid]["title"], "quote_status": st})

    # сёла: модель против скрипта
    S = json.load(open(ROOT / "data/razbor/marzoev.json"))["4"]["articles"]
    script = {(a["title"].split(" / ")[0], v["village"].split(" (")[0]) for a in S for v in a["villages"]}
    model = {(v["family"], v["village"]) for v in vills}

    def match(x, pool):
        return any(family_key(x[0]) == family_key(y[0]) and same_village(x[1], y[1]) for y in pool)
    both = sum(1 for x in model if match(x, script))
    only_model = sorted(x for x in model if not match(x, script))
    only_script = sorted(x for x in script if not match(x, model))

    json.dump({"claims": claims, "villages": vills}, open(ROOT / "data/razbor/batch-v4/sverka.json", "w"), ensure_ascii=False, indent=1)
    rel = Counter(c["relation"] for c in claims); kind = Counter(c["kind"] for c in claims)
    bad = [c for c in claims if c["problems"] or c["quote_status"] == "не найдена"]
    fam_claims = [c for c in claims if c["subject"]["type"] == "family"]
    L = ["# Проба пакетного режима: Марзоев «Фамилии Осетии», вып. 4", "",
         f"Claude Sonnet 5.5, Message Batches, 46 запросов (45 статей и предисловие), усилие medium. Фактическая стоимость: ${R['cost']:.2f}. Токены: {R['usage']}.", "",
         "## Сколько фактов", "",
         f"- Связей родословной: {len(claims)} ({', '.join(f'{k} {n}' for k, n in rel.items())}); по виду: {', '.join(f'{k} {n}' for k, n in kind.items())}.",
         f"- Сёл «фамилия — село»: {len(vills)} (разных пар {len(model)}). Скрипт нашёл {len(script)}; совпало {both}, только у модели {len(only_model)}, только у скрипта {len(only_script)}.",
         f"- Запросов с ошибкой: {len(errs)}" + (": " + "; ".join(errs) if errs else ""), "",
         "Скрипт связей родословной не разбирал (только сёла), поэтому связи сверены с одобренными связями в базе (Гутнов и др.).", "",
         "## Цитаты", "", "| Проверка | Число |", "|---|---|"] + [f"| {k} | {n} |" for k, n in stat_q.most_common()] + [
         "", "## Связи фамилий против одобренных в базе", "",
         f"- Связей «фамилия → …»: {len(fam_claims)}; совпали с одобренной связью: {sum(c['agrees_with_approved'] for c in fam_claims)}.",
         f"- У фамилии в базе одобрен другой объект той же связи (расхождение, смотреть): {sum(1 for c in fam_claims if c['approved_other'] and not c['agrees_with_approved'])}.", "",
         "| Статья | Связь | Одобрено в базе | Цитата |", "|---|---|---|---|"]
    for c in fam_claims:
        if c["approved_other"] and not c["agrees_with_approved"]:
            L.append(f"| {c['article']} | {c['subject']['name']} {c['relation']} {c['object']['name']} (с. {c['printed_page']}) | {', '.join(c['approved_other'])} | {c['quote'][:160]} |")
    L += ["", f"## Связи с замечаниями ({len(bad)})", "", "| Статья | Связь | Замечание | Цитата |", "|---|---|---|---|"]
    for c in bad:
        L.append(f"| {c['article']} | {c['subject']['name']} {c['relation']} {c['object']['name']} (с. {c['printed_page']}) | {'; '.join(c['problems'] + ([c['quote_status']] if c['quote_status'] == 'не найдена' else []))} | {c['quote'][:160]} |")
    L += ["", "## Сёла только у модели", ""] + [f"- {f}: {v}" for f, v in only_model] + ["", "## Сёла только у скрипта", ""] + [f"- {f}: {v}" for f, v in only_script]
    (ROOT / "docs/proba-batch-v4.md").write_text("\n".join(L) + "\n")
    print("\n".join(L[:30]))


if __name__ == "__main__":
    main(sys.argv[1])
