"""Карточки для фамилий из переписей со своей статьёй (очередь владельца, п. 7, 8.12.2026).

Каждая фамилия из data/razbor/perepisi-familii.json («create») получает черновик 1–3 карточек из своей статьи
(Гутнов 2012 и/или Марзоев «Фамилии Осетии») через Message Batches API. Модель пересказывает только то, что
в статье, и даёт дословную цитату; код проверяет цитату на странице. Карточка без найденной цитаты не пишется.
Перепись даёт одну карточку кодом (сёла и дворы, без имён людей).

  ANTHROPIC_API_KEY=… python scripts/razbor/perepisi_kartochki.py plan|submit|fetch
Результат: data/razbor/batch-all/perepisi/{batch_id,results.json}. В базу не пишет (это делает write).
"""
import json, re, sys
from pathlib import Path

import anthropic

sys.path.insert(0, str(Path(__file__).parent))
from batch_all import BOOKS, MODEL, PRICE_IN, PRICE_OUT, PRICE_CACHE_READ, PRICE_CACHE_WRITE, OUT as ALL, ROOT  # noqa: E402

OUT = ALL / "perepisi"
LIMIT = 1.0
MAX_TOKENS = 2500
GUT = "gutnov-osetinskie-familii-2012"
MARZ = {str(v): f"marzoev-familii-osetii-{v}-{y}" for v, y in ((1, 2023), (2, 2023), (3, 2023), (4, 2024), (5, 2025), (6, 2025))}
HEAD = re.compile(r"(?m)^\s*([А-ЯЁ]{3,}(?:[- ][А-ЯЁ]{3,})?)\s*\(")
SYSTEM = """Ты редактор справочника осетинских фамилий. Тебе дают статью об одной фамилии из книги (текст распознан, номера страниц в строках «=== с. N ===»).
Сделай 1–3 карточки только из того, что написано в статье. Ничего не добавляй от себя.
Карточка: type — одно из origin (происхождение фамилии, предок, откуда пришли), legend (предание: если в тексте «по преданию», «говорят»), village (родовое село, переселения), document (документ XIX века, роспись, прошение);
title — короткий заголовок без имени автора книги («Происхождение фамилии», «Переселение в Дигорию»);
summary — 1–3 предложения простым русским языком, без длинного тире «—», предание называй преданием, версию версией, не выдавай за факт;
quote — дословный отрывок из статьи (одно-два предложения, до 300 знаков), на котором стоит summary; переписывай буква в букву, как в тексте;
printed_page — номер страницы цитаты.
Не пиши о живых людях и о частных лицах. Не пиши имён из переписей и списков дворов. Если в статье нет сведений о происхождении, сёлах или документах, верни пустой список."""
SCHEMA = {"type": "object", "properties": {"cards": {"type": "array", "items": {"type": "object", "properties": {
    "type": {"type": "string", "enum": ["origin", "legend", "village", "document"]}, "title": {"type": "string"},
    "summary": {"type": "string"}, "quote": {"type": "string"}, "printed_page": {"type": "string"}},
    "required": ["type", "title", "summary", "quote", "printed_page"], "additionalProperties": False}}},
    "required": ["cards"], "additionalProperties": False}


def pages(slug):
    return {str(p.get("printed_page") or p["page_index"] + 1): p["content"] for p in map(json.loads, open(ROOT / "sources-library" / slug / "pages.jsonl"))}


def gutnov_article(name, start, P):
    up = name.upper()
    text, out = "", []
    for n in range(start, start + 4):
        c = P.get(str(n), "")
        if not text:
            i = c.find(up)
            if i < 0: continue
            c = c[i:]
        else:
            m = HEAD.search(c)
            if m: out.append(f"=== с. {n} ===\n{c[:m.start()]}"); break
        if text:
            out.append(f"=== с. {n} ===\n{c}")
        else:
            m = HEAD.search(c, len(up) + 2)
            out.append(f"=== с. {n} ===\n{c[:m.start()] if m else c}")
            text = "x"
            if m: break
    return "\n".join(out)[:9000]


def marzoev_article(vol, rng, P):
    a = int(re.split(r"[–-]", rng)[0]); b = int(re.split(r"[–-]", rng)[-1])
    return "\n".join(f"=== с. {n} ===\n{P.get(str(n), '')}" for n in range(a, min(b, a + 3) + 1))[:9000]


def items():
    F = json.load(open(ROOT / "data/razbor/perepisi-familii.json"))["create"]
    G = pages(GUT); cache = {}
    res = []
    for f in F:
        parts = []
        if f["gutnov_pages"]:
            t = gutnov_article(f["name"], f["gutnov_pages"][0], G)
            if t: parts.append((BOOKS[GUT]["short"], GUT, t))
        for m in f["marzoev"][:1]:
            s = MARZ[m["vol"]]; cache.setdefault(s, pages(s))
            parts.append((BOOKS[s]["short"] if s in BOOKS else s, s, marzoev_article(m["vol"], m["pages"], cache[s])))
        res.append({"name": f["name"], "parts": parts})
    return res


def requests_():
    reqs = []
    for i, it in enumerate(items()):
        for j, (short, slug, text) in enumerate(it["parts"]):
            reqs.append({"custom_id": f"f{i}-{j}", "params": {"model": MODEL, "max_tokens": MAX_TOKENS,
                "system": [{"type": "text", "text": SYSTEM, "cache_control": {"type": "ephemeral"}}],
                "messages": [{"role": "user", "content": f"Фамилия: {it['name']}\nКнига: {short}\n\n{text}"}],
                "output_config": {"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}}}})
    return reqs


def plan(client):
    reqs = requests_()
    s = reqs[:4]
    tin = sum(client.messages.count_tokens(model=MODEL, system=r["params"]["system"], messages=r["params"]["messages"]).input_tokens for r in s) / len(s) * len(reqs)
    exp = tin * PRICE_IN / 1e6 + len(reqs) * 500 * PRICE_OUT / 1e6
    worst = tin * PRICE_IN / 1e6 + len(reqs) * MAX_TOKENS * PRICE_OUT / 1e6
    print(f"запросов {len(reqs)}, входных ≈{tin:,.0f}; ожидаемо ${exp:.2f}, худший ${worst:.2f}, предел ${LIMIT}")
    return reqs, exp, worst


def submit(client):
    OUT.mkdir(parents=True, exist_ok=True)
    reqs, exp, worst = plan(client)
    if exp * 1.5 > LIMIT: raise SystemExit("ожидаемая стоимость ×1,5 выше предела: не отправляю")
    json.dump({r["custom_id"]: r["params"]["messages"][0]["content"][:200] for r in reqs}, open(OUT / "requests.json", "w"), ensure_ascii=False, indent=1)
    b = client.messages.batches.create(requests=reqs)
    (OUT / "batch_id").write_text(b.id); print("отправлено", b.id)


def fetch(client):
    bid = (OUT / "batch_id").read_text().strip()
    b = client.messages.batches.retrieve(bid)
    print("статус", b.processing_status, dict(b.request_counts))
    if b.processing_status != "ended": return
    u = {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0}; got, errors = {}, []
    for r in client.messages.batches.results(bid):
        if r.result.type != "succeeded": errors.append(r.custom_id); continue
        m = r.result.message
        u["input"] += m.usage.input_tokens; u["output"] += m.usage.output_tokens
        u["cache_read"] += m.usage.cache_read_input_tokens or 0; u["cache_write"] += m.usage.cache_creation_input_tokens or 0
        try: got[r.custom_id] = json.loads(next(x.text for x in m.content if x.type == "text"))["cards"]
        except Exception: errors.append(r.custom_id)
    cost = (u["input"] * PRICE_IN + u["output"] * PRICE_OUT + u["cache_read"] * PRICE_CACHE_READ + u["cache_write"] * PRICE_CACHE_WRITE) / 1e6
    json.dump({"usage": u, "cost": cost, "errors": errors, "cards": got}, open(OUT / "results.json", "w"), ensure_ascii=False, indent=1)
    print(f"ответов {len(got)}, карточек {sum(map(len, got.values()))}, ошибок {len(errors)}; стоимость ${cost:.2f}")


if __name__ == "__main__":
    {"plan": plan, "submit": submit, "fetch": fetch}[sys.argv[1]](anthropic.Anthropic())
