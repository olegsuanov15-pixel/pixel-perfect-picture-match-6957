"""Второй проход проверки черновиков пакетного разбора (Message Batches API, Claude Sonnet 5.5).
Для каждого черновика (lineage_claims, reason «пакетный разбор 8.12.2026…», status draft) модель читает цитату
с окружающим текстом страницы и отвечает на три вопроса (решение владельца 8.12.2026):
  а) цитата прямо говорит то, что записано в связи;
  б) речь об осетинской фамилии (не балкарской, кабардинской и т. п.);
  в) фамилия и предок названы в цитате, не додуманы.
В базу не пишет; результаты в data/razbor/batch-all/proverka2/.

  ANTHROPIC_API_KEY=… SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… python scripts/razbor/batch_proverka2.py plan|submit|fetch
"""
import json, re, sys, urllib.parse
from pathlib import Path

import anthropic

sys.path.insert(0, str(Path(__file__).parent))
from batch_all import BOOKS, MODEL, PRICE_IN, PRICE_OUT, PRICE_CACHE_READ, PRICE_CACHE_WRITE, OUT as ALL, book_pages, rest  # noqa: E402
from batch_zapis import cnorm  # noqa: E402

OUT = ALL / "proverka2"
LIMIT = 3.0
PER_REQUEST = 15
MAX_TOKENS = 4000
REL = {"descends_from": "происходит от (сын, потомок, родоначальник)", "branched_from": "фамилия выделилась из фамилии (ветвь)",
       "sibling_of": "братья", "related_unspecified": "родственные фамилии без уточнения"}

SYSTEM = """Ты проверяешь черновики связей родословной для сайта Иронкарта об осетинских фамилиях. Каждая связь выписана из книги другой моделью вместе с дословной цитатой. Тебе дана связь, цитата и окружающий текст страницы.

Для каждой связи ответь на три вопроса строго:
a_quote_says: цитата прямо, словами, говорит то, что записано в связи (то же направление: кто от кого; тот же вид связи). Не принимай вывод, который нужно додумать, и не принимай связь, которую цитата упоминает как чужое мнение без указания, что это так, если в связи это подано как факт. Версия источника («по преданию», «считают себя») годится, если связь записана именно так, как в цитате.
b_ossetian: речь об осетинской фамилии или предке осетинского рода. false, если текст говорит о балкарской, кабардинской, грузинской, ингушской, чеченской или другой неосетинской фамилии (например, «балкарские таубии Абаевы»).
c_named: и фамилия, и предок (обе стороны связи) прямо названы в цитате, а не взяты из соседнего текста или додуманы. Падеж и написание могут отличаться («Цимити» и «Цимити» в родительном падеже — это названо).
reason: если хоть один ответ false, коротко по-русски, почему (одно предложение). Если всё true — пустая строка.

Отвечай по каждому id из запроса, ничего не пропускай."""

SCHEMA = {"type": "object", "properties": {"verdicts": {"type": "array", "items": {
    "type": "object", "properties": {"id": {"type": "string"}, "a_quote_says": {"type": "boolean"},
                                     "b_ossetian": {"type": "boolean"}, "c_named": {"type": "boolean"}, "reason": {"type": "string"}},
    "required": ["id", "a_quote_says", "b_ossetian", "c_named", "reason"], "additionalProperties": False}}},
    "required": ["verdicts"], "additionalProperties": False}


def drafts():
    names = {f["id"]: f["name"] for f in rest("families?select=id,name&order=id")}
    rows = rest("lineage_claims?select=id,relation,quote,page,source_document_id,source_page_index,subject_family_id,subject_name,object_family_id,object_name"
                "&status=eq.draft&reason=like." + urllib.parse.quote("пакетный разбор 8.12.2026*") + "&order=id")
    slug_of = {b["id"]: s for s, b in BOOKS.items()}
    pages = {}
    out = []
    for r in rows:
        slug = slug_of[r["source_document_id"]]
        if slug not in pages: pages[slug] = {p["page_index"]: cnorm(p["content"]) for p in book_pages(slug)}
        text = pages[slug].get(r["source_page_index"], "") + " " + pages[slug].get(r["source_page_index"] + 1, "")
        at = text.find(r["quote"])
        ctx = text[max(0, at - 500): at + len(r["quote"]) + 300] if at >= 0 else text[:1200]
        s = names.get(r["subject_family_id"]) or r["subject_name"]; o = names.get(r["object_family_id"]) or r["object_name"]
        out.append({**r, "slug": slug, "s": s, "o": o, "ctx": ctx})
    return out


def requests_(ds):
    reqs = []
    for i in range(0, len(ds), PER_REQUEST):
        part = ds[i:i + PER_REQUEST]
        body = "\n\n".join(
            f"### id: {d['id']}\nКнига: {BOOKS[d['slug']]['short']}, с. {d['page']}\nСвязь: «{d['s']}» — {d['relation']} ({REL[d['relation']]}) — «{d['o']}»\n"
            f"Цитата: «{d['quote']}»\nОкружающий текст: …{d['ctx']}…" for d in part)
        reqs.append({"custom_id": f"r{i // PER_REQUEST:04d}", "params": {
            "model": MODEL, "max_tokens": MAX_TOKENS,
            "system": [{"type": "text", "text": SYSTEM, "cache_control": {"type": "ephemeral"}}],
            "messages": [{"role": "user", "content": body}],
            "output_config": {"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}}}})
    return reqs


def plan(client):
    ds = drafts(); reqs = requests_(ds)
    sample = reqs[: min(5, len(reqs))]
    tin = sum(client.messages.count_tokens(model=MODEL, system=r["params"]["system"], messages=r["params"]["messages"]).input_tokens for r in sample)
    tin = tin / len(sample) * len(reqs)
    exp = tin * PRICE_IN / 1e6 + len(ds) * 80 * PRICE_OUT / 1e6
    worst = tin * PRICE_IN / 1e6 + len(reqs) * MAX_TOKENS * PRICE_OUT / 1e6
    OUT.mkdir(parents=True, exist_ok=True)
    json.dump(ds, open(OUT / "drafts.json", "w"), ensure_ascii=False, indent=1)
    print(f"черновиков {len(ds)}, запросов {len(reqs)}, входных ≈{tin:,.0f}; ожидаемо ${exp:.2f}, худший случай ${worst:.2f}, предел ${LIMIT}")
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
    u = {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0}; verdicts, errors = {}, []
    for r in client.messages.batches.results(bid):
        if r.result.type != "succeeded": errors.append(r.custom_id); continue
        m = r.result.message
        u["input"] += m.usage.input_tokens; u["output"] += m.usage.output_tokens
        u["cache_read"] += m.usage.cache_read_input_tokens or 0; u["cache_write"] += m.usage.cache_creation_input_tokens or 0
        text = next((x.text for x in m.content if x.type == "text"), "")
        try:
            for v in json.loads(text)["verdicts"]: verdicts[v["id"]] = v
        except (json.JSONDecodeError, KeyError): errors.append(r.custom_id)
    cost = (u["input"] * PRICE_IN + u["output"] * PRICE_OUT + u["cache_read"] * PRICE_CACHE_READ + u["cache_write"] * PRICE_CACHE_WRITE) / 1e6
    json.dump({"usage": u, "cost": cost, "errors": errors, "verdicts": verdicts}, open(OUT / "results.json", "w"), ensure_ascii=False, indent=1)
    ok = sum(v["a_quote_says"] and v["b_ossetian"] and v["c_named"] for v in verdicts.values())
    print(f"ответов {len(verdicts)}, прошли все три {ok}, ошибок запросов {len(errors)}; стоимость ${cost:.2f}")


if __name__ == "__main__":
    {"plan": plan, "submit": submit, "fetch": fetch}[sys.argv[1]](anthropic.Anthropic())
