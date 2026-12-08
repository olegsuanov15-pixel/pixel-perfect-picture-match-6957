"""Сверка цитат из книг-сканов (OCR) с изображением страницы (Message Batches API, Claude Sonnet 5.5).
Сейчас: «Тагаурские князья» (Марзоев И.-Б., 2018) — отложенные черновики пакетного разбора, прошедшие второй проход.
Правило (pravila, п. 1): цитата из книги-скана идёт на сайт только после сверки со сканом.

Один запрос = страница цитаты и следующая (изображения) + все цитаты с этой страницы.
Модель отвечает: совпадает ли цитата с напечатанным буква в букву (переносы и пробелы не в счёт) и как читается текст на скане.

  ANTHROPIC_API_KEY=… SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… python scripts/razbor/batch_skan.py plan|submit|fetch
Результат: data/razbor/batch-all/skan/results.json (id черновика → совпало / как на скане).
"""
import base64, json, subprocess, sys
from collections import defaultdict
from pathlib import Path

import anthropic

sys.path.insert(0, str(Path(__file__).parent))
from batch_all import BOOKS, MODEL, PRICE_IN, PRICE_OUT, PRICE_CACHE_READ, PRICE_CACHE_WRITE, OUT as ALL, ROOT  # noqa: E402

OUT = ALL / "skan"
SLUG = "marzoev-tagaurskie-knyazya-2018"
LIMIT = 1.0
MAX_TOKENS = 3000
SYSTEM = """Ты сверяешь цитаты с изображением печатной страницы книги. Цитаты получены распознаванием (OCR) и могут содержать ошибки: перепутанные буквы, «æ», пропуски, лишние символы.
Для каждой цитаты:
match: true, только если цитата совпадает с напечатанным текстом буква в букву. Не в счёт только перенос слова по строкам и пробелы. Любая другая разница (буква, знак, слово) — false.
scan_text: тот же отрывок так, как он напечатан на изображении (точно, с исправлением ошибок распознавания).
note: если false — коротко, в чём разница; иначе пустая строка.
Отрывок может продолжаться на второй странице. Если отрывка нет ни на одном изображении — match false, scan_text пустой, note «на изображении нет».
Отвечай по каждому id."""
SCHEMA = {"type": "object", "properties": {"checks": {"type": "array", "items": {"type": "object", "properties": {
    "id": {"type": "string"}, "match": {"type": "boolean"}, "scan_text": {"type": "string"}, "note": {"type": "string"}},
    "required": ["id", "match", "scan_text", "note"], "additionalProperties": False}}}, "required": ["checks"], "additionalProperties": False}


def held():
    P = json.load(open(ALL / "odobrenie.json"))
    drafts = json.load(open(ALL / "proverka2" / "drafts.json"))
    doc = BOOKS[SLUG]["id"]
    keys = {(x["quote"], x["page"], x["relation"]) for x in P["hold"] if "Тагаур" in x["why"]}
    return [d for d in drafts if d["source_document_id"] == doc and (d["quote"], d["page"], d["relation"]) in keys]


def image(idx):
    OUT.mkdir(parents=True, exist_ok=True)
    f = OUT / f"p{idx}"
    if not Path(f"{f}.jpg").exists():
        subprocess.run(["pdftoppm", "-r", "130", "-gray", "-jpeg", "-f", str(idx + 1), "-l", str(idx + 1), "-singlefile",
                        str(ROOT / "sources-library" / SLUG / "book.pdf"), str(f)], check=True)
    return base64.b64encode(Path(f"{f}.jpg").read_bytes()).decode()


def requests_():
    by = defaultdict(list)
    for d in held(): by[d["source_page_index"]].append(d)
    reqs = []
    for idx, ds in sorted(by.items()):
        content = [{"type": "text", "text": f"Изображение 1: страница (печатная {ds[0]['page']})."},
                   {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": image(idx)}},
                   {"type": "text", "text": "Изображение 2: следующая страница."},
                   {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": image(idx + 1)}},
                   {"type": "text", "text": "\n\n".join(f"id: {d['id']}\nЦитата: «{d['quote']}»" for d in {d["quote"]: d for d in ds}.values())}]
        reqs.append({"custom_id": f"p{idx}", "params": {"model": MODEL, "max_tokens": MAX_TOKENS,
                     "system": [{"type": "text", "text": SYSTEM, "cache_control": {"type": "ephemeral"}}],
                     "messages": [{"role": "user", "content": content}],
                     "output_config": {"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}}}})
    return reqs


def plan(client):
    reqs = requests_()
    s = reqs[:3]
    tin = sum(client.messages.count_tokens(model=MODEL, system=r["params"]["system"], messages=r["params"]["messages"]).input_tokens for r in s) / len(s) * len(reqs)
    exp = tin * PRICE_IN / 1e6 + len(reqs) * 600 * PRICE_OUT / 1e6
    worst = tin * PRICE_IN / 1e6 + len(reqs) * MAX_TOKENS * PRICE_OUT / 1e6
    print(f"черновиков {len(held())}, запросов {len(reqs)}, входных ≈{tin:,.0f}; ожидаемо ${exp:.2f}, худший ${worst:.2f}, предел ${LIMIT}")
    return reqs, exp, worst


def submit(client):
    reqs, exp, worst = plan(client)
    if exp * 1.5 > LIMIT: raise SystemExit("ожидаемая стоимость ×1,5 выше предела: не отправляю")
    b = client.messages.batches.create(requests=reqs)
    (OUT / "batch_id").write_text(b.id); print("отправлено", b.id)


def fetch(client):
    bid = (OUT / "batch_id").read_text().strip()
    b = client.messages.batches.retrieve(bid)
    print("статус", b.processing_status, dict(b.request_counts))
    if b.processing_status != "ended": return
    u = {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0}; checks, errors = {}, []
    for r in client.messages.batches.results(bid):
        if r.result.type != "succeeded": errors.append(r.custom_id); continue
        m = r.result.message
        u["input"] += m.usage.input_tokens; u["output"] += m.usage.output_tokens
        u["cache_read"] += m.usage.cache_read_input_tokens or 0; u["cache_write"] += m.usage.cache_creation_input_tokens or 0
        try:
            for c in json.loads(next(x.text for x in m.content if x.type == "text"))["checks"]: checks[c["id"]] = c
        except Exception: errors.append(r.custom_id)
    # повторы той же цитаты получают ответ первой
    ds = held(); first = {}
    for d in ds:
        if d["id"] in checks: first.setdefault(d["quote"], checks[d["id"]])
    for d in ds:
        if d["id"] not in checks and d["quote"] in first: checks[d["id"]] = {**first[d["quote"]], "id": d["id"]}
    cost = (u["input"] * PRICE_IN + u["output"] * PRICE_OUT + u["cache_read"] * PRICE_CACHE_READ + u["cache_write"] * PRICE_CACHE_WRITE) / 1e6
    json.dump({"usage": u, "cost": cost, "errors": errors, "checks": checks}, open(OUT / "results.json", "w"), ensure_ascii=False, indent=1)
    print(f"ответов {len(checks)} из {len(ds)}, совпало {sum(c['match'] for c in checks.values())}, ошибок запросов {len(errors)}; стоимость ${cost:.2f}")


if __name__ == "__main__":
    {"plan": plan, "submit": submit, "fetch": fetch}[sys.argv[1]](anthropic.Anthropic())
