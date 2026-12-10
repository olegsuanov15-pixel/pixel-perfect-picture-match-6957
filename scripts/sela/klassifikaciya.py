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
        prev = text[max(s, e - 4):e]
        if re.search(r"(?:\s|^)(?:с|г|гг|ст|р|им|см|т|вв|ок|д|сс|кн|А|Б|В|Г|Д|Е|Ж|З|И|К|Л|М|Н|О|П|Р|С|Т|У|Ф|Х|Ц|Ч|Ш|Э|Ю|Я)\.$", prev):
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

def kind_of(sent, v, own=""):
    """Вид связи села v с родом в предложении sent (уже очищенном)."""
    s = sent.replace("ё", "е")
    own = own.lower().replace("ё", "е")
    m = v.search(s)
    if not m: return None
    before = s[max(0, m.start() - 60):m.start()].lower()
    after = s[m.end():m.end() + 80].lower()
    low = s.lower()
    # Отрицание и живые рассказчики: такую фразу не берём как происхождение.
    if re.search(r"[А-ЯЁ][а-яё]+(?:ович|евич|овн|евн|ичн)(?:а|у|ем|е|ой|ы)?(?![а-яё])", s):
        return "zhil"
    # Перечень людей поимённо (списки поселенцев) — не про происхождение рода.
    if len(re.findall(r"[А-ЯЁ][а-яё]+\s+[А-ЯЁ][а-яё]+(?:ов|ев|ин)(?![а-яё])", s)) >= 3:
        return "zhil"
    if re.search(r"не\s+(?:могут|может|являются|был[иа]?)\b[^.]{0,90}(выход|родом|основ)", low) or re.search(r"-летн|ныне прожива|ныне живущ", low):
        return "zhil"
    if re.search(FROM_MOVE + r"\s+(?:\S+\s+){0,2}(?:в|во)\s+(?:с\.|сел\w*|аул\w*|селени\w*)?\s*$", before):
        return "pereselenie"
    # «выходцы из X», «родом из X», «из с. X перебрался предок»
    if re.search(r"(выход\w*|родом|происход\w*|вышл\w*|вышед\w*)\s+из\s+(?:\S+\s+){0,2}$", before):
        return "rodovoe"
    # Другая фамилия — подлежащее фразы («Загаловы … из Нара переселились»): не про наш род.
    others = [w for w in re.findall(r"(?<![а-яё])([А-ЯЁ][а-яё]+(?:вы|ны|ты))(?![а-яё])", s) if not w.lower().startswith(own[:4])]
    if others and not re.search(r"(?<![а-яё])" + re.escape(own[:4]), low) and not re.search(GROUP, low):
        return "zhil"
    late = re.search(r"(?<!\d)1[89]\d\d(?!\d)", s) and not re.search(r"основал\w*|основав\w*|заложи\w*|назвав", low)
    if late and re.search(r"(?<![а-я])из\s+(?:\S+\s+){0,2}$", before):
        return "zhil"
    if re.search(r"(?<![а-я])из\s+(?:с\.|сел\w*|аул\w*|селени\w*|деревни)?\s*$", before) and re.search(FROM_MOVE, low) and (re.search(GROUP, low) or re.search(r"(?<![а-я])\w+вы(?![а-я])", s)):
        return "rodovoe"
    # «назвав его X», «основали X»
    if re.search(r"(назвав\w*|назвал\w*|основал\w*|основав\w*|заложи\w*)\s+(?:\S+\s+){0,3}$", before):
        return "rodovoe"
    # «предок … жил/поселился/обосновался в X»
    if re.search(r"(?<![а-я])во?\s+(?:с\.|сел\w*|аул\w*|селени\w*|местност\w*)?\s*$", before):
        if re.search(ANCESTOR, low) and re.search(r"(?:жил\w*|" + ORIGIN_VERB + ")", before + " " + after[:40]):
            return "rodovoe"
        if re.search(ORIGIN_VERB, before[-40:]) and re.search(ANCESTOR, low):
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
                # «Туда из с. Ксурт перебрался предок»: «туда» — село из прошлого предложения.
                res[v].append((k, sent, GUTNOV, page_at(GUTNOV, s)))
            if re.match(r"(Туда|Сюда|Там|Здесь)\b", sent) and re.search(ANCESTOR, sent.lower()) and re.search(FROM_MOVE + "|" + ORIGIN_VERB, sent.lower()) and i:
                prev = clean(gtext[sents[i - 1][0]:sents[i - 1][1]])
                for v, rx in vres.items():
                    if rx.search(prev.replace("ё", "е")) and not rx.search(sent.replace("ё", "е")):
                        res[v].append(("rodovoe", prev + " " + sent, GUTNOV, page_at(GUTNOV, sents[i - 1][0])))
    # 2) остальные книги: фамилия в том же предложении
    for did, (text, _) in texts.items():
        if did == GUTNOV: continue
        for m in fst.finditer(text):
            a = max(0, text.rfind(".", 0, max(0, m.start() - 1)) + 1)
            b = text.find(".", m.end())
            b = len(text) if b < 0 else b + 1
            sent = clean(text[a:b])
            if len(sent) > 400: continue
            for v, rx in vres.items():
                if rx.search(sent.replace("ё", "е")):
                    res[v].append((kind_of(sent, rx, name), sent, did, page_at(did, a)))
    return res

from importlib.machinery import SourceFileLoader
def split_names(raw):
    raw = re.sub(r"\s[—–]\s.*$", "", raw)
    raw = re.sub(r"\([^)]*\)", " ", raw)
    return [x.strip() for x in re.split(r"\s*(?:→|,|;|\bили\b)\s*", raw) if x.strip() and not re.search(r"ущель|обществ|район", x)]

RANK = {"rodovoe": 0, "pereselenie": 1, "zhil": 2}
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
            rows.append({
                "raw": raw, "village": n,
                "kind": best[0] if best else None,
                "quote": best[1] if best else None,
                "doc": best[2] if best else None,
                "page": best[3] if best else None,
                "credit": credit(best[2], best[3]) if best else None,
                "url": (best[3] if str(best[3]).startswith("http") else docs[best[2]].get("url")) if best else None,
                "order": (0 if best and best[0] == "rodovoe" and re.search(r"(?<![а-я])из\s+(?:\S+\s+){0,2}$", best[1].replace("ё", "е")[:vre(n).search(best[1].replace("ё", "е")).start()].lower()[-40:]) else 1) if best else None,
                "others": [{"kind": h[0], "credit": credit(h[2], h[3])} for h in uniq[1:4]],
            })
    out[fam["name"]] = {"family_id": d["family_id"], "rows": rows, "sources": d.get("home_village_sources") or []}
json.dump(out, open(f"{D}/klassy.json", "w"), ensure_ascii=False, indent=1)
c = collections.Counter(r["kind"] for v in out.values() for r in v["rows"])
print("фамилий", len(out), "сёл", sum(c.values()), dict(c))
