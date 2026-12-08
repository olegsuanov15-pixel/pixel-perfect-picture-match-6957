"""Разбор Марзоев «Фамилии Осетии», вып. 1–6: статьи о фамилиях → сёла, где жили люди этой фамилии в документах XIX в.

Запуск (план без записи):
  SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… python3 scripts/razbor/marzoev.py <папка выгрузки каталога> 4 [1 2 3 5 6]
Запись связок «фамилия — село» (только в family_villages, сайт их пока не читает):
  … --write

Правила (docs/pravila-ironkarta.md):
- фамилия статьи сверяется с каталогом только точным family_key (название или alias); похожее не склеивается;
- село берётся, только если в том же отрывке (±300 знаков) стоит слово с основой фамилии статьи
  («жителя аула Цимити … Бази Гапоева»); такие связи помечены how = «рядом с фамилией»;
- село сверяется с таблицей villages (название или вариант); не найденное село идёт списком, не создаётся;
- имена людей из документов в результат не пишутся: только фамилия, село, страница и короткий отрывок для сверки.
"""
import json, os, re, sys, urllib.request, urllib.error
from collections import defaultdict, Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from perepisi_sverka import family_key, same_village  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
VOL = {"1": "marzoev-familii-osetii-1-2023", "2": "marzoev-familii-osetii-2-2023", "3": "marzoev-familii-osetii-3-2023",
       "4": "marzoev-familii-osetii-4-2024", "5": "marzoev-familii-osetii-5-2025", "6": "marzoev-familii-osetii-6-2025"}
YEAR = {"1": 2023, "2": 2023, "3": 2023, "4": 2024, "5": 2025, "6": 2025}
CITIES = {"владикавказ", "моздок", "тифлис", "ставрополь", "пятигорск", "нальчик", "петербург", "москва", "кр"}
PLACE = re.compile(r"(?:аул[аеу]?|аулов|селени[яеию]|поселени[яеи]|сел\.|с\.|сел[аеоу]|хутор[ае]?|сс\.)\s+"
                   r"([А-ЯЁ][а-яёæ\-]+(?:[\s\-][А-ЯЁ][а-яёæ]+)?)")
TITLE = re.compile(r"^(?:Куртатинские\s+таубии|Баделята|Царгасата|Тагиата|Алдары|Туальские\s+\w+|Алагирские\s+\w+)?\s*"
                   r"([А-ЯЁ][а-яё\-]+(?:ы|и))\s*(?:\(([А-ЯЁ][а-яё\-]+(?:ы|и))\))?[\s.]*\.{3,}\s*(\d{1,3})\s*$")
HEAD = re.compile(r"^([А-ЯЁ]{3,}(?:ОВЫ|ЕВЫ|ИНЫ|ТЫ|ТИ|АТЫ))$")


def load(slug):
    return [json.loads(l) for l in open(ROOT / "sources-library" / slug / "pages.jsonl")]


def articles(pages):
    """[(start_printed, [фамилии из заголовка])] по оглавлению; если фамилий в оглавлении нет — по заголовкам на страницах."""
    idx = [p["page_index"] for p in pages if re.search(r"СОДЕРЖАНИЕ|ОГЛАВЛЕНИЕ", p["content"])]
    text = "\n".join(pages[i]["content"] for i in range(idx[-1], len(pages))) if idx else ""
    res, buf = [], ""
    for line in text.splitlines():
        line = (buf + " " + line).strip() if buf else line.strip()
        buf = ""
        if line and "...." not in line and not re.search(r"\d\s*$", line) and len(line) < 80 and re.match(r"^[А-ЯЁ][а-яё]", line):
            buf = line; continue
        m = TITLE.match(line)
        if m and not m.group(1).isupper():
            res.append((int(m.group(3)), [n for n in (m.group(1), m.group(2)) if n]))
    if len(res) >= 3:
        return sorted(res), "оглавление"
    seen = set()
    for p in pages:
        for line in p["content"].splitlines()[:6]:
            m = HEAD.match(line.strip())
            if m and m.group(1) not in seen and p["printed_page"].isdigit():
                seen.add(m.group(1)); res.append((int(p["printed_page"]), [m.group(1).capitalize()]))
    return sorted(res), "заголовки на страницах"


CONS = re.compile(r"[^бвгджзклмнпрстфхцчшщ]")


def skel(stem):
    return re.sub(r"(.)\1+", r"\1", CONS.sub("", stem.lower().replace("ё", "е")))


def stem_of(fam):
    return re.sub(r"(овы|евы|ёвы|ины|ы|и)$", "", fam.lower())


def near_family(window, fam):
    st = stem_of(fam); sk = skel(st)
    for w in re.findall(r"[А-ЯЁ][а-яё]+", window):
        wl = w.lower()
        ws = re.sub(r"(ова|ева|ов|ев|ых|ым|ыми|а|у|е|ы|ой|ом)$", "", wl)
        if wl.startswith(st[:max(4, len(st) - 1)]) or (len(sk) >= 3 and ws[:1] == st[:1] and skel(ws) == sk):
            return True
    return False


def word_keys(window):
    """family_key каждого слова-фамилии в отрывке: «Доцоева», «Доцоевых», «Ревазову» → ключ как у «Доцоевы»."""
    keys = set()
    for w in re.findall(r"[А-ЯЁ][а-яё]+(?:ов|ев|ин)[а-яё]{0,3}", window):
        base = re.sub(r"(ов|ев|ин)(ых|ым|ыми|ой|ою|у|е|ом|а|ы)?$", r"\1ы", w)
        keys.add(family_key(base))
    return keys


def kolena(pages, byp, byk, vill, have):
    """Выпуск без статей по фамилиям (вып. 5): село ↔ фамилия, только если точное написание фамилии из каталога
    стоит не дальше 150 знаков от названия села."""
    found = defaultdict(lambda: defaultdict(lambda: {"pages": set(), "snip": None}))
    unknown = Counter()
    for p in pages:
        if not p["printed_page"].isdigit(): continue
        pg = int(p["printed_page"]); t = p["content"].replace("\n", " ")
        for m in PLACE.finditer(t):
            place = m.group(1).split()[0].rstrip("-")
            if place.lower() in CITIES: continue
            fams = {x for k in word_keys(t[max(0, m.start() - 150): m.end() + 150]) for x in byk.get(k, set())}
            if not fams: continue
            cands = [v for v in vill if same_village(v["name"], place) == "точно"]
            if len({v["id"] for v in cands}) != 1:
                unknown[place] += 1; continue
            v = cands[0]
            for fid, fname in fams:
                d = found[(fid, fname)][(v["id"], v.get("alias_of") or v["name"], v["qualifier"])]
                d["pages"].add(pg)
                d["snip"] = d["snip"] or re.sub(r"\s+", " ", t[max(0, m.start() - 60): m.end() + 40]).strip()
    arts = [{"title": fname, "pages": "по всему выпуску", "catalog": [fname], "family_ids": [fid],
             "villages": [{"village_id": k[0], "village": k[1] + (f" ({k[2]})" if k[2] else ""), "pages": sorted(d["pages"]),
                           "snip": d["snip"], "already": [(fid, k[0]) in have]} for k, d in vs.items()]}
            for (fid, fname), vs in sorted(found.items(), key=lambda x: x[0][1])]
    return {"articles": arts, "unknown_places": unknown, "how_articles": "по коленам, фамилия рядом с селом"}


def rest(path):
    url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    req = urllib.request.Request(f"{url}/rest/v1/{path}", headers={"apikey": key, "Authorization": f"Bearer {key}"})
    return json.load(urllib.request.urlopen(req))


def main(catdir, vols, write):
    fams = json.load(open(Path(catdir) / "cat-families.json"))
    aliases = json.load(open(Path(catdir) / "cat-family_aliases.json"))
    byk = defaultdict(set)
    for f in fams: byk[family_key(f["name"])].add((f["id"], f["name"]))
    names = {f["id"]: f["name"] for f in fams}
    for a in aliases: byk[family_key(a["alias"])].add((a["family_id"], names.get(a["family_id"], "?")))
    vill = rest("villages?select=id,name,qualifier&limit=10000")
    for a in rest("village_aliases?select=village_id,alias&limit=10000"):
        v = next(x for x in vill if x["id"] == a["village_id"]); vill.append({**v, "name": a["alias"], "alias_of": v["name"]})
    have = {(r["family_id"], r["village_id"]) for r in rest("family_villages?select=family_id,village_id&limit=20000")}

    report = {}
    for vol in vols:
        pages = load(VOL[vol]); byp = {p["printed_page"]: p for p in pages if p["printed_page"]}
        arts, how_arts = articles(pages)
        if not arts:
            out = kolena(pages, byp, byk, vill, have); report[vol] = out
            n_v = sum(len(a["villages"]) for a in out["articles"])
            print(f"вып. {vol}: статей по фамилиям нет, разбор по коленам: фамилий каталога рядом с сёлами {len(out['articles'])}, "
                  f"связок {n_v}, из них уже есть {sum(1 for a in out['articles'] for v in a['villages'] if any(v['already']))}")
            continue
        out = {"articles": [], "unknown_places": Counter(), "how_articles": how_arts}
        for i, (start, titles) in enumerate(arts):
            end = arts[i + 1][0] - 1 if i + 1 < len(arts) else start + 40
            cat = sorted({x for t in titles for x in byk.get(family_key(t), set())})
            found = defaultdict(lambda: {"pages": set(), "snip": None})
            for pg in range(start, end + 1):
                p = byp.get(str(pg))
                if not p: continue
                t = p["content"].replace("\n", " ")
                for m in PLACE.finditer(t):
                    place = m.group(1).split()[0].rstrip("-")
                    if place.lower() in CITIES: continue
                    win = t[max(0, m.start() - 300): m.end() + 300]
                    if not any(near_family(win, tt) for tt in titles): continue
                    cands = [v for v in vill if same_village(v["name"], place) == "точно"]
                    ids = {v["id"] for v in cands}
                    if len(ids) != 1:
                        out["unknown_places"][place if not ids else f"{place} (несколько сёл: {', '.join(sorted({v['name'] + (' (' + v['qualifier'] + ')' if v['qualifier'] else '') for v in cands}))})"] += 1
                        continue
                    v = cands[0]; key = (v["id"], v.get("alias_of") or v["name"], v["qualifier"])
                    found[key]["pages"].add(pg)
                    if not found[key]["snip"]:
                        s = t[max(0, m.start() - 60): m.end() + 40]
                        found[key]["snip"] = re.sub(r"\s+", " ", s).strip()
            out["articles"].append({
                "title": " / ".join(titles), "pages": f"{start}–{end}", "catalog": [n for _, n in cat],
                "family_ids": [i for i, _ in cat],
                "villages": [{"village_id": k[0], "village": k[1] + (f" ({k[2]})" if k[2] else ""),
                              "pages": sorted(d["pages"]), "snip": d["snip"],
                              "already": [bool((fid, k[0]) in have) for fid, _ in cat]} for k, d in found.items()]})
        report[vol] = out
        n_cat = sum(1 for a in out["articles"] if a["catalog"])
        n_v = sum(len(a["villages"]) for a in out["articles"])
        n_conf = sum(1 for a in out["articles"] for v in a["villages"] if any(v["already"]))
        print(f"вып. {vol}: статей {len(out['articles'])} ({how_arts}), в каталоге {n_cat}, связок «фамилия — село» {n_v}, "
              f"из них уже есть на сайте или в переписях {n_conf}, мест без однозначного села {sum(out['unknown_places'].values())}")
    for v in report.values(): v["unknown_places"] = v["unknown_places"].most_common()
    Path(ROOT / "data/razbor").mkdir(exist_ok=True)
    json.dump(report, open(ROOT / "data/razbor/marzoev.json", "w"), ensure_ascii=False, indent=1)
    if write:
        post(report)


def post(report):
    url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    H = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json",
         "Prefer": "resolution=ignore-duplicates,return=minimal"}
    rows = []
    for vol, r in report.items():
        if r["how_articles"].startswith("по коленам"):
            print(f"вып. {vol}: связки по коленам не пишутся, только список на проверку владельцу"); continue
        src = f"Марзоев (сост.) «Фамилии Осетии», вып. {vol} ({YEAR[vol]})"
        for a in r["articles"]:
            for fid in a["family_ids"]:
                for v in a["villages"]:
                    rows.append({"family_id": fid, "village_id": v["village_id"], "source": src,
                                 "page": ", ".join(map(str, v["pages"])), "site_name": None})
    for i in range(0, len(rows), 500):
        req = urllib.request.Request(f"{url}/rest/v1/family_villages?on_conflict=family_id,village_id,source",
                                     data=json.dumps(rows[i:i + 500], ensure_ascii=False).encode(), headers=H, method="POST")
        try:
            urllib.request.urlopen(req)
        except urllib.error.HTTPError as e:
            raise SystemExit(f"ошибка {e.code}: {e.read().decode()[:500]}")
    print(f"записано связок: {len(rows)}")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--write"]
    main(args[0], args[1:] or ["4"], "--write" in sys.argv)
