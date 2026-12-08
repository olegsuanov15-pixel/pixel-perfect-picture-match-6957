#!/usr/bin/env python3
"""Разбор переписей скриптом, без ИИ (решение владельца 8.12.2026).

Посемейные списки 1886 (тт. 1–6, 8, 9) и «Именной список… 1863 года».
На выходе только фамилия, село, дворы, том, страница. Имён людей нет (правило 1).
Выход: data/razbor/perepisi.json (в .gitignore).

1886: глава двора — строка «ФАМИЛИЯ Имя Отчество», возраст «(N лет)» на той же строке
      или «В N лет» в следующих строках (т. 1). Список села кончается строкой
      «…1886 года, сел. X» / «в селении X»: все дворы до неё относятся к этому селу.
1863: заголовок «АУЛ X», главы дворов «N. Имя Фамилия».
"""
import json, re, sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LIB = ROOT / "sources-library"
VOLS = {"1": "t1-2011", "2": "t2-2013", "3": "t3-2014", "4": "t4-2016", "5": "t5-2017",
        "6": "t6-2020", "8": "t8-2022", "9": "t9-2023"}

HEAD_1886 = re.compile(r"^\W{0,4}\s*(?:[а-яё]{1,2}\s+)?([А-ЯЁ]{3,}(?:-[А-ЯЁ]{2,})?)\s+([А-ЯЁ][а-яё]+)\s+([А-ЯЁ][а-яё]+)\s*(.*)$")
AGE_INLINE = re.compile(r"^\(?\s*\d{1,3}\s*(?:лет|год)")
AGE_NEXT = re.compile(r"^\W{0,3}\s*В?\s*\d{1,3}\s*(?:лет|год)")
CLOSE_1886 = re.compile(r"1886\s*года[,.]?\s*(?:в\s+)?(?:сел(?:ении|ение|\.)?|аул[еа]?|с\.)\s*([А-ЯЁ][А-Яа-яЁё\-]+(?:\s+[А-ЯЁ][а-яё\-]+)?)")
CLOSE_ALT = re.compile(r"(?:^|\s)в\s+селении\s+([А-ЯЁ][а-яё\-]+(?:\s+[А-ЯЁ][а-яё\-]+)?)")
# Сёла каждого тома по его оглавлению/предисловию, в порядке списков.
SELA = {
 "1": "Даргавс,Верхний Кобан,Нижний Кобан,Хуссар Хинцаг,Цагат Хинцаг,Хуссар Ламардон,Цагат Ламардон,Какадур,Джимара,Гизель",
 "2": "Батако,Заманкул,Зильги,Дарг-Кох",
 "3": "Карджин,Тулатово,Хумалаг,Шанаево,Эльхотово",
 "4": "Даллагкау,Барзикау,Дзуарикау,Гули,Дзивгис,Ацонага,Джизи,Верхний Карца,Нижний Карца,Чша,Барз,Бахтылазгар,Март,Ногкау,Хидикус,Лац,Цимити,Урикау,Кадат,Харисджин,Кора,Хилак",
 "5": "Ардон,Кадгарон",
 "6": "Цамад,Дагом,Донисар,Урсдон,Нижний Унал,Верхний Унал,Халиста,Джими,Биз,Архон,Дей,Луар,Цус,Салугардан,Бирагзанг,Кора,Урсдон,Карагач,Синдзикау,Тамиск",
 "8": "Верхний Зарамаг,Нижний Зарамаг,Цми,Тоборза,Цебат,Гори,Магали,Худисан,Абайтикау,Суарх,Байком,Зригата,Кесатикау,Ногкау,Пуриат,Хусмасыг,Нар,Цемца,Цес,Скасан,Эспе,Бабиат,Гадзат,Саубин,Регах,Ельгона,Гуркумта,Дзриса,Сахсат,Ецна,Синдзисар,Тапанкау,Слас,Тибсли,Цасем,Беритикау,Дзасих,Казатикау,Таугазтикау,Хозитикау,Бирагтикау,Гинат,Камах,Скадта,Потикау,Сирнадт,Верхний Тиб,Нижний Тиб,Тибцина,Сатат,Тли,Калиат,Кадисар,Лисри,Згил,Калак",
 "9": "Камунта,Галиат,Дунта,Хунсар,Донифарс,Кумбулта,Лезгор,Новоурухское,Текаево,Каражаево,Магометанское,Дур-Дур,Стыр-Дигор,Куссу,Ахсаргин,Одола,Моска,Новокау,Дзинага,Гулар,Ахсау",
}
END_1886 = re.compile(r"(?i)(?:настоящий\s+(?:посемейный\s+)?список\s+составлен|итоговая\s+запись)")
# Название села в самой итоговой записи: дата и место составления или «в сел. X числится».
PLACE_1886 = [re.compile(r"(?i)дня\s+1886\s*года[,.\s]*(?:в\s+)?(?:сел(?:ении|ение|е|о)?\.?|аул[еа]?|с\.)\s*([А-ЯЁA-Z][^,.;:\n]{2,30})"),
              re.compile(r"(?i)1886\s*года[,\s]+(?:в\s+)?(?:сел\.?|с\.)\s*([А-ЯЁ][^,.;:\n]{2,30}?)\s+(?:числ|окладн)"),
              re.compile(r"(?i)числ\w+\s+в\s+(?:сел\.?|с\.)\s*([А-ЯЁ][^,.;:\n]{2,30}?)\s+окладн")]


def stem(name):
    w = re.sub(r"[^а-яё]", "", name.lower().replace("верхний", "в").replace("нижний", "н"))
    return w[:5]


def find_village(text, sela):
    """Название села из списка тома в тексте итоговой записи (по основе: «Ардонском» → Ардон)."""
    low = text.lower()
    best = None
    for name in sela:
        parts = name.lower().split()
        key = parts[-1][:5] if len(parts[-1]) >= 5 else parts[-1]
        if re.search(r"(?<![а-яё])" + re.escape(key), low):
            if len(parts) > 1 and not re.search(r"(?<![а-яё])(" + parts[0][:3] + r"|" + parts[0][0] + r"\.)", low):
                continue
            if best is None or len(name) > len(best):
                best = name
    return best

NOT_SURNAME = {"СВЕДЕНИЯ", "ИТОГОВАЯ", "ЗАПИСЬ", "ПОСЕМЕЙНЫЙ", "СПИСОК", "ВЛАДИКАВКАЗСКОГО", "ОКРУГА", "ТЕРСКОЙ", "ОБЛАСТИ"}

AUL_1863 = re.compile(r"^\s*(?:АУЛ|СЕЛЕНИЕ|СЕЛО|АУЛЫ)\s+([А-ЯЁ][А-ЯЁ\-\s]{2,40}?)\s*$")
HEAD_1863 = re.compile(r"^\s*\d{1,3}\.\s*([А-ЯЁ][а-яё]+)\s+([А-ЯЁ][а-яё]+(?:-[А-ЯЁ][а-яё]+)?)\s*(?:/.*)?$")


def plural(s):
    """Беркисаев → Беркисаевы, ЧЖИЕВ → Чжиевы. Иные окончания не трогаем."""
    s = s.capitalize() if s.isupper() else s
    s = "-".join(p.capitalize() for p in s.split("-")) if "-" in s else s
    return s + "ы" if re.search(r"(ов|ев|ёв|ин|ын)$", s) else s


def pages(slug):
    return [json.loads(l) for l in open(LIB / slug / "pages.jsonl", encoding="utf-8")]


def parse_1886(tom):
    """Дворы до итоговой записи относятся к селу этого списка. Село из строки места составления
    в итоговой записи («…дня 1886 года, сел. X»), иначе следующее по оглавлению (how = «по порядку»)."""
    slug = f"posemeynye-spiski-1886-{VOLS[tom]}"
    sela = SELA[tom].split(",")
    pend, out, closes, pos = [], [], [], -1
    for p in pages(slug):
        lines = p["content"].splitlines()
        for i, line in enumerate(lines):
            m = HEAD_1886.match(line)
            if m and m.group(1) not in NOT_SURNAME:
                rest = m.group(4).strip()
                ok = tom == "1" or AGE_INLINE.match(rest) or any(AGE_NEXT.match(x) for x in lines[i + 1:i + 9])
                if ok:
                    pend.append((plural(m.group(1)), p["page_index"], p.get("printed_page")))
            if pend and END_1886.search(line):
                ctx = "\n".join(lines[max(0, i - 2):i + 25])
                named = None
                for rx in PLACE_1886:
                    for mm in rx.finditer(ctx):
                        named = find_village(mm.group(1), sela)
                        if named: break
                    if named: break
                if named:
                    village, how = named, "назван в итоге"
                    pos = max(pos, sela.index(named))
                else:
                    pos += 1
                    village, how = (sela[pos], "по порядку") if pos < len(sela) else ("?", "нет в оглавлении")
                closes.append((village, how, len(pend)))
                for sur, idx, pp in pend:
                    out.append({"surname": sur, "village": village, "how": how, "tom": tom, "page_index": idx, "page": pp})
                pend = []
    return out, pend, closes


def parse_1863():
    slug = "marzoev-gabolaev-imennoy-spisok-1863-2021"
    out, aul, auls = [], None, 0
    for p in pages(slug):
        for line in p["content"].splitlines():
            a = AUL_1863.match(line)
            if a:
                aul = a.group(1).strip().title(); auls += 1; continue
            h = HEAD_1863.match(line)
            if h and aul:
                out.append({"surname": plural(h.group(2)), "village": aul, "how": "заголовок аула", "tom": "1863",
                            "page_index": p["page_index"], "page": p.get("printed_page")})
    return out, auls


def main():
    rows, stat = [], {}
    for tom in VOLS:
        r, lost, closes = parse_1886(tom)
        rows += r
        stat[f"1886 т. {tom}"] = {"дворов": len(r), "списков": len(closes), "сёл в оглавлении": len(SELA[tom].split(",")),
                                  "село названо в итоге": sum(1 for c in closes if c[1] == "назван в итоге"),
                                  "без итога в конце": len(lost), "списки": [f"{v} ({h}, {n})" for v, h, n in closes]}
    r, a = parse_1863()
    rows += r
    stat["1863"] = {"дворов": len(r), "аулов": a}
    agg = defaultdict(lambda: {"dvory": 0, "pages": set()})
    for x in rows:
        k = (x["surname"], x["village"], x["tom"], x["how"])
        agg[k]["dvory"] += 1
        agg[k]["pages"].add(x["page"] or str(x["page_index"]))
    table = [{"surname": s, "village": v, "tom": t, "how": h, "dvory": d["dvory"],
              "pages": sorted(d["pages"], key=lambda z: (len(z), z))} for (s, v, t, h), d in sorted(agg.items())]
    dst = ROOT / "data" / "razbor"; dst.mkdir(parents=True, exist_ok=True)
    (dst / "perepisi.json").write_text(json.dumps({"stat": stat, "rows": table}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(stat, ensure_ascii=False, indent=1))
    print("строк фамилия×село×том:", len(table), "фамилий:", len({x["surname"] for x in table}))


if __name__ == "__main__":
    main()
