"""Классификация родовых сёл фамилий по тексту книг библиотеки (решение владельца 10.12.2026), без ИИ.

Для каждого села из family_details.home_villages ищется предложение источника, где названы фамилия (или статья
фамилии у Гутнова 2012) и село. Вид:
  rodovoe — род вышел оттуда или основал его («из с. X перебрался предок», «обосновались…, назвав его X»,
            «предок … жил/поселился в X», «выходцы из X», «основали X»);
  pereselenie — род переселился туда («переселились в X»);
  zhil — книга называет село у фамилии без слов о происхождении.
Цитата берётся дословно из source_pages (переносы строк склеиваются), со страницей.
Вход: папка с выгрузкой (details.json, families.json, docs.json, pages.json, facts.json). Выход: klassy.json.
"""
import json, re, sys, collections

ABBR = re.compile(r"(?:^|[\s(])(?:с|г|гг|ст|р|им|см|т|вв|в|ок|д|сс|кн|др|пр|[А-ЯЁ])$")
# «с.», «р.», инициалы — не конец фразы никогда; «г.», «вв.», «др.» — конец, если дальше заглавная буква.
SOFT = re.compile(r"(?:^|[\s(])(?:г|гг|вв|в|т|др|пр|см|ок|сс)$")
def is_end(text, dot):
    head = text[max(0, dot - 4):dot]
    if not ABBR.search(head): return True
    if SOFT.search(head) and re.match(r"\s+[А-ЯЁ«]", text[dot + 1:dot + 4]): return True
    return False
D = sys.argv[1]
details = json.load(open(f"{D}/details.json"))
fams = {f["id"]: f for f in json.load(open(f"{D}/families.json"))}
docs = {d["id"]: d for d in json.load(open(f"{D}/docs.json"))}
pages = json.load(open(f"{D}/pages.json"))
facts = json.load(open(f"{D}/facts.json"))
hidden = json.load(open(sys.argv[2])) if len(sys.argv) > 2 else {}

GUTNOV = "fdb9ed6f-dbbe-49ec-a8ed-5bb515cc634a"
# Книги, из которых можно брать происхождение и места рода. Переписи — отдельный блок; Челехсаты — только люди;
# Блиев — только фон; Тменов и Цагаева — OCR, цитаты только после сверки со сканом.
SKIP = re.compile(r"Посемейные списки|Именной список|Осетия и осетины|История Осетии|Средневековые|Топонимия")
USE = {i for i, d in docs.items() if not SKIP.search(d["title"])}

HEADER = r"(?:\d{1,3}\s*)?(?:Моя Осетия|Ф\.\s*Гутно[вeе]\.?|Осетинские фамилии\s*\S{0,3})(?:\s*\d{1,3}(?!\d))?"
def clean(text):
    # Колонтитулы книги внутри фразы («Ала235 Моя Осетия гирском»): убрать, разорванное слово склеить.
    text = re.sub(r"([а-яё])-?\s*" + HEADER + r"\s*(?=[а-яё])", r"\1", text)
    text = re.sub(r"\s*" + HEADER + r"\s*", " ", text)
    text = re.sub(r"Г\*1\^|г\*|(?<=\s)\d{1,3}\s+\d?\\(?=\s)", " ", text)
    text = re.sub(r"(\w)-\s*\n\s*(\w)", r"\1\2", text)  # перенос слова
    text = re.sub(r"\s+", " ", text)
    return text.strip()

def credit(doc_id, page):
    d = docs[doc_id]
    if str(page or "").startswith("http"):
        m = re.search(r"object/(\d+)", page)
        return f"«{d['title']}», объект {m.group(1)}" if m else f"«{d['title']}»"
    a = d["author_or_organization"] or ""
    a = "Гутнов Ф. Х." if a.startswith("Гутнов") else re.sub(r"\s*\((?:сост|авт)[^)]*\)", "", a.split(";")[0]).strip()
    if a.startswith("СОИГСИ") or a.startswith("Архивная"): a = ""
    y = d["publication_year"]
    t = d["title"]
    short = {"Осетинские фамилии": "«Осетинские фамилии»"}.get(t, f"«{re.split(r'(?<=\w)[.:] (?:Сборник|Из истории|Традиции)', t)[0]}{re.search(r'\. Вып\. [^.]+$', t).group(0) if re.search(r'(?:Традиции|Из истории).*\. Вып\.', t) else ''}»")
    parts = [p for p in [a if not a.startswith("Проект") else "", short, str(y) if y else ""] if p]
    return ", ".join(parts) + (f", с. {page}" if page else "")

# Текст документа одной строкой с картой «позиция → печатная страница».
texts = {}
by = collections.defaultdict(list)
for p in pages:
    if p["document_id"] in USE and not ((p.get("metadata") or {}).get("low_quality")):
        by[p["document_id"]].append(p)
for did, ps in by.items():
    # Печатная страница, если её нет у страницы: по соседней с номером (разница индексов).
    known = [(p["page_index"], int(p["printed_page"])) for p in ps if str(p.get("printed_page") or "").isdigit()]
    for p in ps:
        if not p.get("printed_page") and known:
            idx, num = min(known, key=lambda k: abs(k[0] - p["page_index"]))
            p["printed_page"] = str(num + p["page_index"] - idx)
    buf, marks = [], []
    pos = 0
    for p in ps:
        c = (p["content"] or "") + "\n"
        marks.append((pos, p["printed_page"]))
        buf.append(c)
        pos += len(c)
    texts[did] = ("".join(buf), marks)

def page_at(did, pos):
    marks = texts[did][1]
    page = marks[0][1]
    for start, pg in marks:
        if start > pos: break
        page = pg
    return page

def sentences(text, start, end):
    """Предложения куска [start, end) с позициями. Конец предложения: . ! ? и не «с.», «г.», инициалы."""
    out = []
    s = start
    for m in re.finditer(r"[.!?](?=\s+[А-ЯЁ«(])", text[start:end]):
        e = start + m.end()
        if not is_end(text, e - 1):
            continue
        out.append((s, e))
        s = e
    out.append((s, end))
    return out

# Статьи Гутнова 2012: заголовок «ЕЛОЕВЫ (ЕЛОИТÆ).»
gtext = texts[GUTNOV][0]
heads = [(m.start(), m.group(1)) for m in re.finditer(r"\n\s*([А-ЯЁ][А-ЯЁ -]*[А-ЯЁ])\s*[\(\.]", gtext) if re.search(r"(ВЫ|ТЫ|ТИ|ЫЫ)$", m.group(1))]
articles = collections.defaultdict(list)
for i, (pos, name) in enumerate(heads):
    end = heads[i + 1][0] if i + 1 < len(heads) else len(gtext)
    for one in re.split(r"\s*[-,]\s*|\s+И\s+", name):
        articles[one.strip().lower()].append((pos, end))

def sentence_at(text, start, end):
    """Фраза вокруг [start, end): точка после сокращения («1859 г.», «с. Тли», инициалы) не конец фразы."""
    a = start
    while True:
        a = text.rfind(".", 0, max(0, a - 1))
        if a < 0: a = 0; break
        if is_end(text, a): a += 1; break
    b = end
    while True:
        b = text.find(".", b)
        if b < 0: b = len(text); break
        if is_end(text, b): b += 1; break
        b += 1
    return a, b

def stem(word):
    w = word.lower().replace("ё", "е")
    return w[:-1] if len(w) > 4 else w

def vstem(name):
    """Основа названия села для склонений: «Цмити» → «цмит», «Ксурт» → «ксурт», «Тли» → «тли»."""
    w = name.lower().replace("ё", "е")
    w = re.sub(r"(ы|и|а|я|о|е|ь)$", "", w) if len(w) > 4 else w
    return w

END = r"(?:а|я|у|ю|е|и|ы|о|ом|ем|ой|ей)?(?![а-яё])"
def vre(name):
    """Название села с падежным окончанием, без прилагательных («Нар», «Нара», но не «нарских»)."""
    words = name.replace("ё", "е").split()
    pat = r"\s+".join((re.escape(vstem(x)) if i == len(words) - 1 else re.escape(x.lower()[:-2]) + r"[а-яё]{0,3}") for i, x in enumerate(words))
    return re.compile(r"(?<![а-яё])" + pat + END, re.I)

ORIGIN_VERB = r"(?:обоснова(?:л|ли|лся|лись|лась|вшись)\b|основал\w*|основав\w*|посели\w*|(?<![а-я])осел[аи]?\b|назвав|заложи\w*)"
FROM_MOVE = r"(?:прибыл\w*|перебраться|пересел\w*|перебрал\w*|переш[её]л\w*|перешли|пришл\w*|приш[её]л|выселил\w*|ушл\w*|уш[её]л|спустил\w*|вышл\w*|выш[её]л|бежал\w*|переехал\w*)"
ANCESTOR = r"(?<![а-я])(?:предок|предки|предков|предка|родоначальник\w*|основател\w*|прародител\w*|сыновья|братья|брат)(?![а-я])"
GROUP = ANCESTOR[:-11] + r"|фамили\w*|они|потомки|последние)(?![а-я])"
# Версия происхождения (решение владельца 12.12.2026): село с такой цитатой показывается с пометкой «версия» в любом блоке.
VERSION = r"(?:по другой версии|по одной из версий|по преданию|произошл\w*\s+от|произош[её]л\s+от|выделил\w*\s+из|разделил\w*\s+на)"
def is_version(q): return bool(q and re.search(VERSION, q.lower().replace("ё", "е")))

def kind_of(sent, v, own=""):
    """Вид связи села v с родом: лучший по всем вхождениям села во фразе."""
    best = None
    for m in v.finditer(sent.replace("ё", "е")):
        k = kind_one(sent, v, own, m.start())
        if k and (best is None or RANKK[k] < RANKK[best]): best = k
    return best

RANKK = {"rodovoe": 0, "prishli": 0, "pereselenie": 1, "zhil": 2}
def kind_one(sent, v, own, at):
    """Вид связи для одного вхождения села (позиция at)."""
    s = sent.replace("ё", "е")
    own = own.lower().replace("ё", "е")
    m = v.search(s, at)
    if not m: return None
    before = s[max(0, m.start() - 60):m.start()].lower()
    after = s[m.end():m.end() + 80].lower()
    low = s.lower()
    # «сын Мизур», «У Мизура — Дзау»: имя человека, не село.
    if re.search(r"(?:сын|сына|сыну|сыновей|брат|брата|внук|отец|отца|дочь|жена|(?<![а-я])у)\s*$", before) and not re.search(r"(?:с\.|сел\w*|аул\w*)\s*$", before):
        return None
    if re.search(r"^\s*(?:—|-)\s*[А-ЯЁ][а-яё]+\.", s[m.end():m.end() + 20]):
        return None
    # Отрицание и живые рассказчики: такую фразу не берём как происхождение.
    if re.search(r"[А-ЯЁ][а-яё]+(?:ович|евич|овн|евн|ичн)(?:а|у|ем|е|ой|ы)?(?![а-яё])", s):
        return "zhil"
    # Перечень людей поимённо (списки поселенцев) — не про происхождение рода.
    if len(re.findall(r"[А-ЯЁ][а-яё]+\s+[А-ЯЁ][а-яё]+(?:ов|ев|ин)(?![а-яё])", s)) >= 3:
        return "zhil"
    if re.search(r"не\s+(?:могут|может|являются|был[иа]?)\b[^.]{0,90}(выход|родом|основ)", low) or re.search(r"-летн|ныне прожива|ныне живущ", low):
        return "zhil"
    partial = re.search(r"(?<![а-я])(некоторые|часть|одна семья|один из|одни|другие|семь[ия]|двор\w*)(?![а-я])", low)
    if re.search(FROM_MOVE + r"\s+(?:\S+\s+){0,2}(?:в|во)\s+(?:с\.|сел\w*|аул\w*|селени\w*)?\s*$", before):
        return "pereselenie"
    # «выходцы из X», «родом из X», «из с. X перебрался предок»
    if re.search(r"(выход\w*|родом|происход\w*|вышл\w*|вышед\w*)\s+из\s+(?:\S+\s+){0,2}$", before) \
            and (re.search(r"(?<![а-яё])" + re.escape(own[:4]), low) or re.search(GROUP, low)):
        return "rodovoe"
    # Другая фамилия — подлежащее фразы («Загаловы … из Нара переселились»): не про наш род.
    others = [w for w in re.findall(r"(?<![а-яё])([А-ЯЁ][а-яё]+(?:вы|ны|ты))(?![а-яё])", s) if not w.lower().startswith(own[:4])]
    if others and not re.search(r"(?<![а-яё])" + re.escape(own[:4]), low) and not re.search(GROUP, low):
        return "zhil"
    # «По другой версии, предок … жил в с. Архон», «Дзиовы из Мизура … разделились на … Елоевых»: версия происхождения.
    if re.search(VERSION, low) and not partial and (re.search(ANCESTOR, low) or re.search(r"(?<![а-яё])" + re.escape(own[:4]), low)) \
            and re.search(r"(?<![а-я])(?:в|во|из)\s+(?:с\.|сел\w*|аул\w*|селени\w*)?\s*$", before):
        return "rodovoe"
    late = re.search(r"(?<!\d)1[89]\d\d(?!\d)", s) and not re.search(r"основал\w*|основав\w*|заложи\w*|назвав", low)
    if late and re.search(r"(?<![а-я])из\s+(?:\S+\s+){0,2}$", before):
        return "zhil"
    partial = re.search(r"(?<![а-я])(некоторые|часть|одна семья|один из|одни|другие|семь[ия]|двор\w*)(?![а-я])", low)
    from_v = re.search(r"(?<![а-я])из\s+(?:с\.|сел\w*|аул\w*|селени\w*|деревни)?\s*$", before)
    if from_v and re.search(FROM_MOVE, low) and re.search(ANCESTOR, low) and not partial:
        return "rodovoe"
    # «пришли / ушли / вышли / перешли / бежали из X» о роде целиком — то же, что «вышли из».
    if from_v and re.search(r"(?<![а-я])(?:пришл\w*|приш[её]л|ушл\w*|уш[её]л|вышл\w*|выш[её]л|перешл\w*|переш[её]л|бежал\w*)", low) \
            and (re.search(r"(?<![а-яё])" + re.escape(own[:4]), low) or re.search(GROUP, low)) and not partial:
        return "prishli"
    # «назвав его X», «основали X»
    if re.search(r"(назвав\w*|назвал\w*|основал\w*|основав\w*|заложи\w*)\s+(?:\S+\s+){0,3}$", before):
        return "rodovoe"
    # «предок … жил/поселился/обосновался в X»
    if re.search(r"(?<![а-я])во?\s+(?:с\.|сел\w*|аул\w*|селени\w*|местност\w*)?\s*$", before):
        if re.search(ANCESTOR, low) and re.search(ORIGIN_VERB, before + " " + after[:40]) and not partial:
            return "rodovoe"
        if re.search(FROM_MOVE, before[-50:]):
            return "pereselenie"
    return "zhil"

def find(family, villages):
    """Для каждого села: список находок (kind, quote, doc, page)."""
    name = family["name"]
    fst = re.compile(r"(?<![а-яё])" + re.escape(stem(name)[:-1] if name.lower().endswith(("вы", "ны")) else stem(name)), re.I)
    res = collections.defaultdict(list)
    vres = {v: vre(v) for v in villages}
    # 1) статья Гутнова 2012 — все предложения статьи относятся к фамилии
    for a, b in articles.get(name.lower(), []):
        sents = sentences(gtext, a, b)
        for i, (s, e) in enumerate(sents):
            sent = clean(gtext[s:e])
            for v, rx in vres.items():
                if not rx.search(sent.replace("ё", "е")): continue
                k = kind_of(sent, rx, name)
                if not k: continue
                # «Туда из с. Ксурт перебрался предок»: «туда» — село из прошлого предложения.
                res[v].append((k, sent, GUTNOV, page_at(GUTNOV, s), s))
            if re.match(r"(Туда|Сюда|Там|Здесь)\b", sent) and re.search(ANCESTOR, sent.lower()) and re.search(FROM_MOVE + "|" + ORIGIN_VERB, sent.lower()) and i:
                prev = clean(gtext[sents[i - 1][0]:sents[i - 1][1]])
                for v, rx in vres.items():
                    if rx.search(prev.replace("ё", "е")) and not rx.search(sent.replace("ё", "е")):
                        res[v].append(("rodovoe", prev + " " + sent, GUTNOV, page_at(GUTNOV, sents[i - 1][0]), sents[i - 1][0]))
    # 2) остальные книги: фамилия в том же предложении
    for did, (text, _) in texts.items():
        if did == GUTNOV: continue
        for m in fst.finditer(text):
            a, b = sentence_at(text, m.start(), m.end())
            sent = clean(text[a:b])
            if len(sent) > 400: continue
            for v, rx in vres.items():
                if rx.search(sent.replace("ё", "е")):
                    k = kind_of(sent, rx, name)
                    if k: res[v].append((k, sent, did, page_at(did, a), a))
    return res

from importlib.machinery import SourceFileLoader
def split_names(raw):
    raw = re.sub(r"\s[—–]\s.*$", "", raw)
    raw = re.sub(r"\([^)]*\)", " ", raw)
    return [x.strip() for x in re.split(r"\s*(?:→|,|;|\bили\b)\s*", raw) if x.strip() and not re.search(r"ущель|обществ|район", x)]

RANK = {"rodovoe": 0, "prishli": 0, "pereselenie": 1, "zhil": 2}
LIVE_Q = r"(?<![а-я])(?:жил\w*|прожива\w*|живут|живет|поселил\w*|обоснова\w*|осел[аи]?|пересел\w*|перебрал\w*|переехал\w*|пришл\w*|ушл\w*|выход\w*|вышл\w*|населя\w*|коренн\w*|появил\w*)"

def quote_ok(sent):
    """Фразу можно показать: не длинная, без отчеств, годов рождения, поимённых списков и живых рассказчиков."""
    if not sent or len(sent) > 320: return False
    if re.search(r"[А-ЯЁ][а-яё]+(?:ович|евич|овн|евн|ичн)(?:а|у|ем|е|ой|ы)?(?![а-яё])", sent): return False
    if re.search(r"информатор|\d{4}\s*г\.\s*рожд|г\.\s*р\.|\(\s*1[89]\d\d\s*[-–—]?\s*\)|-летн|ныне прожива|подпись|/подпись/", sent): return False
    if len(re.findall(r"[А-ЯЁ][а-яё]+\s+[А-ЯЁ][а-яё]+(?:ов|ев|ин)[аы]?(?![а-яё])", sent)) >= 2: return False
    if re.search(r"^\d|\d{3,}\s+[А-Я]", sent): return False
    if re.search(r"посемейн|список жител|привилегированного сослови|прошение|удостоверени|сельское правление", sent, re.I): return False
    return True
out = {}
for d in details:
    fam = fams.get(d["family_id"])
    if not fam: continue
    hv = [x for x in (d.get("home_villages") or []) if x not in set(hidden.get(d["family_id"], []))]
    if not hv: continue
    names = {raw: split_names(raw) for raw in hv}
    allv = sorted({n for ns in names.values() for n in ns})
    found = find(fam, allv)
    rows = []
    for raw, ns in names.items():
        for n in ns:
            hits = found.get(n, [])
            seen = set(); uniq = []
            for h in sorted(hits, key=lambda h: (RANK[h[0]], 0 if h[2] == GUTNOV else 1, len(h[1]))):
                if (h[1], h[3]) in seen: continue
                seen.add((h[1], h[3])); uniq.append(h)
            best = uniq[0] if uniq else None
            # Цитата у «жил» и «переселения»: первая подходящая фраза того же вида (без имён из переписей и отчеств).
            # Цитата у «жил» и «переселения»: фраза о самом роде (фамилия или «они/братья/предки» и глагол «жил/переселился»),
            # без имён из переписей и отчеств; иначе только подпись источника.
            own4 = re.escape(stem(fam["name"])[:4])
            def about_family(q):
                low = q.lower().replace("ё", "е")
                return bool(re.search(r"(?<![а-яё])" + own4, low) or re.search(GROUP, low)) and bool(re.search(LIVE_Q, low))
            if best and best[0] not in ("rodovoe", "prishli") and not (quote_ok(best[1]) and about_family(best[1])):
                ok = [h for h in uniq if h[0] == best[0] and quote_ok(h[1]) and about_family(h[1])]
                best = ok[0] if ok else (best[0], None, best[2], best[3], best[4])
            rows.append({
                "raw": raw, "village": n,
                "kind": best[0] if best else None,
                "quote": best[1] if best else None,
                "doc": best[2] if best else None,
                "page": best[3] if best else None,
                "credit": credit(best[2], best[3]) if best else None,
                "url": (best[3] if str(best[3]).startswith("http") else docs[best[2]].get("url")) if best else None,
                "order": (0 if best and best[0] in ("rodovoe", "prishli") and re.search(r"(?<![а-я])из\s+(?:\S+\s+){0,2}$", best[1].replace("ё", "е")[:vre(n).search(best[1].replace("ё", "е")).start()].lower()[-40:]) else 1) if best else None,
                "others": [{"kind": h[0], "credit": credit(h[2], h[3])} for h in uniq[1:4]],
                "version": is_version(best[1]) if best else False,
                "pos": best[4] if best else None,
            })
    # Правило 4 (решение владельца 12.12.2026): «пришли / ушли / перешли из X» о роде — родовое; но если тот же источник
    # называет для рода более раннее село (другое родовое), X идёт в «Переселения».
    for r in rows:
        if r["kind"] != "prishli": continue
        earlier = [o for o in rows if o is not r and o["kind"] == "rodovoe" and o["doc"] == r["doc"] and o["village"] != r["village"]
                   and not o.get("version") and o["quote"] != r["quote"] and o["pos"] is not None and r["pos"] is not None and o["pos"] < r["pos"]]
        r["kind"] = "pereselenie" if earlier else "rodovoe"
        if r["kind"] == "rodovoe" and r["order"] is None: r["order"] = 1
    out[fam["name"]] = {"family_id": d["family_id"], "rows": rows, "sources": d.get("home_village_sources") or []}
# Пропущенные сёла (решение владельца 12.12.2026): книга прямо говорит, что фамилия жила в селе, а связи нет.
import os
if os.path.exists(f"{D}/villages.json"):
    villages = json.load(open(f"{D}/villages.json"))
    aliases = json.load(open(f"{D}/village_aliases.json"))
    fvl = json.load(open(f"{D}/family_villages.json"))
    by_id = {v["id"]: v for v in villages}
    names = [(v["name"], v["id"]) for v in villages] + [(a["alias"], a["village_id"]) for a in aliases if re.fullmatch(r"[А-ЯЁ][а-яё-]+(?: [А-ЯЁ][а-яё-]+)?", a["alias"])]
    names = [(n, i) for n, i in names if len(n) >= 3 and re.fullmatch(r"[А-ЯЁ][а-яё-]+(?: [А-ЯЁ]?[а-яё-]+)?", n)]
    def vre_cs(name):
        w = name.replace("ё", "е").split()
        last = vstem(w[-1])
        pat = r"\s+".join([re.escape(x) for x in w[:-1]] + [re.escape(last[0].upper()) + "(?i:" + re.escape(last[1:]) + ")" if last else ""])
        return re.compile(r"(?<![А-ЯЁа-яё])" + pat + END)
    rx_all = [(n, i, vre_cs(n)) for n, i in names]
    linked = collections.defaultdict(set)
    # Связь только по переписи не мешает: книга, которая прямо говорит о роде в селе, добавляет цитату (Гулар у Елоевых).
    for x in fvl:
        if x.get("source") != "перепись": linked[x["family_id"]].add(x["village_id"])
    LIVE = r"(?<![а-я])(?:жил\w*|прожива\w*|живут|живет|поселил\w*|обоснова\w*|осел[аи]?|пересел\w*|перебрал\w*|выход\w*|вышл\w*|основал\w*|назвав)"
    PREP = r"(?<![а-я])(?:в|во|из)\s+(?:с\.|сел\w*|аул\w*|селени\w*|урочищ\w*)?\s*$"
    for d in details:
        fam = fams.get(d["family_id"])
        if not fam: continue
        name = fam["name"]
        home = {vstem(n) for raw in (d.get("home_villages") or []) for n in split_names(raw)}
        own = stem(name)[:-1] if name.lower().endswith(("вы", "ны")) else stem(name)
        fst = re.compile(r"(?<![а-яё])" + re.escape(own), re.I)
        sents = []
        for a, b in articles.get(name.lower(), []):
            for s0, e0 in sentences(gtext, a, b):
                sents.append((clean(gtext[s0:e0]), GUTNOV, page_at(GUTNOV, s0), True))
        for did, (text, _) in texts.items():
            if did == GUTNOV: continue
            for m in fst.finditer(text):
                a, b = sentence_at(text, m.start(), m.end())
                sents.append((clean(text[a:b]), did, page_at(did, a), False))
        found = {}
        for sent, did, page, in_article in sents:
            t = sent.replace("ё", "е"); low = t.lower()
            # «Дзиовы из Мизура … разделились на … Елоевых»: фамилия из села — тоже прямое указание.
            fam_from = re.compile(r"[А-ЯЁ][а-яё]+(?:вы|ты)\s+из\s+$")
            has_live = bool(re.search(LIVE, low))
            if in_article and not (fst.search(t) or re.search(GROUP, low)): continue
            for vname, vid, rx in rx_all:
                m = rx.search(t)
                if not m: continue
                before = low[max(0, m.start() - 40):m.start()]
                if not re.search(PREP, before): continue
                if not has_live and not fam_from.search(t[max(0, m.start() - 40):m.start()]): continue
                if re.search(r"(?:сын|сына|брат|брата|внук|отец|(?<![а-я])у)\s*$", before): continue
                main = by_id[vid]["id"]
                if vstem(by_id[vid]["name"]) in home or vstem(vname) in home: continue
                # Род во множественном числе («Елоевых»), не один человек («Амзор Гутнов», «Калоев полагал»).
                if not in_article and not re.search(r"(?<![а-яё])" + re.escape(name[:-1].lower().replace("ё", "е")) + r"(?:ы|ых|ым|ыми)(?![а-яё])", low) \
                        and not re.search(ANCESTOR, low): continue
                if not quote_ok(sent): continue
                key_ = (main,)
                if key_ in found and (found[key_]["doc"] == GUTNOV or did != GUTNOV): continue
                kk = kind_of(sent, rx, name)
                plural = re.search(r"(?<![а-яё])" + re.escape(name[:-1].lower().replace("ё", "е")) + r"(?:ы|ых|ым|ыми)(?![а-яё])", low)
                # Пропущенное село — «жил»; родовое только версия происхождения о роде во множественном числе (Мизур у Елоевых).
                found[key_] = {"linked": main in linked[d["family_id"]], "kind": "rodovoe" if kk == "rodovoe" and is_version(sent) and plural else "zhil", "version": is_version(sent), "village": by_id[vid]["name"], "village_id": main, "as_in_book": vname, "quote": sent, "doc": did, "page": page,
                               "credit": credit(did, page), "url": page if str(page).startswith("http") else docs[did].get("url")}
        if found:
            out.setdefault(name, {"family_id": d["family_id"], "rows": [], "sources": d.get("home_village_sources") or []})["missed"] = list(found.values())
json.dump(out, open(f"{D}/klassy.json", "w"), ensure_ascii=False, indent=1)
print("пропущенных связей", sum(len(v.get("missed", [])) for v in out.values()), "у фамилий", sum(1 for v in out.values() if v.get("missed")))
c = collections.Counter(r["kind"] for v in out.values() for r in v["rows"])
print("фамилий", len(out), "сёл", sum(c.values()), dict(c))
