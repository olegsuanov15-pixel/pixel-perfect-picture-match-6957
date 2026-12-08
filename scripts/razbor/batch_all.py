"""Пакетный разбор книг с фамилиями (Message Batches API, Claude Sonnet 5.5): связи родословной,
варианты написания фамилий; у Челехсаты только известные представители (рамка книги).
В базу не пишет; результаты в data/razbor/batch-all/<волна>/.

  ANTHROPIC_API_KEY=… SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… python scripts/razbor/batch_all.py plan  <волна>
  … submit <волна>   … fetch <волна>   … spent
Волны: marzoev, genealogiya, ostalnye. Предел всех расходов LIMIT; перед отправкой волны проверяется
«уже потрачено + ожидаемое × 2 ≤ LIMIT».
"""
import json, os, re, sys, urllib.request
from collections import Counter, defaultdict
from pathlib import Path

import anthropic

sys.path.insert(0, str(Path(__file__).parent))
from marzoev import articles  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data/razbor/batch-all"
BOOKS = json.loads((ROOT / "scripts/nabor/books.json").read_text())
MODEL, MAX_TOKENS, EFFORT = "claude-sonnet-5-5", 8000, "medium"
PRICE_IN, PRICE_OUT, PRICE_CACHE_READ, PRICE_CACHE_WRITE = 1.0, 5.0, 0.05, 1.25
LIMIT = 10.0
PROBA_COST = 0.36   # проба вып. 4 входит в предел
WAVES = {
    "marzoev": [f"marzoev-familii-osetii-{n}" for n in ("1-2023", "2-2023", "3-2023", "4-2024", "5-2025", "6-2025")],
    "genealogiya": [f"genealogiya-narodov-kavkaza-{n}" for n in ("7-2015", "8-2016", "9-2017", "10-2018", "11-2019", "12-2024")],
    "ostalnye": ["marzoev-tagaurskie-knyazya-2018", "gutnov-osetinskie-familii-2012", "gutnov-veka-i-lyudi-1-2001",
                 "gutnov-veka-i-lyudi-2-2004", "chelekhsaty-osetiya-i-osetiny-2009"],
}
PEOPLE_ONLY = {"chelekhsaty-osetiya-i-osetiny-2009"}

RULES = """Выпиши только то, что текст прямо говорит словами.

1. claims: связи родословной.
   - "descends_from": фамилия или предок происходит от предка (сын, потомок, родоначальник). «Фамилия X от предка Y»: subject {type:"family", name:"X"}, object {type:"ancestor", name:"Y"}. «Калог сын Цимити»: subject {type:"ancestor", name:"Калог"}, object {type:"ancestor", name:"Цимити"}.
   - "branched_from": фамилия Б выделилась из фамилии А, «ветвь фамилии А» (subject Б, object А).
   - "sibling_of": предки, прямо названные братьями.
   - "related_unspecified": фамилии названы родственными без уточнения (æрвадæлтæ).
   Предков выписывай только до основателя фамилии (того, по чьему имени фамилия названа) включительно, плюс его братьев. Потомков основателя, живших позже (люди из прошений, списков, XIX–XX век), не выписывай.
   НЕ бери связи из родословных схем, таблиц и столбиков имён: только из связной фразы.
   Фамилию пиши в именительном падеже множественного числа так, как она написана в списке фамилий каталога ниже (если она там есть); если в тексте другое написание той же фамилии, в name пиши форму каталога, а написание из текста добавь в variants.
2. variants: написание фамилии в тексте отличается от формы каталога, и сам текст относит его к этой фамилии (документ помещён в статью о ней, «Гумецаевых» в статье «Гумецовы», или прямо сказано «они же»): {variant (именительный падеж мн. ч., как в тексте), family (форма каталога), printed_page, quote}. Похожие написания без такого основания не связывай.
3. spornoe: разночтения, сомнительное распознавание, разные версии происхождения, всё, что решает редактор.

Правила цитат:
- quote: дословный отрывок одной страницы, 1–2 предложения, не больше 300 знаков, как в тексте (с его опечатками и переносами). В цитате должна стоять строка, где названа сама фамилия связи (для связи фамилии) или имя предка-субъекта. Если такой строки рядом нет, связь не выписывай.
- printed_page: число из строки «=== с. N ===» той страницы, где стоит цитата.
- Имена предков как в источнике, не правь на слух.
- Города (Владикавказ, Моздок, Тифлис и т. п.) местом рода не считай.
- kind: "документ XIX в." (прошение, родословная роспись, свидетельство, список того времени: версия заявителя) или "текст автора" (монография, комментарий составителя, статья).
- Ничего не выдумывай. Нет данных, верни пустые списки."""

PEOPLE_RULES = """Книга используется только для блока «Известные представители фамилии». Выпиши people: только исторических и публичных лиц, о которых в тексте сказано, чем они известны (служба, звания, наука, искусство, спорт, общественная деятельность). Не выписывай частных лиц, людей, названных из-за суда или преступления. Для каждого: person (имя и фамилия как в тексте), family (фамилия во мн. ч. как в списке каталога), years (годы жизни, если есть, иначе ""), about (до 120 знаков, простыми словами, без длинного тире), printed_page, quote (дословно, 1–2 предложения, не больше 300 знаков, с именем человека). Связей родословной не выписывай (claims пустой), variants пустой. Ничего не выдумывай."""

ENT = {"type": "object", "properties": {"type": {"type": "string", "enum": ["family", "ancestor"]}, "name": {"type": "string"}},
       "required": ["type", "name"], "additionalProperties": False}
SCHEMA = {"type": "object", "additionalProperties": False, "required": ["claims", "variants", "people", "spornoe"], "properties": {
    "claims": {"type": "array", "items": {"type": "object", "additionalProperties": False,
        "required": ["relation", "subject", "object", "printed_page", "quote", "kind"],
        "properties": {"relation": {"type": "string", "enum": ["descends_from", "branched_from", "sibling_of", "related_unspecified"]},
                       "subject": ENT, "object": ENT, "printed_page": {"type": "integer"}, "quote": {"type": "string"},
                       "kind": {"type": "string", "enum": ["документ XIX в.", "текст автора"]}}}},
    "variants": {"type": "array", "items": {"type": "object", "additionalProperties": False,
        "required": ["variant", "family", "printed_page", "quote"],
        "properties": {"variant": {"type": "string"}, "family": {"type": "string"}, "printed_page": {"type": "integer"}, "quote": {"type": "string"}}}},
    "people": {"type": "array", "items": {"type": "object", "additionalProperties": False,
        "required": ["person", "family", "years", "about", "printed_page", "quote"],
        "properties": {"person": {"type": "string"}, "family": {"type": "string"}, "years": {"type": "string"}, "about": {"type": "string"},
                       "printed_page": {"type": "integer"}, "quote": {"type": "string"}}}},
    "spornoe": {"type": "array", "items": {"type": "string"}}}}


def rest(path):
    url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    rows, off = [], 0
    while True:
        r = json.load(urllib.request.urlopen(urllib.request.Request(f"{url}/rest/v1/{path}&offset={off}&limit=1000",
                                                                    headers={"apikey": key, "Authorization": f"Bearer {key}"})))
        rows += r; off += 1000
        if len(r) < 1000: return rows


def book_pages(slug):
    L = [json.loads(l) for l in open(ROOT / "sources-library" / slug / "pages.jsonl")]
    if slug == "gutnov-osetinskie-familii-2012":
        for p in L: p["pp"] = p["page_index"] + 1          # правило: у Гутнова 2012 печатная = page_index + 1
    else:
        off = Counter(int(p["printed_page"]) - p["page_index"] for p in L if str(p.get("printed_page") or "").isdigit())
        o = off.most_common(1)[0][0] if off else 1
        for p in L:
            pp = str(p.get("printed_page") or "")
            p["pp"] = int(pp) if pp.isdigit() else p["page_index"] + o
    return L


def chunks(slug, names, mentions):
    L = book_pages(slug); byi = {p["page_index"]: p for p in L}
    m_pages = sorted(mentions.keys())
    groups = []
    arts, how = articles(L) if slug.startswith("marzoev-familii") else ([], None)
    if arts and how == "оглавление":
        byp = {p["pp"]: p["page_index"] for p in L}
        bounds = [(s, (arts[i + 1][0] - 1) if i + 1 < len(arts) else L[-1]["pp"]) for i, (s, _) in enumerate(arts)]
        for s, e in [(3, arts[0][0] - 1)] + bounds:
            idx = [byp[n] for n in range(s, e + 1) if n in byp]
            for k in range(0, len(idx), 14):          # длинные статьи режутся по 14 страниц
                groups.append(idx[k:k + 14])
    else:
        run = []
        for i in m_pages:
            if run and (i != run[-1] + 1 or len(run) >= 5):
                groups.append(run); run = []
            run.append(i)
        if run: groups.append(run)
        # страница перед куском: там часто заголовок статьи
        groups = [([g[0] - 1] if g[0] - 1 in byi and g[0] - 1 not in m_pages else []) + g for g in groups]
    def lst(i):
        """Страница-список (семейный, посемейный, именной): имена людей без слов о происхождении."""
        c = byi[i]["content"] if i in byi else ""
        return bool(re.search(r"(посемейн\w*|семейн\w*|именн\w*|формулярн\w*)\s+список|подворн\w*", c[:400], re.I)) and \
            not re.search(r"происход|родоначальник|предок|предк|от сына|сыновей", c, re.I)
    groups = [[i for i in g if not lst(i)] for g in groups]
    out = []
    for g in groups:
        if not g: continue
        if not any(i in mentions for i in g): continue
        fams = sorted({names[f] for i in g for f in mentions.get(i, ()) if f in names})
        text = "\n\n".join(f"=== с. {byi[i]['pp']} ===\n{byi[i]['content']}" for i in g if i in byi)
        out.append({"custom_id": f"{slug[:40]}__{g[0]:04d}", "book": slug, "pages": [byi[i]["pp"] for i in g if i in byi],
                    "user": "Фамилии каталога на этих страницах: " + (", ".join(fams) or "нет") + "\n\n" + text})
    return out


def system(slug):
    b = BOOKS[slug]
    head = (f"Ты разбираешь фрагмент книги: {b['short']}. Это одобренный источник сайта Иронкарта о родословных осетинских фамилий. "
            "Текст дан постранично: перед каждой страницей строка «=== с. N ===», N это печатный номер. Текст получен из PDF или распознан: "
            "таблицы и схемы могут быть перемешаны, переносы слов разорваны.\n\n")
    return head + (PEOPLE_RULES if slug in PEOPLE_ONLY else RULES)


def params(c):
    return {"model": MODEL, "max_tokens": MAX_TOKENS,
            "system": [{"type": "text", "text": system(c["book"]), "cache_control": {"type": "ephemeral"}}],
            "messages": [{"role": "user", "content": c["user"]}],
            "output_config": {"effort": EFFORT, "format": {"type": "json_schema", "schema": SCHEMA}}}


def build(wave):
    names = {f["id"]: f["name"] for f in rest("families?select=id,name&order=id")}
    cs = []
    for slug in WAVES[wave]:
        did = BOOKS[slug]["id"]
        mentions = defaultdict(set)
        for m in rest(f"surname_mentions?select=family_id,page_index&document_id=eq.{did}&order=page_index"):
            mentions[m["page_index"]].add(m["family_id"])
        cs += chunks(slug, names, mentions)
    return cs


def spent():
    total = PROBA_COST
    for w in WAVES:
        f = OUT / w / "results.json"
        if f.exists(): total += json.load(open(f))["cost"]
    return total


def plan(client, wave):
    cs = build(wave)
    chars = sum(len(c["user"]) for c in cs)
    sys_t = client.messages.count_tokens(model=MODEL, system=params(cs[0])["system"], messages=[{"role": "user", "content": "."}]).input_tokens
    sample = cs[:: max(1, len(cs) // 12)]
    s_tok = sum(client.messages.count_tokens(model=MODEL, messages=[{"role": "user", "content": c["user"]}]).input_tokens for c in sample)
    ratio = s_tok / sum(len(c["user"]) for c in sample)
    tin = int(chars * ratio + len(cs) * sys_t)
    exp_out = len(cs) * 1200          # в пробе 800 на запрос; запас в полтора раза
    expected = (tin * PRICE_IN + exp_out * PRICE_OUT) / 1e6
    worst = (tin * PRICE_IN + len(cs) * MAX_TOKENS * PRICE_OUT) / 1e6
    (OUT / wave).mkdir(parents=True, exist_ok=True)
    json.dump({"n": len(cs), "input_tokens": tin, "expected": expected, "worst": worst,
               "books": Counter(c["book"] for c in cs)}, open(OUT / wave / "plan.json", "w"), ensure_ascii=False, indent=1)
    print(f"{wave}: запросов {len(cs)}, входных токенов ≈{tin:,}, ожидаемо ≈${expected:.2f}, худший случай ${worst:.2f}; "
          f"уже потрачено ${spent():.2f} из ${LIMIT}")
    print("  по книгам:", dict(Counter(c["book"] for c in cs)))
    return cs, expected


def submit(client, wave):
    cs, expected = plan(client, wave)
    if spent() + expected * 1.2 > LIMIT:
        raise SystemExit(f"потрачено ${spent():.2f} + ожидаемое×1,2 ${expected * 1.2:.2f} > ${LIMIT}: не отправляю")
    b = client.messages.batches.create(requests=[{"custom_id": c["custom_id"], "params": params(c)} for c in cs])
    (OUT / wave / "batch_id").write_text(b.id)
    json.dump({c["custom_id"]: {"book": c["book"], "pages": c["pages"]} for c in cs}, open(OUT / wave / "chunks.json", "w"), ensure_ascii=False)
    print("отправлено", b.id)


def fetch(client, wave):
    bid = (OUT / wave / "batch_id").read_text().strip()
    b = client.messages.batches.retrieve(bid)
    print(wave, "статус", b.processing_status, dict(b.request_counts))
    if b.processing_status != "ended": return
    res, u = {}, Counter()
    for r in client.messages.batches.results(bid):
        if r.result.type != "succeeded":
            res[r.custom_id] = {"error": r.result.type}; continue
        m = r.result.message
        u["input"] += m.usage.input_tokens; u["output"] += m.usage.output_tokens
        u["cache_read"] += m.usage.cache_read_input_tokens or 0; u["cache_write"] += m.usage.cache_creation_input_tokens or 0
        text = next((x.text for x in m.content if x.type == "text"), "")
        uu = {"input": m.usage.input_tokens, "output": m.usage.output_tokens,
              "cache_read": m.usage.cache_read_input_tokens or 0, "cache_write": m.usage.cache_creation_input_tokens or 0}
        try: res[r.custom_id] = {"stop": m.stop_reason, "usage": uu, **json.loads(text)}
        except json.JSONDecodeError: res[r.custom_id] = {"stop": m.stop_reason, "usage": uu, "error": "не JSON"}
    cost = (u["input"] * PRICE_IN + u["output"] * PRICE_OUT + u["cache_read"] * PRICE_CACHE_READ + u["cache_write"] * PRICE_CACHE_WRITE) / 1e6
    json.dump({"usage": u, "cost": cost, "results": res}, open(OUT / wave / "results.json", "w"), ensure_ascii=False, indent=1)
    print(wave, "токены", dict(u), f"стоимость ${cost:.2f}; всего потрачено ${spent():.2f}")


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "spent": print(f"${spent():.2f}"); sys.exit()
    {"plan": plan, "submit": submit, "fetch": fetch}[cmd](anthropic.Anthropic(), sys.argv[2])
