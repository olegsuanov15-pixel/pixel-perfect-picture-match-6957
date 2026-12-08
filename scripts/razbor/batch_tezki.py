"""Тёзки: связи пакетного разбора, отложенные из-за предка с тем же именем из другой книги (решение владельца 8.12.2026).
Модель (Message Batches API, Claude Sonnet 5.5) сравнивает контекст — отец, сыновья, село, фамилия — и решает по правилу
о тёзках (pravila, п. 3): один человек / разные люди / неясно.

  … plan|submit|fetch   → data/razbor/batch-all/tezki/
  … apply               один человек: та же запись (другое написание в ancestor_aliases); разные: новая запись с уточнением
                        «у {Фамилии}»; неясно: спорное. Затем одобрение по обычным проверкам (повтор, противоречие).
Список связей: data/razbor/batch-all/tezki/items.json (готовит plan из odobrenie.json и skan/results.json).
"""
import json, re, sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import anthropic

sys.path.insert(0, str(Path(__file__).parent))
from batch_all import BOOKS, MODEL, PRICE_IN, PRICE_OUT, PRICE_CACHE_READ, PRICE_CACHE_WRITE, OUT as ALL, book_pages  # noqa: E402
from batch_zapis import rest, cnorm  # noqa: E402
from batch_odobrenie import req, genitive, BOOKS_BY_ID  # noqa: E402

OUT = ALL / "tezki"
LIMIT = 2.0
MAX_TOKENS = 3000
PER_REQUEST = 6
TAGAUR = BOOKS["marzoev-tagaurskie-knyazya-2018"]["id"]
STAMP = ("второй проход ИИ 8.12.2026 (а, б, в пройдены); предок сверен по контексту (отец, сыновья, село, фамилия)"
         " пакетным проходом по тёзкам")

SYSTEM = """Ты решаешь, один ли это человек: предок из новой связи и предок с тем же именем, уже записанный на сайте Иронкарта (родословные осетинских фамилий). Правило владельца:
- Один человек, если совпадает контекст: тот же отец, или те же сыновья, или то же село, или та же фамилия (род) — и ничто в контексте не противоречит. Написание имени может немного отличаться (Цимити / Цмити, Калог / Калока / Калаог).
- Разные люди, если контекст явно расходится: другой отец, другие сыновья, другое общество или ущелье, другой род, другая эпоха.
- По одному имени без общего контекста не склеивать: если сравнить нечем — «неясно».
Тебе даны: новая связь (книга, цитата, текст вокруг, соседние связи той же книги) и кандидаты (у каждого id и все его опубликованные связи с цитатами).
Ответь для каждого item: decision — "same" (тогда candidate_id одного кандидата), "different" или "unclear"; reason — одно предложение по-русски: что совпало или разошлось."""
SCHEMA = {"type": "object", "properties": {"decisions": {"type": "array", "items": {"type": "object", "properties": {
    "item": {"type": "string"}, "decision": {"type": "string", "enum": ["same", "different", "unclear"]},
    "candidate_id": {"type": "string"}, "reason": {"type": "string"}},
    "required": ["item", "decision", "candidate_id", "reason"], "additionalProperties": False}}},
    "required": ["decisions"], "additionalProperties": False}


def types_of():
    t = {}
    for c in json.load(open(ALL / "proverka.json"))["claims"]:
        if c["ok"]: t[(c["quote"], c["subject"]["name"], c["object"]["name"])] = (c["subject"]["type"], c["object"]["type"])
    return t


def candidates_drafts():
    """Отложенные тёзки + «Тагаурские князья», совпавшие со сканом."""
    P = json.load(open(ALL / "odobrenie.json"))
    drafts = json.load(open(ALL / "proverka2" / "drafts.json"))
    key = {(x["quote"], x["page"], x["relation"]): x["why"] for x in P["hold"]}
    skan = json.load(open(ALL / "skan" / "results.json"))["checks"] if (ALL / "skan" / "results.json").exists() else {}
    fresh = {r["id"]: r for r in rest("lineage_claims?select=id,status,subject_family_id,object_family_id&reason=like.*8.12.2026*&order=id")}
    out = []
    for d in drafts:
        f = fresh.get(d["id"])
        if not f or f["status"] != "draft": continue
        d = {**d, "subject_family_id": f["subject_family_id"], "object_family_id": f["object_family_id"]}
        why = key.get((d["quote"], d["page"], d["relation"]), "")
        if why.startswith("предок с таким именем") or why.startswith("нет в каталоге"): out.append(d)
        elif "Тагаур" in why and skan.get(d["id"], {}).get("match"): out.append(d)
    return out


def plan_items():
    T = types_of()
    fams = {f["id"]: f["name"] for f in rest("families?select=id,name&order=id")}
    anc = {a["id"]: a for a in rest("ancestors?select=id,name,qualifier,village&order=id")}
    for a in rest("ancestor_aliases?select=ancestor_id,alias&order=id"):
        anc[a["ancestor_id"]].setdefault("aliases", []).append(a["alias"])
    appr = rest("lineage_claims?select=id,relation,subject_family_id,subject_ancestor_id,object_family_id,object_ancestor_id,source_document_id,page,quote&status=eq.approved&order=id")
    by_anc = defaultdict(list)
    def nm(f, a): return fams.get(f) or (anc[a]["name"] if a in anc else "?")
    for c in appr:
        line = f"{nm(c['subject_family_id'], c['subject_ancestor_id'])} — {c['relation']} — {nm(c['object_family_id'], c['object_ancestor_id'])} ({BOOKS_BY_ID.get(c['source_document_id'], {'short': 'карточка'})['short']}, с. {c['page']}): «{c['quote'][:220]}»"
        for a in (c["subject_ancestor_id"], c["object_ancestor_id"]):
            if a: by_anc[a].append(line)
    names = defaultdict(list)
    for a in anc.values():
        for n in [a["name"]] + a.get("aliases", []): names[n.lower()].append(a["id"])
    ds = candidates_drafts()
    # соседние связи той же книги (±2 страницы) из всех черновиков разбора
    alld = json.load(open(ALL / "proverka2" / "drafts.json"))
    pages = {}
    items, plain = [], []
    for d in ds:
        tp = T.get((d["quote"], d["subject_name"], d["object_name"]))
        if not tp: continue
        slug = next(s for s, b in BOOKS.items() if b["id"] == d["source_document_id"])
        if slug not in pages: pages[slug] = {p["page_index"]: cnorm(p["content"]) for p in book_pages(slug)}
        text = pages[slug].get(d["source_page_index"], "") + " " + pages[slug].get(d["source_page_index"] + 1, "")
        at = max(0, text.find(d["quote"]))
        ctx = text[max(0, at - 700): at + len(d["quote"]) + 500]
        for side, kind in zip(("subject", "object"), tp):
            if kind != "ancestor": continue
            name = d[f"{side}_name"].strip()
            cands = names.get(name.lower(), [])
            near = [f"{x['subject_name'] or fams.get(x['subject_family_id'])} — {x['relation']} — {x['object_name'] or fams.get(x['object_family_id'])}: «{x['quote'][:160]}»"
                    for x in alld if x["source_document_id"] == d["source_document_id"] and abs(x["source_page_index"] - d["source_page_index"]) <= 2
                    and name.lower() in (x["quote"] + (x["subject_name"] or "") + (x["object_name"] or "")).lower() and x["id"] != d["id"]][:8]
            it = {"item": f"{d['id']}|{side}", "draft": d["id"], "side": side, "name": name, "candidates": cands,
                  "new": {"book": BOOKS[slug]["short"], "page": d["page"], "claim": f"{d['subject_name'] or fams.get(d['subject_family_id'])} — {d['relation']} — {d['object_name'] or fams.get(d['object_family_id'])}",
                          "quote": d["quote"], "context": ctx, "near": near},
                  "cand_info": [{"id": c, "name": anc[c]["name"], "qualifier": anc[c].get("qualifier"), "village": anc[c].get("village"),
                                 "aliases": anc[c].get("aliases", []), "claims": by_anc[c][:14]} for c in cands]}
            (items if cands else plain).append(it)
    OUT.mkdir(parents=True, exist_ok=True)
    json.dump({"items": items, "plain": plain, "drafts": [d["id"] for d in ds]}, open(OUT / "items.json", "w"), ensure_ascii=False, indent=1)
    return items


def requests_(items):
    reqs = []
    for i in range(0, len(items), PER_REQUEST):
        part = items[i:i + PER_REQUEST]
        body = []
        for it in part:
            n = it["new"]
            cands = "\n".join(f"  кандидат id={c['id']}: {c['name']}" + (f" ({c['qualifier']})" if c["qualifier"] else "") + (f", село {c['village']}" if c["village"] else "")
                              + (f", другие написания: {', '.join(c['aliases'])}" if c["aliases"] else "") + "\n" + "\n".join(f"    · {l}" for l in c["claims"]) for c in it["cand_info"])
            body.append(f"### item: {it['item']}\nПредок: {it['name']}\nНовая связь: {n['claim']} ({n['book']}, с. {n['page']})\nЦитата: «{n['quote']}»\n"
                        f"Текст вокруг: …{n['context']}…\nСоседние связи этой книги: " + ("; ".join(n["near"]) or "нет") + f"\nКандидаты на сайте:\n{cands}")
        reqs.append({"custom_id": f"t{i // PER_REQUEST:03d}", "params": {"model": MODEL, "max_tokens": MAX_TOKENS,
                     "system": [{"type": "text", "text": SYSTEM, "cache_control": {"type": "ephemeral"}}],
                     "messages": [{"role": "user", "content": "\n\n".join(body)}],
                     "output_config": {"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}}}})
    return reqs


def plan(client):
    items = plan_items(); reqs = requests_(items)
    s = reqs[:4]
    tin = sum(client.messages.count_tokens(model=MODEL, system=r["params"]["system"], messages=r["params"]["messages"]).input_tokens for r in s) / max(1, len(s)) * len(reqs)
    exp = tin * PRICE_IN / 1e6 + len(items) * 150 * PRICE_OUT / 1e6
    worst = tin * PRICE_IN / 1e6 + len(reqs) * MAX_TOKENS * PRICE_OUT / 1e6
    print(f"предков на сверку {len(items)} (без кандидатов {len(json.load(open(OUT / 'items.json'))['plain'])}), запросов {len(reqs)}, входных ≈{tin:,.0f}; ожидаемо ${exp:.2f}, худший ${worst:.2f}, предел ${LIMIT}")
    return reqs, exp, worst


def submit(client):
    reqs, exp, worst = plan(client)
    if worst > LIMIT: raise SystemExit("худший случай выше предела: не отправляю")
    b = client.messages.batches.create(requests=reqs)
    (OUT / "batch_id").write_text(b.id); print("отправлено", b.id)


def fetch(client):
    bid = (OUT / "batch_id").read_text().strip()
    b = client.messages.batches.retrieve(bid)
    print("статус", b.processing_status, dict(b.request_counts))
    if b.processing_status != "ended": return
    u = {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0}; dec, errors = {}, []
    for r in client.messages.batches.results(bid):
        if r.result.type != "succeeded": errors.append(r.custom_id); continue
        m = r.result.message
        u["input"] += m.usage.input_tokens; u["output"] += m.usage.output_tokens
        u["cache_read"] += m.usage.cache_read_input_tokens or 0; u["cache_write"] += m.usage.cache_creation_input_tokens or 0
        try:
            for x in json.loads(next(t.text for t in m.content if t.type == "text"))["decisions"]: dec[x["item"]] = x
        except Exception: errors.append(r.custom_id)
    cost = (u["input"] * PRICE_IN + u["output"] * PRICE_OUT + u["cache_read"] * PRICE_CACHE_READ + u["cache_write"] * PRICE_CACHE_WRITE) / 1e6
    json.dump({"usage": u, "cost": cost, "errors": errors, "decisions": dec}, open(OUT / "results.json", "w"), ensure_ascii=False, indent=1)
    from collections import Counter
    print(f"решений {len(dec)}, {dict(Counter(x['decision'] for x in dec.values()))}, ошибок {len(errors)}; стоимость ${cost:.2f}")


def apply():
    I = json.load(open(OUT / "items.json")); R = json.load(open(OUT / "results.json"))["decisions"]
    T = types_of()
    drafts = {d["id"]: d for d in candidates_drafts()}
    fams = {f["id"]: f["name"] for f in rest("families?select=id,name&order=id")}
    anc = {a["id"]: a for a in rest("ancestors?select=id,name,qualifier&order=id")}
    appr = rest("lineage_claims?select=relation,subject_family_id,subject_ancestor_id,object_family_id,object_ancestor_id&status=eq.approved&order=id")
    triple = {(c["subject_family_id"] or c["subject_ancestor_id"], c["relation"], c["object_family_id"] or c["object_ancestor_id"]) for c in appr}
    by_item = {it["item"]: it for it in I["items"] + I["plain"]}
    for t in ("lineage_claims", "ancestors", "ancestor_aliases"):
        rows = rest(f"{t}?select=*&order=id")
        json.dump(rows, open(Path.home() / f"ironkarta-backups/{t}_before_tezki_2026-12-08.json", "w"), ensure_ascii=False)
    created = {}   # (имя, документ) → новый id: «разные» из одной книги — один новый человек

    def new_ancestor(name, d):
        k = (name.lower(), d["source_document_id"])
        if k in created: return created[k]
        fam = next((fams[d[f"{s}_family_id"]] for s in ("subject", "object") if d[f"{s}_family_id"]), None)
        taken = {(a["name"].lower(), a.get("qualifier")) for a in anc.values()}
        exists = any(a["name"].lower() == name.lower() for a in anc.values())
        qual = (f"у {genitive(fam)}" if fam else f"по {BOOKS_BY_ID[d['source_document_id']]['short'].split(',')[0]}") if exists else None
        if (name.lower(), qual) in taken: qual = f"{qual}, с. {d['page']}"
        r = req("POST", "ancestors", {"name": name, "qualifier": qual})[0]
        anc[r["id"]] = r; created[k] = r["id"]; return r["id"]

    report = {"approved": [], "spornoe": [], "hold": [], "aliases": 0}
    # предок без кандидатов на сайте, но с тем же именем в двух книгах этого прохода: сравнить нечем — спорное
    docs_of = defaultdict(set)
    for it in I["plain"]: docs_of[it["name"].lower()].add(drafts[it["draft"]]["source_document_id"] if it["draft"] in drafts else None)
    for did in I["drafts"]:
        if did not in drafts: continue
        d = drafts[did]; tp = T.get((d["quote"], d["subject_name"], d["object_name"]))
        if not tp: continue
        ids, why = {}, None
        for side, kind in zip(("subject", "object"), tp):
            if kind == "family":
                if not d[f"{side}_family_id"]: why = why or ("hold", f"нет в каталоге: {d[f'{side}_name']}")
                ids[side] = ("family", d[f"{side}_family_id"]); continue
            it = by_item.get(f"{did}|{side}")
            name = d[f"{side}_name"].strip()
            if it and it["candidates"]:
                x = R.get(it["item"])
                if not x or x["decision"] == "unclear":
                    why = why or ("spornoe", f"тёзка {name}: неясно, один ли человек" + (f" ({x['reason']})" if x else "")); continue
                if x["decision"] == "same" and x["candidate_id"] in it["candidates"]:
                    a = x["candidate_id"]; ids[side] = ("ancestor", a)
                    if anc[a]["name"].lower() != name.lower():
                        try:
                            req("POST", "ancestor_aliases", {"ancestor_id": a, "alias": name, "source": BOOKS_BY_ID[d["source_document_id"]]["short"],
                                                             "page": d["page"], "context": x["reason"][:500]}, "return=minimal"); report["aliases"] += 1
                        except RuntimeError: pass
                    continue
                if x["decision"] == "same":
                    why = why or ("spornoe", f"тёзка {name}: модель назвала не того кандидата"); continue
            if len(docs_of.get(name.lower(), ())) > 1:
                why = why or ("spornoe", f"тёзка {name}: одно имя в двух книгах, на сайте его ещё нет; один ли человек, неясно"); continue
            ids[side] = ("ancestor", new_ancestor(name, d))
        b = {"book": BOOKS_BY_ID[d["source_document_id"]]["short"], "page": d["page"], "claim": f"{d['subject_name']} {d['relation']} {d['object_name']}", "quote": d["quote"]}
        if why:
            report[why[0]].append({**b, "why": why[1]}); continue
        key = (ids["subject"][1], d["relation"], ids["object"][1]); rev = (ids["object"][1], d["relation"], ids["subject"][1])
        if key in triple or (d["relation"] in ("sibling_of", "related_unspecified") and rev in triple):
            report["hold"].append({**b, "why": "та же связь уже опубликована"}); continue
        if rev in triple or key[0] == key[2]:
            report["spornoe"].append({**b, "why": "обратная связь уже опубликована или связь с самим собой"}); continue
        body = {"status": "approved", "reviewed_at": datetime.now(timezone.utc).isoformat(),
                "reason": STAMP + ("; цитата сверена со сканом пакетным проходом" if d["source_document_id"] == TAGAUR else "")}
        for s in ("subject", "object"):
            k, i = ids[s]
            body[f"{s}_family_id"] = i if k == "family" else None
            body[f"{s}_ancestor_id"] = i if k == "ancestor" else None
        try:
            req("PATCH", f"lineage_claims?id=eq.{did}&status=eq.draft", body, "return=minimal")
            triple.add(key); report["approved"].append(b)
        except RuntimeError as e:
            report["spornoe"].append({**b, "why": f"база отказала: {str(e)[:150]}"})
    json.dump(report, open(OUT / "apply.json", "w"), ensure_ascii=False, indent=1)
    print(f"одобрено {len(report['approved'])}, спорное {len(report['spornoe'])}, ждут {len(report['hold'])}, новых предков {len(created)}, написаний {report['aliases']}")


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "apply": apply()
    else: {"plan": plan, "submit": submit, "fetch": fetch}[cmd](anthropic.Anthropic())
