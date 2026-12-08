"""Одобрение черновиков пакетного разбора по второму проходу (data/razbor/batch-all/proverka2/results.json).

Решение владельца 8.12.2026: прошёл все три вопроса (а: цитата прямо говорит связь; б: осетинская фамилия;
в: обе стороны названы в цитате) — одобрить; не прошёл — в спорное с причиной (черновик остаётся, на сайт не идёт).

Не одобряются и тоже идут в отчёт:
- «Тагаурские князья» (OCR): цитата на сайт только после сверки со сканом (правила, п. 1);
- связь с фамилией, которой нет в каталоге: ждёт, пока фамилия появится (правила, п. 3);
- та же связь уже опубликована; обратная связь уже опубликована (противоречие).

Предок-человек (правила, п. 3, решение 4 от 8.12.2026):
- тот же источник, та же или соседняя страница, то же имя — одна запись;
- та же фамилия уже идёт от предка с тем же или близким написанием — одна запись, другое написание в ancestor_aliases;
- иначе новая запись; тёзка уже есть — уточнение «у {Фамилии}» (триггер ancestors_namesake_guard).

  SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… python3 scripts/razbor/batch_odobrenie.py plan    → data/razbor/batch-all/odobrenie.json, отчёт в stdout
  … write   (после plan; бэкап lineage_claims и ancestors в ~/ironkarta-backups/ перед записью)
"""
import json, os, sys, urllib.request, urllib.parse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from batch_all import BOOKS, OUT  # noqa: E402
from batch_zapis import rest, spelling_like  # noqa: E402

TAGAUR = BOOKS["marzoev-tagaurskie-knyazya-2018"]["id"]
P2 = OUT / "proverka2"
STAMP = "второй проход ИИ 8.12.2026: а) цитата прямо говорит связь, б) осетинская фамилия, в) обе стороны названы — пройдены"


def req(method, path, body=None, prefer="return=representation"):
    url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    H = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json", "Prefer": prefer}
    r = urllib.request.Request(f"{url}/rest/v1/{path}", data=None if body is None else json.dumps(body, ensure_ascii=False).encode(), headers=H, method=method)
    try:
        t = urllib.request.urlopen(r).read()
        return json.loads(t) if t else None
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{e.code}: {e.read().decode()[:400]}")


def genitive(fam):
    return fam[:-1] + "ых" if fam.endswith(("овы", "евы", "ины", "ёвы")) else fam


def plan():
    drafts = {d["id"]: d for d in json.load(open(P2 / "drafts.json"))}
    V = json.load(open(P2 / "results.json"))["verdicts"]
    fams = {f["id"]: f["name"] for f in rest("families?select=id,name&order=id")}
    anc = {a["id"]: a for a in rest("ancestors?select=id,name,qualifier&order=id")}
    appr = rest("lineage_claims?select=id,relation,subject_family_id,subject_ancestor_id,object_family_id,object_ancestor_id,source_document_id,source_page_index&status=eq.approved&order=id")
    triple = {(c["subject_family_id"] or c["subject_ancestor_id"], c["relation"], c["object_family_id"] or c["object_ancestor_id"]) for c in appr}
    # контекст предков: имя → [(ancestor_id, документ, страница)], фамилия → её предки (descends_from)
    seen = defaultdict(list); fam_anc = defaultdict(set)
    for c in appr:
        for side in ("subject", "object"):
            a = c[f"{side}_ancestor_id"]
            if a in anc: seen[anc[a]["name"].lower()].append((a, c["source_document_id"], c["source_page_index"]))
        if c["relation"] == "descends_from" and c["subject_family_id"] and c["object_ancestor_id"]:
            fam_anc[c["subject_family_id"]].add(c["object_ancestor_id"])

    types = {}
    for c in json.load(open(OUT / "proverka.json"))["claims"]:
        if c["ok"]: types[(c["quote"], c["subject"]["name"], c["object"]["name"])] = (c["subject"]["type"], c["object"]["type"])
    cnt = Counter(a["name"].lower() for a in anc.values())
    namesakes = {a["name"].lower() for a in anc.values() if a.get("qualifier") or cnt[a["name"].lower()] > 1}
    out = {"approve": [], "spornoe": [], "hold": [], "new_ancestors": [], "aliases": []}
    new_by_key = {}   # (имя, документ) → [(временный id, страница)]

    def side_family(d):
        for side in ("subject", "object"):
            if d[f"{side}_family_id"]: return fams[d[f"{side}_family_id"]]
        return None

    def resolve_ancestor(name, d, family_id):
        nm = name.strip(); low = nm.lower(); doc = d["source_document_id"]; idx = d["source_page_index"]
        for a, dd, ii in seen.get(low, []):
            if dd == doc and ii is not None and abs(ii - idx) <= 1: return a, None
        for t, ii in new_by_key.get((low, doc), []):
            if abs(ii - idx) <= 1: return t, None
        # одна книга, одно имя, тёзок в базе нет — один человек (Цимити у всех цимитинских фамилий вып. 4)
        if low not in namesakes:
            for a, dd, ii in seen.get(low, []):
                if dd == doc: return a, None
            for t, ii in new_by_key.get((low, doc), []): return t, None
        if family_id:
            for a in fam_anc.get(family_id, ()):
                other = anc[a]["name"]
                if other.lower() == low: return a, None
                if spelling_like(nm, other):
                    return a, {"ancestor_id": a, "alias": nm, "source": BOOKS_BY_ID[doc]["short"], "page": d["page"],
                               "context": f"та же фамилия: {fams[family_id]} от {other}"}
        if low in {x["name"].lower() for x in anc.values()} or any(x["name"].lower() == low for x in out["new_ancestors"]):
            return "HOLD", None      # предок с таким именем уже есть (база или другая книга): склеивать без контекста нельзя
        tmp = f"new:{len(out['new_ancestors'])}"
        exists = low in {x["name"].lower() for x in anc.values()} or any(x["name"].lower() == low for x in out["new_ancestors"])
        fam = side_family(d)
        qual = None
        if exists:
            qual = f"у {genitive(fam)}" if fam else "без рода"
            taken = {(x["name"].lower(), x.get("qualifier")) for x in list(anc.values()) + out["new_ancestors"]}
            if (low, qual) in taken: qual = f"{qual}, с. {d['page']}"
        out["new_ancestors"].append({"tmp": tmp, "name": nm, "qualifier": qual})
        new_by_key.setdefault((low, doc), []).append((tmp, idx))
        return tmp, None

    for did, d in drafts.items():
        v = V.get(did)
        if not v:
            out["spornoe"].append({**brief(d, fams), "why": "второй проход не дал ответа"}); continue
        if not (v["a_quote_says"] and v["b_ossetian"] and v["c_named"]):
            failed = [k for k, lab in (("a_quote_says", "а) цитата не говорит этого прямо"), ("b_ossetian", "б) не осетинская фамилия"), ("c_named", "в) сторона не названа в цитате")) if not v[k]]
            labs = {"a_quote_says": "а) цитата не говорит этого прямо", "b_ossetian": "б) не осетинская фамилия", "c_named": "в) сторона не названа в цитате"}
            out["spornoe"].append({**brief(d, fams), "why": "; ".join(labs[k] for k in failed) + (f": {v['reason']}" if v["reason"] else "")}); continue
        if d["source_document_id"] == TAGAUR:
            out["hold"].append({**brief(d, fams), "why": "«Тагаурские князья» (OCR): ждёт сверки со сканом"}); continue
        rel = d["relation"]
        tp = types.get((d["quote"], d["subject_name"], d["object_name"]))
        if not tp:
            out["spornoe"].append({**brief(d, fams), "why": "не найден исходный разбор (тип сторон неизвестен)"}); continue
        anc_side = {"subject": tp[0] == "ancestor", "object": tp[1] == "ancestor"}
        if rel in ("branched_from", "related_unspecified") and (anc_side["subject"] or anc_side["object"]):
            out["spornoe"].append({**brief(d, fams), "why": "ветвь или родство с предком-человеком: такой связи на схеме нет"}); continue
        if rel == "descends_from" and anc_side["subject"] and not anc_side["object"]:
            out["spornoe"].append({**brief(d, fams), "why": "предок «от фамилии»: нужна ручная проверка"}); continue
        missing = [d[f"{s}_name"] for s in ("subject", "object") if not anc_side[s] and not d[f"{s}_family_id"]]
        if missing:
            out["hold"].append({**brief(d, fams), "why": f"нет в каталоге: {', '.join(missing)} (ждёт, пока фамилия появится)"}); continue
        if rel == "sibling_of" and anc_side["subject"] != anc_side["object"]:
            out["spornoe"].append({**brief(d, fams), "why": "братья: фамилия и предок вперемешку"}); continue
        ids = {}; al = []
        fam_ctx = d["subject_family_id"] if rel == "descends_from" else None
        for s in ("subject", "object"):
            if anc_side[s]:
                a, alias = resolve_ancestor(d[f"{s}_name"], d, fam_ctx if s == "object" else None)
                ids[s] = ("ancestor", a)
                if alias: al.append(alias)
            else:
                ids[s] = ("family", d[f"{s}_family_id"])
        if any(v[1] == "HOLD" for v in ids.values()):
            out["hold"].append({**brief(d, fams), "why": "предок с таким именем уже есть в другой книге: нужна сверка контекста (тёзка или тот же человек)"}); continue
        key = (ids["subject"][1], rel, ids["object"][1]); rev = (ids["object"][1], rel, ids["subject"][1])
        if key in triple or (rel in ("related_unspecified", "sibling_of") and rev in triple):
            out["hold"].append({**brief(d, fams), "why": "та же связь уже опубликована"}); continue
        if rel in ("branched_from", "descends_from") and rev in triple:
            out["spornoe"].append({**brief(d, fams), "why": "обратная связь уже опубликована (противоречие)"}); continue
        if key[0] == key[2]:
            out["spornoe"].append({**brief(d, fams), "why": "связь с самим собой"}); continue
        triple.add(key)
        out["aliases"] += al
        out["approve"].append({"id": did, "ids": ids, **brief(d, fams)})
    json.dump(out, open(OUT / "odobrenie.json", "w"), ensure_ascii=False, indent=1)
    by = Counter(x["book"] for x in out["approve"])
    print(f"одобрить {len(out['approve'])}, спорное {len(out['spornoe'])}, ждут {len(out['hold'])}, новых предков {len(out['new_ancestors'])}, написаний предков {len(out['aliases'])}")
    print("одобрить по книгам:", dict(by)); print("ждут:", Counter(x["why"].split(":")[0] for x in out["hold"]))
    print("спорное:", Counter(x["why"].split(":")[0] for x in out["spornoe"]).most_common())


BOOKS_BY_ID = {b["id"]: b for b in BOOKS.values()}


def brief(d, fams):
    return {"book": BOOKS_BY_ID[d["source_document_id"]]["short"], "page": d["page"], "relation": d["relation"],
            "subject": fams.get(d["subject_family_id"]) or d["subject_name"], "object": fams.get(d["object_family_id"]) or d["object_name"],
            "quote": d["quote"]}


def write():
    P = json.load(open(OUT / "odobrenie.json"))
    for t in ("lineage_claims", "ancestors"):
        rows = rest(f"{t}?select=*&order=id")
        f = Path.home() / f"ironkarta-backups/{t}_before_odobrenie_2026-12-08.json"
        json.dump(rows, open(f, "w"), ensure_ascii=False); print("бэкап", t, len(rows), f)
    tmp = {}
    for a in P["new_ancestors"]:
        r = req("POST", "ancestors", {"name": a["name"], "qualifier": a["qualifier"]})
        tmp[a["tmp"]] = r[0]["id"]
    print("предков создано", len(tmp))

    def one(x):
        body = {"status": "approved", "reviewed_at": "now()", "reason": STAMP}
        for s in ("subject", "object"):
            kind, i = x["ids"][s]; i = tmp.get(i, i)
            body[f"{s}_family_id"] = i if kind == "family" else None
            body[f"{s}_ancestor_id"] = i if kind == "ancestor" else None
        body["reviewed_at"] = __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat()
        try:
            req("PATCH", f"lineage_claims?id=eq.{x['id']}&status=eq.draft", body, "return=minimal"); return None
        except RuntimeError as e:
            return (x, str(e))
    with ThreadPoolExecutor(6) as ex:
        fails = [f for f in ex.map(one, P["approve"]) if f]
    seen = set(); n = 0
    for a in P["aliases"]:
        aid = tmp.get(a["ancestor_id"], a["ancestor_id"]); k = (aid, a["alias"].lower())
        if k in seen: continue
        seen.add(k)
        try: req("POST", "ancestor_aliases", {**a, "ancestor_id": aid}, "return=minimal"); n += 1
        except RuntimeError: pass
    json.dump(fails, open(OUT / "odobrenie-oshibki.json", "w"), ensure_ascii=False, indent=1)
    print(f"одобрено {len(P['approve']) - len(fails)}, отказ базы {len(fails)}, написаний предков {n}")
    for x, e in fails[:10]: print(" ", x["subject"], x["relation"], x["object"], e[:200])


if __name__ == "__main__":
    {"plan": plan, "write": write}[sys.argv[1]]()
