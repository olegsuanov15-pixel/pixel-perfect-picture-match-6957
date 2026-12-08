"""Проверка и запись результатов пакетного разбора (data/razbor/batch-all/<волна>/results.json).

  SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… python3 scripts/razbor/batch_zapis.py proverka   → docs/batch-razbor.md, data/razbor/batch-all/proverka.json
  … zapis   → связи в lineage_claims как черновики ИИ (status draft, origin ai; на сайте не видны),
              архивные написания фамилий в family_aliases (решение владельца 8.12.2026, п. 1)

Правила (docs/pravila-ironkarta.md, решения владельца 8.12.2026):
- цитата дословно на указанной странице (как content_norm в базе), иначе связь не пишется;
- в цитате названа сама фамилия связи (или имя предка-субъекта);
- связи из родословных схем (цитата без связной фразы) не берутся; города не берутся; Сидамон как предок не публикуется;
- фамилия сопоставляется с каталогом только точным family_key (название, alias или архивное написание из этого же разбора);
- черновики ИИ не одобряются без слова владельца (правило 3): здесь пишутся только draft.
"""
import json, os, re, sys, urllib.request
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from perepisi_sverka import family_key  # noqa: E402
from batch_all import BOOKS, OUT, WAVES, PRICE_IN, PRICE_OUT, PRICE_CACHE_READ, PRICE_CACHE_WRITE, book_pages  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
CITIES = {"владикавказ", "моздок", "тифлис", "ставрополь", "пятигорск", "нальчик", "петербург", "москва", "дербент"}
BANNED_ANCESTORS = {"сидамон"}


def cnorm(t):
    """Как source_pages.content_norm в базе."""
    return re.sub(r"\s+", " ", re.sub(r"([^\W\d_])-\s*\n\s*([^\W\d_])", r"\1\2", t))


def rest(path, body=None, prefer=None):
    url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    H = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    if prefer: H["Prefer"] = prefer
    if body is not None:
        req = urllib.request.Request(f"{url}/rest/v1/{path}", data=json.dumps(body, ensure_ascii=False).encode(), headers=H, method="POST")
        try:
            return urllib.request.urlopen(req).read()
        except urllib.error.HTTPError as e:
            raise SystemExit(f"ошибка {e.code}: {e.read().decode()[:600]}")
    rows, off = [], 0
    while True:
        r = json.load(urllib.request.urlopen(urllib.request.Request(f"{url}/rest/v1/{path}&offset={off}&limit=1000", headers=H)))
        rows += r; off += 1000
        if len(r) < 1000: return rows


def nom(name):
    """«Елоевых» → «Елоевы» (только окончания падежей у фамилий на -ов/-ев/-ин)."""
    return re.sub(r"(ов|ев|ёв|ин)(ых|ым|ыми|а|у|ой)$", r"\1ы", name.strip())


def stem_in(name, quote):
    n = name.lower().replace("ё", "е")
    st = re.sub(r"(овы|евы|ины|ы|и)$", "", n)
    st = st[:max(3, min(6, len(st)))]
    return st in quote.lower().replace("ё", "е")


def load_results():
    res = {}
    for w in WAVES:
        f = OUT / w / "results.json"
        if not f.exists(): continue
        R = json.load(open(f)); ch = json.load(open(OUT / w / "chunks.json"))
        for cid, r in R["results"].items():
            res[cid] = {**r, "book": ch[cid]["book"], "wave": w}
    return res


def asir_rows():
    """family_key → номер строки реестра АС-ИР, где форма стоит в old_russian."""
    rows = {}
    for l in open(ROOT / "sources-library/as-ir-reestr-2023/rows.jsonl"):
        r = json.loads(l)
        for f in r.get("old_russian") or []:
            rows.setdefault(family_key(f), r["row"])
    return rows


def spelling_like(a, b):
    """Написание, а не другое имя: та же первая буква (с учётом Дз/З, Г/К) и похожая основа."""
    import difflib
    sa, sb = [re.sub(r"(овы|евы|ины|ы|и)$", "", x.lower().replace("ё", "е")) for x in (a, b)]
    first = lambda s: {"дз": "з", "дж": "ж"}.get(s[:2], {"к": "г", "т": "д", "у": "в", "ч": "ц"}.get(s[:1], s[:1]))
    return first(sa) == first(sb) and difflib.SequenceMatcher(None, sa, sb).ratio() >= 0.6


def proverka():
    asir = asir_rows()
    fams = rest("families?select=id,name&order=id")
    names = {f["id"]: f["name"] for f in fams}
    byk = {family_key(f["name"]): f["id"] for f in fams}
    for a in rest("family_aliases?select=family_id,alias&order=family_id"):
        byk.setdefault(family_key(a["alias"]), a["family_id"])
    anc = {a["id"]: a["name"] for a in rest("ancestors?select=id,name&order=id")}
    appr = set()
    for c in rest("lineage_claims?select=relation,subject_family_id,subject_ancestor_id,object_family_id,object_ancestor_id&status=eq.approved&order=id"):
        s = names.get(c["subject_family_id"]) or anc.get(c["subject_ancestor_id"]); o = names.get(c["object_family_id"]) or anc.get(c["object_ancestor_id"])
        if s and o: appr.add((s.lower(), c["relation"], o.lower()))

    res = load_results()
    pages = {}
    def page_of(book):
        if book not in pages:
            L = book_pages(book)
            pages[book] = ({p["pp"]: p["page_index"] for p in L}, {p["page_index"]: cnorm(p["content"]) for p in L}, {p["page_index"]: p["pp"] for p in L})
        return pages[book]

    def locate(book, pp, quote):
        by_pp, text, pp_of = page_of(book)
        q = cnorm(quote).strip()
        if len(q) < 15: return None, q
        idx = by_pp.get(pp)
        for i in ([idx, idx + 1, idx - 1] if idx is not None else []) + list(text):
            if i in text and q in text[i]: return i, q
        return None, q

    # 1) архивные написания: сначала они, чтобы связи с ними сошлись с каталогом
    variants, var_key = [], {}
    for cid, r in res.items():
        for v in r.get("variants", []):
            fid = byk.get(family_key(nom(v["family"])))
            var = nom(v["variant"]); k = family_key(var)
            i, q = locate(r["book"], v["printed_page"], v["quote"])
            why = [] if fid else [f"фамилии {v['family']} нет в каталоге"]
            if i is None: why.append("цитата не найдена")
            if not stem_in(var, q): why.append("написания нет в цитате")
            if len(re.sub(r"[^а-яё]", "", var.lower())) < 4: why.append("короче 4 букв")
            if k in byk and byk[k] != fid: why.append(f"совпадает с другой фамилией каталога ({names.get(byk[k])})")
            if k == family_key(names.get(fid, "")): why.append("совпадает с названием")
            if "-" in var: why.append("составная форма (владельцу)")
            if family_key(var) in {family_key("Черкесовы")}: why.append("может быть отдельной фамилией (владельцу)")
            if fid and not spelling_like(var, names[fid]): why.append("другое имя, не написание (владельцу)")
            if fid and k in asir and family_key(names[fid]) in asir and asir[family_key(names[fid])] != asir[k]: why.append(f"своя строка в АС-ИР (№{asir[k]})")
            variants.append({"book": r["book"], "variant": var, "family": names.get(fid, v["family"]), "family_id": fid,
                             "page_index": i, "printed_page": page_of(r["book"])[2][i] if i is not None else v["printed_page"], "quote": q, "ok": not why, "why": why})
            if not why: var_key.setdefault(k, fid)

    def fam_id(name):
        k = family_key(nom(name))
        return byk.get(k) or var_key.get(k)

    claims, stat = [], defaultdict(Counter)
    for cid, r in res.items():
        b = r["book"]
        if "error" in r: stat[b]["ошибка запроса"] += 1; continue
        for c in r.get("claims", []):
            stat[b]["связей"] += 1
            i, q = locate(b, c["printed_page"], c["quote"])
            why = []
            if i is None: why.append("цитата не найдена")
            if not re.search(r"[а-яё]{3,}\s+[а-яё]{3,}", q): why.append("из схемы, без связной фразы")
            if not stem_in(nom(c["subject"]["name"]), q): why.append("субъекта нет в цитате")
            if not stem_in(nom(c["object"]["name"]), q): why.append("объекта нет в цитате")
            for side in ("subject", "object"):
                n = c[side]["name"].strip().lower()
                if n in CITIES: why.append("город")
                if c[side]["type"] == "ancestor" and n in BANNED_ANCESTORS: why.append("Сидамон как предок не публикуется")
            ent = {}
            for side in ("subject", "object"):
                e = c[side]; nm = nom(e["name"]) if e["type"] == "family" else e["name"].strip()
                ent[side] = {"type": e["type"], "name": nm, "family_id": fam_id(nm) if e["type"] == "family" else None}
            sname = names.get(ent["subject"]["family_id"]) or ent["subject"]["name"]
            oname = names.get(ent["object"]["family_id"]) or ent["object"]["name"]
            if (sname.lower(), c["relation"], oname.lower()) in appr: why.append("уже опубликовано")
            ok = not why
            stat[b]["цитата дословно" if i is not None else "цитата не найдена"] += 1
            stat[b]["годится в черновик" if ok else "отсеяно"] += 1
            claims.append({"book": b, "relation": c["relation"], "subject": ent["subject"], "object": ent["object"], "kind": c["kind"],
                           "page_index": i, "printed_page": page_of(b)[2][i] if i is not None else c["printed_page"], "quote": q, "ok": ok, "why": why})
        for p in r.get("people", []):
            stat[b]["людей"] += 1
            i, q = locate(b, p["printed_page"], p["quote"])
            stat[b]["людей: цитата дословно" if i is not None and stem_in(p["person"].split()[0], q) else "людей: цитата не найдена"] += 1
    # стоимость по книгам
    for cid, r in res.items():
        u = r.get("usage") or {}
        stat[r["book"]]["$"] += (u.get("input", 0) * PRICE_IN + u.get("output", 0) * PRICE_OUT +
                                 u.get("cache_read", 0) * PRICE_CACHE_READ + u.get("cache_write", 0) * PRICE_CACHE_WRITE) / 1e6
        stat[r["book"]]["запросов"] += 1
    # дубли: одна связь из одной книги на одной странице — один черновик
    seen = set()
    for c in claims:
        if not c["ok"]: continue
        k = (c["book"], c["subject"]["name"].lower(), c["relation"], c["object"]["name"].lower(), c["page_index"])
        if k in seen: c["ok"] = False; c["why"].append("повтор"); stat[c["book"]]["годится в черновик"] -= 1; stat[c["book"]]["отсеяно"] += 1
        seen.add(k)
    json.dump({"claims": claims, "variants": variants, "stat": stat}, open(OUT / "proverka.json", "w"), ensure_ascii=False, indent=1)
    report(claims, variants, stat)


def report(claims, variants, stat):
    order = [s for w in WAVES.values() for s in w]
    L = ["# Пакетный разбор книг с фамилиями (Sonnet 5.5, пакетный режим)", "",
         "Связи записываются черновиками ИИ (на сайте не видны); одобрение только словом владельца (правила, п. 3). Архивные написания фамилий записываются в варианты написания с источником (решение владельца 8.12.2026).", "",
         "| Книга | Запросов | Стоимость | Связей | Цитата дословно | Годится в черновик | Отсеяно | Людей (Челехсаты) |", "|---|---|---|---|---|---|---|---|"]
    tot = Counter()
    for s in order:
        st = stat.get(s)
        if not st: continue
        L.append(f"| {BOOKS[s]['short']} | {st['запросов']} | ${st['$']:.2f} | {st['связей']} | {st['цитата дословно']} | {st['годится в черновик']} | {st['отсеяно']} | {st['людей'] or ''} |")
        for k, v in st.items(): tot[k] += v
    L.append(f"| **Всего** | {tot['запросов']} | ${tot['$']:.2f} (+ проба $0.36) | {tot['связей']} | {tot['цитата дословно']} | {tot['годится в черновик']} | {tot['отсеяно']} | {tot['людей'] or ''} |")
    why = Counter(w for c in claims for w in c["why"])
    L += ["", "Почему отсеяно (одна связь может иметь несколько причин): " + "; ".join(f"{k} {n}" for k, n in why.most_common()), ""]
    ok_v = [v for v in variants if v["ok"]]
    L += [f"## Архивные написания фамилий: {len(ok_v)} годных из {len(variants)}", "", "| Фамилия каталога | Написание | Источник |", "|---|---|---|"]
    for v in sorted({(v["family"], v["variant"], BOOKS[v["book"]]["short"], v["printed_page"]) for v in ok_v}):
        L.append(f"| {v[0]} | {v[1]} | {v[2]}, с. {v[3]} |")
    (ROOT / "docs/batch-razbor.md").write_text("\n".join(L) + "\n")
    print("\n".join(L[:30]))


def zapis():
    P = json.load(open(OUT / "proverka.json"))
    rows = []
    for c in P["claims"]:
        if not c["ok"] or not c["page_index"]: continue
        b = BOOKS[c["book"]]
        rel = c["relation"]
        s, o = dict(c["subject"]), dict(c["object"])
        if rel == "descends_from" and s["type"] == "family" and o["type"] == "family":
            rel = "branched_from"                     # «фамилия от фамилии» в базе — branched_from
        if rel == "descends_from" and s["type"] == "ancestor":
            o["family_id"] = None                    # «предок от фамилии» у черновика только по именам (ограничения таблицы)
        def key(e): return e["family_id"] or "n:" + e["name"].lower()
        if key(s) == key(o): continue                # связь фамилии с самой собой не пишем
        c = {**c, "subject": s, "object": o}
        r = {"relation": rel, "source_document_id": b["id"], "source_page_index": c["page_index"],
             "page": str(c["printed_page"]), "quote": c["quote"], "origin": "ai", "status": "draft",
             "reason": f"пакетный разбор 8.12.2026, {c['kind']}",
             }
        for side in ("subject", "object"):
            e = c[side]
            r[f"{side}_family_id"] = e["family_id"] or None
            r[f"{side}_name"] = e["name"]
        rows.append(r)
    for i in range(0, len(rows), 40):
        rest("lineage_claims?on_conflict=draft_key", rows[i:i + 40], "resolution=ignore-duplicates,return=minimal")
    al = {}
    for v in P["variants"]:
        if v["ok"]:
            al.setdefault((v["family_id"], v["variant"].lower()), {"family_id": v["family_id"], "alias": v["variant"],
                          "source": f"{BOOKS[v['book']]['short']}, с. {v['printed_page']} (архивное написание)"})
    if al:
        rest("family_aliases?on_conflict=alias", list(al.values()), "resolution=ignore-duplicates,return=minimal")
    print(f"черновиков связей отправлено {len(rows)}, вариантов написания {len(al)}")


PEOPLE_BOOKS = {"chelekhsaty-osetiya-i-osetiny-2009", "gutnov-osetinskie-familii-2012", "gutnov-veka-i-lyudi-1-2001", "gutnov-veka-i-lyudi-2-2004"}
# назван в книге из-за суда или преступления: не показываем (правила, п. 4)
CRIME = re.compile(r"суд|осужд|приговор|преступ|убий|убил|убит[ыо]? им|разбо|грабе|граби|казн|каторг|ссыл|арест|абрек|расстрел|тюрьм|заключ", re.I)


def lyudi():
    """Известные представители (Челехсаты, Гутнов) → notable_people, status draft; отчёт data/razbor/batch-all/lyudi.json."""
    fams = rest("families?select=id,name&order=id")
    byk = {family_key(f["name"]): f["id"] for f in fams}
    for a in rest("family_aliases?select=family_id,alias&order=family_id"):
        byk.setdefault(family_key(a["alias"]), a["family_id"])
    res = load_results(); pages = {}
    rows, skipped = {}, []
    for r in res.values():
        b = r["book"]
        if b not in PEOPLE_BOOKS: continue
        if b not in pages:
            L = book_pages(b)
            pages[b] = ({p["pp"]: p["page_index"] for p in L}, {p["page_index"]: cnorm(p["content"]) for p in L}, {p["page_index"]: p["pp"] for p in L})
        by_pp, text, pp_of = pages[b]
        for p in r.get("people", []):
            q = cnorm(p["quote"]).strip(); i = by_pp.get(p["printed_page"])
            found = next((j for j in ([i, i + 1, i - 1] if i is not None else []) if j in text and len(q) >= 15 and q in text[j]), None)
            fid = byk.get(family_key(nom(p["family"])))
            why = []
            if found is None: why.append("цитата не найдена")
            if not fid: why.append(f"фамилии {p['family']} нет в каталоге")
            if CRIME.search(p["about"] + " " + q): why.append("суд, преступление или наказание")
            if not any(stem_in(w, q) for w in p["person"].split() if len(w) > 2): why.append("человека нет в цитате")
            if found is not None and found < 1: why.append("страница 0")
            item = {"book": b, "person": p["person"].strip(), "family": p["family"], "years": y if (y := (p["years"] or "").strip()) and len(y) <= 40 and re.search(r"\d{3,4}", y) else None,
                    "about": re.sub(r"\s+[—–]\s+", ", ", p["about"].strip()), "quote": q}
            if why: skipped.append({**item, "why": why}); continue
            rows.setdefault((fid, item["person"].lower(), BOOKS[b]["id"]), {
                "family_id": fid, "person": item["person"], "years": item["years"], "about": item["about"][:600], "quote": q,
                "source_document_id": BOOKS[b]["id"], "source_page_index": found, "page": str(pp_of[found]), "status": "draft"})
    have = {(x["family_id"], x["person"].lower(), x["source_document_id"]) for x in rest("notable_people?select=family_id,person,source_document_id&order=id")}
    rows = [v for k, v in rows.items() if k not in have]
    for i in range(0, len(rows), 100):
        rest("notable_people?select=id", rows[i:i + 100], "return=minimal")
    json.dump({"written": rows, "skipped": skipped}, open(OUT / "lyudi.json", "w"), ensure_ascii=False, indent=1)
    print(f"людей записано {len(rows)}, отсеяно {len(skipped)}:", Counter(w for s in skipped for w in s["why"]).most_common())


if __name__ == "__main__":
    {"proverka": proverka, "zapis": zapis, "lyudi": lyudi}[sys.argv[1]]()
