"""Проба пакетного режима (Message Batches API, Claude Sonnet 5.5) на Марзоеве «Фамилии Осетии», вып. 4.
Кусок = статья (по оглавлению) + предисловие. Модель выписывает связи родословной и родовые сёла
с дословными цитатами; в базу ничего не пишется, результат в data/razbor/batch-v4/.

Ключ только из Связки ключей, в файлы и вывод не попадает:
  ANTHROPIC_API_KEY="$(security find-generic-password -s anthropic-api-ironkarta -w)" python scripts/razbor/batch_marzoev.py plan
  … submit      (отправит, только если худший случай ≤ LIMIT)
  … fetch       (заберёт результаты, посчитает фактическую стоимость)
"""
import json, sys, time
from pathlib import Path

import anthropic

sys.path.insert(0, str(Path(__file__).parent))
from marzoev import articles, load  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data/razbor/batch-v4"
SLUG = "marzoev-familii-osetii-4-2024"
MODEL = "claude-sonnet-5-5"
MAX_TOKENS = 12000
EFFORT = "medium"
PRICE_IN, PRICE_OUT, PRICE_CACHE_READ, PRICE_CACHE_WRITE = 1.0, 5.0, 0.05, 1.25   # $ за 1 млн токенов, пакетный режим (половина обычной цены)
LIMIT = 5.0

SYSTEM = """Ты разбираешь одну статью из книги: Марзоев И. Т. (сост.) «Фамилии Осетии. Вып. 4. Сборник сведений о фамилиях Цимитинского общества Северной Осетии в документах и материалах XIX в.» (Владикавказ: СОИГСИ, 2024). Книга публикует архивные документы XIX века (прошения, родословные росписи, семейные списки) и тексты составителя. Это источник для сайта Иронкарта о родословных осетинских фамилий.

Текст дан постранично: перед каждой страницей строка «=== с. N ===», N это печатный номер страницы. Текст получен из PDF: таблицы и родословные схемы могут быть перемешаны, переносы слов разорваны.

Выпиши только то, что текст прямо говорит:

1. claims: связи родословной.
   - relation "descends_from": фамилия или предок происходит от предка (сын, потомок, родоначальник). «Фамилия X от предка Y» / «Y родоначальник фамилии X»: subject {type:"family", name:"X"}, object {type:"ancestor", name:"Y"}. «Калог сын Цимити»: subject {type:"ancestor", name:"Калог"}, object {type:"ancestor", name:"Цимити"}.
   - "branched_from": фамилия Б выделилась из фамилии А (subject Б, object А).
   - "sibling_of": предки-братья, прямо названные братьями.
   - "related_unspecified": фамилии названы родственными без уточнения.
   Предков выписывай только до основателя фамилии (того, по чьему имени фамилия названа) включительно, плюс его братьев. Потомков после основателя фамилии, живших в XIX веке, НЕ выписывай: это частные люди из документов.
   Родословные схемы без связного текста (столбики имён) не используй: связь только из фразы, где она сказана словами.
2. villages: где жили люди фамилии статьи (аул, селение) по документу: village (именительный падеж, как в тексте), family, note (например «житель аула по прошению 1859 г.»).
3. spornoe: строки о разночтениях, сомнительном распознавании, фамилиях с двумя написаниями, о том, что требует решения редактора.

Правила:
- quote: дословный отрывок из текста одной страницы, вырезанный как есть, 1–2 предложения, не больше 300 знаков, без правки орфографии. Если в отрывке перенос слова, перепиши его как в тексте. Ничего не досочиняй и не пересказывай в цитате.
- printed_page: номер страницы, на которой стоит цитата.
- Имена предков и названия пиши как в источнике, не правь на слух и не склоняй к другой форме, кроме именительного падежа.
- kind: "текст составителя" (предисловие, комментарии Марзоева) или "документ XIX в." (прошение, родословная роспись и т. п.: это версия заявителя, не установленный факт).
- Ничего не выдумывай. Нет связей, верни пустые списки."""

SCHEMA = {
    "type": "object",
    "properties": {
        "claims": {"type": "array", "items": {
            "type": "object",
            "properties": {
                "relation": {"type": "string", "enum": ["descends_from", "branched_from", "sibling_of", "related_unspecified"]},
                "subject": {"type": "object", "properties": {"type": {"type": "string", "enum": ["family", "ancestor"]}, "name": {"type": "string"}},
                            "required": ["type", "name"], "additionalProperties": False},
                "object": {"type": "object", "properties": {"type": {"type": "string", "enum": ["family", "ancestor"]}, "name": {"type": "string"}},
                           "required": ["type", "name"], "additionalProperties": False},
                "printed_page": {"type": "integer"},
                "quote": {"type": "string"},
                "kind": {"type": "string", "enum": ["текст составителя", "документ XIX в."]},
            },
            "required": ["relation", "subject", "object", "printed_page", "quote", "kind"], "additionalProperties": False}},
        "villages": {"type": "array", "items": {
            "type": "object",
            "properties": {"village": {"type": "string"}, "family": {"type": "string"}, "note": {"type": "string"},
                           "printed_page": {"type": "integer"}, "quote": {"type": "string"},
                           "kind": {"type": "string", "enum": ["текст составителя", "документ XIX в."]}},
            "required": ["village", "family", "note", "printed_page", "quote", "kind"], "additionalProperties": False}},
        "spornoe": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["claims", "villages", "spornoe"], "additionalProperties": False,
}


def chunks():
    pages = load(SLUG)
    byp = {int(p["printed_page"]): p for p in pages if p["printed_page"].isdigit()}
    arts, _ = articles(pages)
    res = [("predislovie", "Предисловие", 3, arts[0][0] - 1)]
    for i, (start, titles) in enumerate(arts):
        end = arts[i + 1][0] - 1 if i + 1 < len(arts) else 496
        res.append((f"a{start:03d}", " / ".join(titles), start, end))
    out = []
    for cid, title, a, b in res:
        text = "\n\n".join(f"=== с. {n} ===\n{byp[n]['content']}" for n in range(a, b + 1) if n in byp)
        out.append({"custom_id": cid, "title": title, "pages": f"{a}–{b}",
                    "user": f"Статья: «{title}», с. {a}–{b}.\n\n{text}"})
    return out


def params(c):
    return {"model": MODEL, "max_tokens": MAX_TOKENS,
            "system": [{"type": "text", "text": SYSTEM, "cache_control": {"type": "ephemeral"}}],
            "messages": [{"role": "user", "content": c["user"]}],
            "output_config": {"effort": EFFORT, "format": {"type": "json_schema", "schema": SCHEMA}}}


def plan(client):
    cs = chunks(); tin = 0
    for c in cs:
        p = params(c)
        n = client.messages.count_tokens(model=MODEL, system=p["system"], messages=p["messages"]).input_tokens
        c["input_tokens"] = n; tin += n
    n = len(cs)
    worst = tin * PRICE_IN / 1e6 + n * MAX_TOKENS * PRICE_OUT / 1e6
    exp = {k: tin * PRICE_IN / 1e6 + n * o * PRICE_OUT / 1e6 for k, o in (("1500", 1500), ("3000", 3000), ("5000", 5000))}
    OUT.mkdir(parents=True, exist_ok=True)
    json.dump({"n": n, "input_tokens": tin, "worst": worst, "expected": exp,
               "chunks": [{k: c[k] for k in ("custom_id", "title", "pages", "input_tokens")} for c in cs]},
              open(OUT / "plan.json", "w"), ensure_ascii=False, indent=1)
    print(f"запросов {n}, входных токенов {tin:,} (без кэша: ${tin * PRICE_IN / 1e6:.2f})")
    print("ожидаемо при 1500 / 3000 / 5000 выходных токенов на запрос: " + " / ".join(f"${v:.2f}" for v in exp.values()))
    print(f"худший случай (все запросы до max_tokens={MAX_TOKENS}): ${worst:.2f}; предел ${LIMIT:.2f}")
    return cs, worst


def submit(client):
    cs, worst = plan(client)
    if worst > LIMIT:
        raise SystemExit(f"худший случай ${worst:.2f} > ${LIMIT}: не отправляю")
    b = client.messages.batches.create(requests=[{"custom_id": c["custom_id"], "params": params(c)} for c in cs])
    (OUT / "batch_id").write_text(b.id)
    print("отправлено, batch", b.id, b.processing_status)


def fetch(client):
    bid = (OUT / "batch_id").read_text().strip()
    b = client.messages.batches.retrieve(bid)
    print("статус", b.processing_status, dict(b.request_counts))
    if b.processing_status != "ended":
        return
    res, u = {}, {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0}
    for r in client.messages.batches.results(bid):
        if r.result.type != "succeeded":
            res[r.custom_id] = {"error": r.result.type}; continue
        m = r.result.message
        u["input"] += m.usage.input_tokens; u["output"] += m.usage.output_tokens
        u["cache_read"] += m.usage.cache_read_input_tokens or 0; u["cache_write"] += m.usage.cache_creation_input_tokens or 0
        text = next((x.text for x in m.content if x.type == "text"), "")
        try:
            res[r.custom_id] = {"stop": m.stop_reason, **json.loads(text)}
        except json.JSONDecodeError:
            res[r.custom_id] = {"stop": m.stop_reason, "error": "не JSON", "raw": text[:2000]}
    cost = (u["input"] * PRICE_IN + u["output"] * PRICE_OUT + u["cache_read"] * PRICE_CACHE_READ + u["cache_write"] * PRICE_CACHE_WRITE) / 1e6
    json.dump({"usage": u, "cost": cost, "results": res}, open(OUT / "results.json", "w"), ensure_ascii=False, indent=1)
    print("токены", u, f"стоимость ${cost:.2f}")


if __name__ == "__main__":
    client = anthropic.Anthropic()
    {"plan": plan, "submit": submit, "fetch": fetch}[sys.argv[1]](client)
