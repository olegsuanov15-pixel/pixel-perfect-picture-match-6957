"""Карточки «О фамилии» для фамилий без опубликованных карточек (задача владельца 8.12.2026, п. 4).

Фамилии без карточки и пустые фамилии (нет родословной, сёл, карточек) читаются заново в тех книгах, где их
нашёл поиск по страницам (тот же поиск, что public.family_pages, точное совпадение): Гутнов 2012, «Века и люди»
1–2, Марзоев «Фамилии Осетии» 1–6, «Генеалогия народов Кавказа» VII–XII. Своя статья (заголовок фамилии на
странице) берётся целиком, иначе отрывки вокруг упоминания. Челехсаты только для пустых фамилий и только
известные представители (рамка книги). Переписи, Блиев, Цагаева, Тменов и OCR-книги сюда не идут.

Шаги:  plan · submit · fetch · check (цитата на странице кодом) · p2-submit · p2-fetch (второй проход ИИ,
вопросы а–г) · sverka30 (30 случайных со сканом) · zapis-plan · write
  ANTHROPIC_API_KEY=… SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… python3 scripts/razbor/o_familii.py <шаг>
Выход: data/razbor/batch-all/o-familii/. Предел всех расходов LIMIT.
"""
import json, os, random, re, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from batch_all import BOOKS, MODEL, PRICE_IN, PRICE_OUT, PRICE_CACHE_READ, PRICE_CACHE_WRITE, PEOPLE_RULES, OUT as ALL, ROOT  # noqa: E402
from perepisi_kartochki import pages, gutnov_article  # noqa: E402

OUT = ALL / "o-familii"
LIMIT = 3.0
MAX_TOKENS, MAX_CHARS = 3000, 5000
GUT = "gutnov-osetinskie-familii-2012"
CARD_BOOKS = [GUT, "gutnov-veka-i-lyudi-1-2001", "gutnov-veka-i-lyudi-2-2004"] + \
    [f"marzoev-familii-osetii-{n}" for n in ("1-2023", "2-2023", "3-2023", "4-2024", "5-2025", "6-2025")] + \
    [f"genealogiya-narodov-kavkaza-{n}" for n in ("7-2015", "8-2016", "9-2017", "10-2018", "11-2019", "12-2024")]
CHEL = "chelekhsaty-osetiya-i-osetiny-2009"
TYPE = {"origin": "version", "legend": "legend", "village": "village", "document": "document"}

SYSTEM = """Ты редактор справочника осетинских фамилий. Тебе дают отрывки из книг, где упомянута одна фамилия (текст распознан, номера страниц в строках «=== с. N ===»).
Сделай 0–3 карточки «О фамилии» только о ЭТОЙ фамилии и только из того, что написано в отрывках. Ничего не добавляй от себя.
Если фамилия только перечислена среди других (список фамилий села, участников, подписавших) и о ней самой ничего не сказано, верни пустой список.
Карточка: type — origin (происхождение фамилии, предок, откуда пришли), legend (предание: в тексте «по преданию», «говорят», «рассказывают»), village (родовое село, переселения), document (документ XIX века о фамилии: роспись, прошение, решение); событие в истории фамилии пиши как origin, если оно о самой фамилии;
title — короткий заголовок без имени автора книги («Происхождение фамилии», «Переселение на равнину»);
summary — 1–3 предложения простым русским языком, без длинного тире «—»; предание называй преданием, версию версией, не выдавай за факт; не шире цитаты;
quote — дословный отрывок (одно-два предложения, до 300 знаков), на котором стоит summary, буква в букву, как в тексте; в цитате должна быть названа сама фамилия или её предок;
book — название книги из строки «Книга: …» над отрывком; printed_page — номер страницы цитаты.
Не пиши о живых людях и о частных лицах, о судах и преступлениях. Не пиши имён из переписей и списков дворов. Не путай фамилию с похожей (другое написание — другая фамилия)."""
CARD = {"type": "object", "additionalProperties": False, "required": ["type", "title", "summary", "quote", "book", "printed_page"],
        "properties": {"type": {"type": "string", "enum": list(TYPE)}, "title": {"type": "string"}, "summary": {"type": "string"},
                       "quote": {"type": "string"}, "book": {"type": "string"}, "printed_page": {"type": "string"}}}
SCHEMA = {"type": "object", "additionalProperties": False, "required": ["cards"], "properties": {"cards": {"type": "array", "items": CARD}}}
PERSON = {"type": "object", "additionalProperties": False, "required": ["person", "years", "about", "printed_page", "quote"],
          "properties": {"person": {"type": "string"}, "years": {"type": "string"}, "about": {"type": "string"},
                         "printed_page": {"type": "string"}, "quote": {"type": "string"}}}
PSCHEMA = {"type": "object", "additionalProperties": False, "required": ["people"], "properties": {"people": {"type": "array", "items": PERSON}}}


def norm(t): return re.sub(r"\s+", " ", t.replace("ё", "е").replace("Ё", "Е")).strip()


def stems(f):
    out = set()
    for n in [f["name"]] + (f.get("aliases") or []):
        n = n.strip()
        if len(n) < 5: continue
        out.add(re.sub(r"(ы|и)$", "", n) if n.endswith(("вы", "ны")) else n[:-1] if n.endswith(("ы", "и")) else n)
    return out


_P, _I = {}, {}
def book(slug):
    if slug not in _P:
        rows = [json.loads(l) for l in open(ROOT / "sources-library" / slug / "pages.jsonl")]
        _P[slug] = {r["page_index"]: r for r in rows}
        _I[slug] = pages(slug)
    return _P[slug]


def label(r): return str(r.get("printed_page") or r["page_index"] + 1)


def windows(f, hits):
    """Текст для одной фамилии: своя статья целиком, иначе отрывки вокруг упоминаний."""
    S = stems(f)
    pat = re.compile("|".join(re.escape(s) + r"[а-яё]{0,4}" for s in S), re.I) if S else None
    up = norm(f["name"]).upper()
    own, other = [], []
    for slug in CARD_BOOKS:
        for pi in hits.get(slug, []):
            r = book(slug).get(pi)
            if not r: continue
            c = r["content"]
            if up in norm(c):          # заголовок статьи о фамилии
                if slug == GUT and label(r).isdigit():
                    t = gutnov_article(f["name"], int(label(r)), _I[slug])
                else:
                    t = "\n".join(f"=== с. {label(book(slug)[i])} ===\n{book(slug)[i]['content']}" for i in (pi, pi + 1) if i in book(slug))
                own.append((slug, t[:4500]))
                continue
            m = pat.search(c) if pat else None
            a = max(0, (m.start() if m else 0) - 700)
            other.append((slug, f"=== с. {label(r)} ===\n{c[a:a + 1500]}"))
    parts, size = [], 0
    for slug, t in own[:2] + other:
        if size + len(t) > MAX_CHARS: continue
        parts.append(f"Книга: {BOOKS[slug]['short']}\n{t}"); size += len(t)
        if len(parts) >= 4: break
    return parts


def items():
    base = json.load(open(OUT / "base.json"))
    hits = {}
    byid = {b["id"]: s for s, b in BOOKS.items()}
    for h in json.load(open(ROOT / "data/razbor/pustye/hits316.json")):
        hits.setdefault(h["f"], {})[byid.get(h["d"], "?")] = h["p"]
    res = []
    for f in base:
        if f["cards"]: continue
        H = hits.get(f["id"], {})
        parts = windows(f, H)
        chel = []
        if f["empty"] and H.get(CHEL):
            S = stems(f)
            pat = re.compile("|".join(re.escape(x) + r"[а-яё]{0,4}" for x in S), re.I) if S else None
            for pi in H[CHEL][:5]:
                r = book(CHEL).get(pi)
                if not r or not pat: continue
                for m in list(pat.finditer(r["content"]))[:2]:
                    a = max(0, m.start() - 500)
                    chel.append(f"=== с. {label(r)} ===\n{r['content'][a:a + 1100]}")
        res.append({**f, "parts": parts, "chel": chel})
    return res


def requests_():
    reqs = []
    for n, it in enumerate(items()):
        if it["parts"]:
            reqs.append({"custom_id": f"k{n}", "params": {"model": MODEL, "max_tokens": MAX_TOKENS,
                "system": [{"type": "text", "text": SYSTEM, "cache_control": {"type": "ephemeral"}}],
                "messages": [{"role": "user", "content": f"Фамилия: {it['name']}\n\n" + "\n\n".join(it["parts"])}],
                "output_config": {"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}}}})
        if it["chel"]:
            reqs.append({"custom_id": f"p{n}", "params": {"model": MODEL, "max_tokens": MAX_TOKENS,
                "system": [{"type": "text", "text": PEOPLE_RULES + "\nВыписывай только людей с фамилией, названной ниже.", "cache_control": {"type": "ephemeral"}}],
                "messages": [{"role": "user", "content": f"Фамилия: {it['name']}\nКнига: {BOOKS[CHEL]['short']}\n\n" + "\n\n".join(it["chel"])}],
                "output_config": {"effort": "low", "format": {"type": "json_schema", "schema": PSCHEMA}}}})
    return reqs


def spent():
    s = 0.0
    for p in (OUT / "results.json", OUT / "proverka2.json"):
        if p.exists(): s += json.load(open(p)).get("cost", 0)
    return s


def estimate(client, reqs, out_tokens):
    s = random.Random(1).sample(reqs, min(6, len(reqs)))
    tin = sum(client.messages.count_tokens(model=MODEL, system=r["params"]["system"], messages=r["params"]["messages"]).input_tokens for r in s) / len(s) * len(reqs)
    return tin, tin * PRICE_IN / 1e6 + len(reqs) * out_tokens * PRICE_OUT / 1e6


def plan(client):
    its = items()
    reqs = requests_()
    tin, exp = estimate(client, reqs, 450)
    print(f"фамилий {len(its)}: с текстом из книг {sum(bool(i['parts']) for i in its)}, без текста {sum(not i['parts'] for i in its)}; "
          f"пустых с Челехсаты {sum(bool(i['chel']) for i in its)}")
    print(f"запросов {len(reqs)}, входных ≈{tin:,.0f}; ожидаемо ${exp:.2f}; уже потрачено ${spent():.2f}; предел ${LIMIT}")
    json.dump([{k: v for k, v in i.items() if k not in ("parts", "chel")} | {"n_parts": len(i["parts"]), "n_chel": len(i["chel"])} for i in its],
              open(OUT / "items.json", "w"), ensure_ascii=False, indent=1)
    return reqs, exp


def run_batch(client, reqs, name):
    b = client.messages.batches.create(requests=reqs)
    (OUT / f"{name}_batch_id").write_text(b.id); print("отправлено", b.id)


def collect(client, name, key):
    bid = (OUT / f"{name}_batch_id").read_text().strip()
    b = client.messages.batches.retrieve(bid)
    print("статус", b.processing_status, dict(b.request_counts))
    if b.processing_status != "ended": return None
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
    return {"usage": u, "cost": cost, "errors": errors, key: got}


def submit(client):
    reqs, exp = plan(client)
    if spent() + exp * 1.5 > LIMIT: raise SystemExit("ожидаемая стоимость ×1,5 выше предела: не отправляю")
    run_batch(client, reqs, "kartochki")


def fetch(client):
    r = collect(client, "kartochki", "answers")
    if not r: return
    json.dump(r, open(OUT / "results.json", "w"), ensure_ascii=False, indent=1)
    a = r["answers"]
    print(f"ответов {len(a)}, карточек {sum(len(v.get('cards', [])) for v in a.values())}, людей {sum(len(v.get('people', [])) for v in a.values())}, "
          f"ошибок {len(r['errors'])}; стоимость ${r['cost']:.2f}")


# --- проверка цитаты кодом -------------------------------------------------------------------------------
def qnorm(t):
    t = re.sub(r"([а-яё])-\s+([а-яё])", r"\1\2", t.lower())
    t = t.replace("ё", "е").replace("ӕ", "ае").replace("æ", "ае")
    return re.sub(r"[^\w]+", " ", t).strip()


def find_page(slug, printed, quote):
    P = book(slug); q = qnorm(quote)
    if not q: return None
    cand = [r for r in P.values() if label(r) == str(printed).strip()]
    cand += [P[r["page_index"] + 1] for r in cand if r["page_index"] + 1 in P]
    for r in cand:
        if q in qnorm(r["content"]): return label(r)
    for r in cand:   # цитата через границу страниц
        nxt = P.get(r["page_index"] + 1)
        if nxt and q in qnorm(r["content"] + " " + nxt["content"]): return label(r)
    return None


def check():
    its = items(); R = json.load(open(OUT / "results.json"))["answers"]
    short = {b["short"]: s for s, b in BOOKS.items()}
    ok, bad = [], []
    for n, it in enumerate(its):
        for c in R.get(f"k{n}", {}).get("cards", []):
            slug = short.get(c["book"].strip()) or next((s for s in CARD_BOOKS if BOOKS[s]["short"][:25] in c["book"]), None)
            pg = find_page(slug, c["printed_page"], c["quote"]) if slug in CARD_BOOKS else None
            if not pg:   # название книги записано иначе: та же страница в книгах, где нашлась фамилия
                for s2 in CARD_BOOKS:
                    pg = find_page(s2, c["printed_page"], c["quote"])
                    if pg: slug = s2; break
            row = {**c, "family": it["name"], "family_id": it["id"], "slug": slug, "printed_page": pg or c["printed_page"]}
            (ok if pg else bad).append(row)
        for p in R.get(f"p{n}", {}).get("people", []):
            pg = find_page(CHEL, p["printed_page"], p["quote"]) or next((label(r) for r in book(CHEL).values() if qnorm(p["quote"]) and qnorm(p["quote"]) in qnorm(r["content"])), None)
            row = {**p, "family": it["name"], "family_id": it["id"], "slug": CHEL, "kind": "person", "printed_page": pg or p["printed_page"]}
            (ok if pg else bad).append(row)
    json.dump({"ok": ok, "bad": bad}, open(OUT / "proverka.json", "w"), ensure_ascii=False, indent=1)
    print(f"цитата найдена на странице: {len(ok)} (карточек {sum(x.get('kind') != 'person' for x in ok)}, людей {sum(x.get('kind') == 'person' for x in ok)}); "
          f"не найдена: {len(bad)}")


# --- второй проход ---------------------------------------------------------------------------------------
P2_SYSTEM = """Ты проверяешь карточки для справочника осетинских фамилий. Другая модель выписала из книги карточку: заголовок, пересказ и дословную цитату. Тебе дан текст страницы.
Ответь на четыре вопроса:
а) Пересказ и заголовок говорят только то, что есть в цитате или прямо на этой странице, без догадок и добавлений, не шире цитаты?
б) Карточка именно о названной фамилии (не о другой фамилии со страницы и не о похожем написании)?
в) В карточке нет частных живых людей, имён людей из переписей (посемейных списков), упоминаний суда, преступлений, репрессий?
г) Предание или легенда не поданы как документированный факт?
Ответь только JSON: {"a": true|false, "b": true|false, "v": true|false, "g": true|false, "reason": "кратко, если хоть один false"}"""
P2_PEOPLE = """Ты проверяешь блок «Известные представители фамилии». Другая модель выписала человека из книги Челехсаты «Осетия и осетины». Тебе дан текст страницы.
а) «about» говорит только то, что есть в цитате или на странице?
б) Человек носит названную фамилию?
в) Это историческое или публичное лицо, известное службой, званием, наукой, искусством, спортом, общественной деятельностью, и он назван не из-за суда или преступления?
г) Нет личных подробностей сверх того, за что человек известен?
Ответь только JSON: {"a": true|false, "b": true|false, "v": true|false, "g": true|false, "reason": "кратко, если хоть один false"}"""
P2_SCHEMA = {"type": "object", "additionalProperties": False, "required": ["a", "b", "v", "g", "reason"],
             "properties": {"a": {"type": "boolean"}, "b": {"type": "boolean"}, "v": {"type": "boolean"}, "g": {"type": "boolean"}, "reason": {"type": "string"}}}


def page_text(slug, printed):
    P = book(slug)
    r = next((r for r in P.values() if label(r) == str(printed)), None)
    if not r: return ""
    nxt = P.get(r["page_index"] + 1)
    return r["content"] + ("\n" + nxt["content"] if nxt else "")


def p2_requests():
    C = json.load(open(OUT / "proverka.json"))["ok"]; reqs = []
    for n, c in enumerate(C):
        full = page_text(c["slug"], c["printed_page"])
        head = re.sub(r"\s+", " ", c["quote"])[:40]
        i = re.sub(r"\s+", " ", full).find(head)
        flat = re.sub(r"\s+", " ", full)
        text = flat[max(0, i - 1000):i + 1500] if i >= 0 else flat[:2500]
        if c.get("kind") == "person":
            sysm, body = P2_PEOPLE, f"Фамилия: {c['family']}\nЧеловек: {c['person']} {c['years']}\nО нём: {c['about']}\nЦитата: {c['quote']}\n\nТекст страницы:\n{text}"
        else:
            sysm, body = P2_SYSTEM, (f"Фамилия: {c['family']}\nКнига: {BOOKS[c['slug']]['short']}, с. {c['printed_page']}\nТип: {c['type']}\n"
                                     f"Заголовок: {c['title']}\nПересказ: {c['summary']}\nЦитата: {c['quote']}\n\nТекст страницы:\n{text}")
        reqs.append({"custom_id": f"c{n}", "params": {"model": MODEL, "max_tokens": 1500,
                     "system": [{"type": "text", "text": sysm, "cache_control": {"type": "ephemeral"}}],
                     "messages": [{"role": "user", "content": body}],
                     "output_config": {"effort": "low", "format": {"type": "json_schema", "schema": P2_SCHEMA}}}})
    return reqs


def p2_submit(client):
    reqs = p2_requests()
    tin, exp = estimate(client, reqs, 120)
    print(f"второй проход: запросов {len(reqs)}, входных ≈{tin:,.0f}; ожидаемо ${exp:.2f}; уже потрачено ${spent():.2f}; предел ${LIMIT}")
    if spent() + exp * 1.5 > LIMIT: raise SystemExit("выше предела: не отправляю")
    run_batch(client, reqs, "proverka2")


def p2_fetch(client):
    r = collect(client, "proverka2", "verdicts")
    if not r: return
    json.dump(r, open(OUT / "proverka2.json", "w"), ensure_ascii=False, indent=1)
    v = r["verdicts"]
    print(f"ответов {len(v)}, прошли все четыре {sum(all(x.get(k) for k in 'abvg') for x in v.values())}, ошибок {len(r['errors'])}; стоимость ${r['cost']:.2f}")


def passed():
    C = json.load(open(OUT / "proverka.json"))["ok"]
    V = json.load(open(OUT / "proverka2.json"))["verdicts"]
    return [c for n, c in enumerate(C) if all(V.get(f"c{n}", {}).get(x) for x in "abvg")]


def sverka30(seed=8122028):
    from sverka30 import ocr, score
    C = [c for c in passed() if c.get("kind") != "person"]
    res = []
    for c in random.Random(seed).sample(C, min(30, len(C))):
        r = next((r for r in book(c["slug"]).values() if label(r) == str(c["printed_page"])), None)
        text = ocr(c["slug"], r["page_index"]) + "\n" + ocr(c["slug"], r["page_index"] + 1) if r else ""
        s = score(c["quote"], text)
        res.append({"family": c["family"], "book": BOOKS[c["slug"]]["short"], "page": c["printed_page"], "score": s, "title": c["title"],
                    "summary": c["summary"], "quote": c["quote"]})
        print(f"{s:.2f} | {c['family']} | {BOOKS[c['slug']]['short'][:30]}, с. {c['printed_page']} | {c['title']}")
    json.dump(res, open(OUT / "sverka30.json", "w"), ensure_ascii=False, indent=1)
    print(f"выбрано {len(res)} из {len(C)}; цитата на скане (≥0.9): {sum(x['score'] >= 0.9 for x in res)}")


# --- запись ---------------------------------------------------------------------------------------------
# Сверка 30 со сканом (8.12.2026): 29 из 30; ошибка «Потомки Агуя» (вып. 5, с. 44) есть только в текстовом слое PDF,
# на печатной странице её нет. Люди: у Кисиева в книге не сказано, чем известен; Мальдзигов не публичное лицо.
EXCLUDE = {("Царукаевы", "Потомки Агуя"), ("Кисиевы", "Кисиев Владимир"), ("Мальдзиговы", "Мальдзигов Севастий")}


def excluded(c):
    return any(c["family"] == f and (c.get("quote", "").startswith(t) or c.get("person", "").startswith(t)) for f, t in EXCLUDE)


def zapis_plan():
    cards, people = [], []
    order = {}
    for c in passed():
        if excluded(c): continue
        r = next(r for r in book(c["slug"]).values() if label(r) == str(c["printed_page"]))
        if c.get("kind") == "person":
            people.append({"family_id": c["family_id"], "person": c["person"].strip(), "years": c["years"].strip() or None,
                           "about": c["about"].replace("—", ",").strip(), "quote": c["quote"], "source_document_id": BOOKS[c["slug"]]["id"],
                           "source_page_index": r["page_index"], "page": str(c["printed_page"]), "status": "published", "_family": c["family"]})
            continue
        i = order[c["family_id"]] = order.get(c["family_id"], -1) + 1
        cards.append({"family_id": c["family_id"], "type": TYPE[c["type"]], "title": c["title"].replace("—", ",")[:200],
                      "summary": c["summary"].replace(" — ", ", ").replace("—", ",")[:400],
                      "source_title": f"{BOOKS[c['slug']]['short']}, с. {c['printed_page']}", "source_url": BOOKS[c["slug"]]["url"],
                      "sort_order": i, "status": "published", "origin": "admin", "_family": c["family"]})
    json.dump({"cards": cards, "people": people}, open(OUT / "zapis-plan.json", "w"), ensure_ascii=False, indent=1)
    print(f"карточек {len(cards)} у {len({c['family_id'] for c in cards})} фамилий; людей {len(people)} у {len({p['family_id'] for p in people})} фамилий")


def write():
    from batch_zapis import rest
    from batch_odobrenie import req
    P = json.load(open(OUT / "zapis-plan.json"))
    ids = sorted({c["family_id"] for c in P["cards"]} | {p["family_id"] for p in P["people"]})
    have_c = {(c["family_id"], c["title"]) for c in rest("surname_cards?select=family_id,title&order=id")}
    have_p = {(p["family_id"], p["person"]) for p in rest("notable_people?select=family_id,person&order=id")}
    bk = Path.home() / "ironkarta-backups"
    json.dump({"surname_cards": rest("surname_cards?select=*&order=id"), "notable_people": rest("notable_people?select=*&order=id")},
              open(bk / "surname_cards_notable_people_before_o_familii_2026-12-08.json", "w"), ensure_ascii=False)
    cards = [{k: v for k, v in c.items() if not k.startswith("_")} for c in P["cards"] if (c["family_id"], c["title"]) not in have_c]
    people = [{k: v for k, v in p.items() if not k.startswith("_")} for p in P["people"] if (p["family_id"], p["person"]) not in have_p]
    for i in range(0, len(cards), 100): req("POST", "surname_cards", cards[i:i + 100], "return=minimal")
    for i in range(0, len(people), 100): req("POST", "notable_people", people[i:i + 100], "return=minimal")
    print(f"записано карточек {len(cards)}, людей {len(people)}; фамилий {len(ids)}")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    step = sys.argv[1]
    if step in ("check", "sverka30", "zapis-plan", "write"):
        {"check": check, "sverka30": sverka30, "zapis-plan": zapis_plan, "write": write}[step]()
    else:
        import anthropic
        c = anthropic.Anthropic()
        {"plan": plan, "submit": submit, "fetch": fetch, "p2-submit": p2_submit, "p2-fetch": p2_fetch}[step](c)
