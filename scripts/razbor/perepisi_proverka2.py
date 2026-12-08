"""Второй проход ИИ по карточкам фамилий из переписей (решение владельца 8.12.2026, вечер, п. 7).

Каждая карточка из data/razbor/batch-all/perepisi/proverka.json (цитата уже найдена на странице кодом)
проверяется другой моделью по четырём вопросам:
 а) пересказ (title + summary) говорит только то, что есть в цитате и на странице, без догадок;
 б) карточка о той же фамилии, на чьей странице она будет;
 в) нет частных живых людей, имён людей из переписей, суда и преступлений;
 г) легенда не подана как документированный факт.
Прошли все четыре — карточка идёт на сайт после сверки 30 случайных со сканом.

  ANTHROPIC_API_KEY=… python3 scripts/razbor/perepisi_proverka2.py plan|submit|fetch
"""
import json, sys
from pathlib import Path

import anthropic

sys.path.insert(0, str(Path(__file__).parent))
from batch_all import MODEL, PRICE_IN, PRICE_OUT, PRICE_CACHE_READ, PRICE_CACHE_WRITE, OUT as ALL  # noqa: E402
import perepisi_kartochki as k  # noqa: E402

OUT = ALL / "perepisi"
P2 = OUT / "proverka2"
LIMIT = 1.0
SCHEMA = {"type": "object", "additionalProperties": False, "required": ["a", "b", "v", "g", "reason"],
          "properties": {"a": {"type": "boolean"}, "b": {"type": "boolean"}, "v": {"type": "boolean"}, "g": {"type": "boolean"}, "reason": {"type": "string"}}}
MAX_TOKENS = 1500

SYSTEM = """Ты проверяешь карточки для справочника осетинских фамилий. Другая модель выписала карточку из книги: заголовок, пересказ и дословную цитату. Тебе дан текст страницы.
Ответь на четыре вопроса:
а) Пересказ и заголовок говорят только то, что есть в цитате или прямо на этой странице, без догадок и добавлений?
б) Карточка о названной фамилии (а не о другой фамилии со страницы)?
в) В карточке нет частных живых людей, имён людей из переписей (посемейных списков), упоминаний суда, преступлений, репрессий?
г) Предание или легенда не поданы как документированный факт?
Ответь только JSON: {"a": true|false, "b": true|false, "v": true|false, "g": true|false, "reason": "кратко, если хоть один false"}"""


def requests_():
    C = json.load(open(OUT / "proverka.json"))["ok"]
    reqs, cache = [], {}
    for n, c in enumerate(C):
        P = cache.setdefault(c["slug"], k.pages(c["slug"]))
        pg = c["printed_page"].strip()
        text = P.get(pg, "") + ("\n" + P.get(str(int(pg) + 1), "") if pg.isdigit() else "")
        body = (f"Фамилия: {c['family']}\nКнига: {c['book']}, с. {pg}\nТип карточки: {c['type']}\n"
                f"Заголовок: {c['title']}\nПересказ: {c['summary']}\nЦитата: {c['quote']}\n\nТекст страницы:\n{text[:4000]}")
        reqs.append({"custom_id": f"c{n}", "params": {"model": MODEL, "max_tokens": MAX_TOKENS,
                     "system": [{"type": "text", "text": SYSTEM, "cache_control": {"type": "ephemeral"}}],
                     "messages": [{"role": "user", "content": body}],
                     "output_config": {"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}}}})
    return reqs


def plan(client):
    reqs = requests_()
    s = reqs[:4]
    tin = sum(client.messages.count_tokens(model=MODEL, system=r["params"]["system"], messages=r["params"]["messages"]).input_tokens for r in s) / len(s) * len(reqs)
    exp = tin * PRICE_IN / 1e6 + len(reqs) * 80 * PRICE_OUT / 1e6
    print(f"запросов {len(reqs)}, входных ≈{tin:,.0f}; ожидаемо ${exp:.2f}, предел ${LIMIT}")
    return reqs, exp


def submit(client, retry=False):
    P2.mkdir(parents=True, exist_ok=True)
    reqs, exp = plan(client)
    if retry:
        bad = set(json.load(open(P2 / "results.json"))["errors"])
        reqs = [r for r in reqs if r["custom_id"] in bad]; exp = exp * len(reqs) / 192
        print("повтор", len(reqs), f"≈${exp:.2f}")
    if exp * 1.5 > LIMIT: raise SystemExit("ожидаемая стоимость ×1,5 выше предела: не отправляю")
    b = client.messages.batches.create(requests=reqs)
    (P2 / ("batch_id_retry" if retry else "batch_id")).write_text(b.id); print("отправлено", b.id)


def fetch(client, retry=False):
    bid = (P2 / ("batch_id_retry" if retry else "batch_id")).read_text().strip()
    b = client.messages.batches.retrieve(bid)
    print("статус", b.processing_status, dict(b.request_counts))
    if b.processing_status != "ended": return
    u = {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0}; got, errors = {}, []
    for r in client.messages.batches.results(bid):
        if r.result.type != "succeeded": errors.append(r.custom_id); continue
        m = r.result.message
        u["input"] += m.usage.input_tokens; u["output"] += m.usage.output_tokens
        u["cache_read"] += m.usage.cache_read_input_tokens or 0; u["cache_write"] += m.usage.cache_creation_input_tokens or 0
        t = next((x.text for x in m.content if x.type == "text"), "")
        try: got[r.custom_id] = json.loads(t[t.index("{"):t.rindex("}") + 1])
        except Exception: errors.append(r.custom_id)
    cost = (u["input"] * PRICE_IN + u["output"] * PRICE_OUT + u["cache_read"] * PRICE_CACHE_READ + u["cache_write"] * PRICE_CACHE_WRITE) / 1e6
    if retry:
        old = json.load(open(P2 / "results.json"))
        got = {**old["verdicts"], **got}; cost += old["cost"]
        errors = [e for e in old["errors"] if e not in got]
    json.dump({"usage": u, "cost": cost, "errors": errors, "verdicts": got}, open(P2 / "results.json", "w"), ensure_ascii=False, indent=1)
    ok = sum(all(v.get(x) for x in "abvg") for v in got.values())
    print(f"ответов {len(got)}, прошли все четыре {ok}, ошибок {len(errors)}; стоимость ${cost:.2f}")


if __name__ == "__main__":
    c = anthropic.Anthropic()
    {"plan": lambda: plan(c), "submit": lambda: submit(c), "fetch": lambda: fetch(c),
     "retry": lambda: submit(c, True), "fetch-retry": lambda: fetch(c, True)}[sys.argv[1]]()
