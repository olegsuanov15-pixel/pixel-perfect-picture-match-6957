"""Шаг 3 (26.12): написания из таблицы Челехсаты (с. 867–872, 885–904) и реестра АС-ИР.

Ничего не пишет в базу. Строит записи «формы, которые источник приравнивает», сопоставляет каждую
форму с каталогом (family_key как в базе) и считает формы, ведущие к двум фамилиям.

Вход:  data/razbor/napolnenie-2612/chelekhsaty/pNNN.txt (djvutxt, печатная страница = djvu − 3)
       data/razbor/napolnenie-2612/katalog-klyuchi.json  ([key, имя фамилии, источник])
       sources-library/as-ir-reestr-2023/rows.jsonl
Выход: data/razbor/napolnenie-2612/napisaniya.json
"""
import json
import re
import unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
D = ROOT / "data/razbor/napolnenie-2612"

LAT = [("shch", "щ"), ("sch", "щ"), ("yo", "ё"), ("zh", "ж"), ("kh", "х"), ("ts", "ц"), ("ch", "ч"), ("sh", "ш"), ("yu", "ю"), ("ya", "я")]


def family_key(v: str) -> str:
    """Повтор public.family_key: canonical_family_name, lower, ё → е."""
    n = re.sub(r"\s+", " ", unicodedata.normalize("NFKC", v).strip()).lower()
    if re.search("[a-z]", n):
        n = re.sub("off$", "ov", n)
        n = re.sub("eff$", "ev", n)
        for a, b in LAT:
            n = n.replace(a, b)
        n = n.replace("x", "кс")
        n = n.translate(str.maketrans("abvgdezijklmnoprstufhcywq", "абвгдезийклмнопрстуфхкывк"))
    n = re.sub(r"(ов|ев|ёв|ин)(а|ы)?$", r"\1ы", n)
    return n.replace("ё", "е")


def clean(form: str) -> str:
    f = form.strip(" .,;:«»\"'()[]")
    f = f.replace("тсе", "тæ").replace("ae", "æ")  # OCR: «тсе» вместо «тæ»
    return f


WORD = re.compile(r"[А-ЯЁÆ][а-яёæӕъь\-]{2,}[а-яёæӕ]")
STOP = {"Ниже", "Таким", "Некоторые", "Другие", "Исключение", "Интересно", "Грузинская", "Необходимо", "Здесь",
        "Южной", "Северной", "Осетии", "Осетия", "Западной", "Грузии", "Душетский", "Горийского", "Цхинвальский",
        "Ленингорский", "Дзалиси", "Сарабук", "Ломис", "По", "См", "Ср"}


def forms_of(text: str) -> list[str]:
    out = []
    for w in WORD.findall(text):
        w = clean(w)
        if w in STOP or len(w) < 4:
            continue
        out.append(w)
    return list(dict.fromkeys(out))


def pages(lo: int, hi: int):
    for djvu in range(lo, hi + 1):
        p = D / f"chelekhsaty/p{djvu}.txt"
        if p.exists():
            yield djvu - 3, p.read_text()


def chelekhsaty_entries():
    entries = []
    # Словарь «Осетинские фамилии», с. 885–904: «Осет / осет - Рус, Рус, Груз», перенос строки без « - ».
    for page, text in pages(888, 907):
        cur = None
        for line in text.splitlines():
            line = line.strip()
            if not line or line.isupper() or re.fullmatch(r"\(?\d+\)?|[А-Я]", line):
                continue
            if " - " in line or re.search(r"[а-яæ]\s?-\s[А-Я]", line):
                cur = {"src": "Челехсаты, «Осетия и осетины», 2009, словарь «Осетинские фамилии»", "page": page, "line": line}
                entries.append(cur)
            elif cur is not None:
                cur["line"] += " " + line
    # Список Чичинадзе с. 867–870 и «дополнительные сведения» с. 870–872.
    started = False
    for page, text in pages(870, 875):
        cur = None
        for line in text.splitlines():
            line = line.strip()
            if not started:
                if line.startswith("Адешвили"):
                    started = True
                else:
                    continue
            if not line:
                continue
            head = re.match(r"([А-ЯЁ][^ ]*(швили|дзе|ули|ани|ни|ия|ури)\b[^-]{0,40}?)\s?-", line)
            if head:
                part = "дополнительные сведения" if page >= 870 and cur_is_extra(text, line) else "список Чичинадзе"
                cur = {"src": f"Челехсаты, «Осетия и осетины», 2009, {part}", "page": page, "line": line}
                entries.append(cur)
            elif cur is not None and not line.startswith(("Таким", "Ниже", "Некоторые", "Другие", "Исключение")):
                cur["line"] += " " + line
            else:
                cur = None
    for e in entries:
        e["forms"] = forms_of(e["line"])
    return [e for e in entries if len(e["forms"]) >= 2]


def cur_is_extra(text: str, line: str) -> bool:
    i = text.find("Ниже публикуются дополнительные сведения")
    return i >= 0 and text.find(line) > i


def asir_entries():
    out = []
    for raw in (ROOT / "sources-library/as-ir-reestr-2023/rows.jsonl").read_text().splitlines():
        r = json.loads(raw)
        forms = list(dict.fromkeys(r.get("old_russian", []) + r.get("new_russian_forms", []) + r.get("ossetian_forms", [])
                                   + r.get("georgian", []) + r.get("english_forms", [])))
        out.append({"src": "АС-ИР 2023", "page": f"№{r['row']}", "line": r.get("ossetian", ""), "forms": forms,
                    "main": r.get("old_russian", [])})
    return out


def label(e) -> str:
    if e["src"] == "АС-ИР 2023":
        return f"АС-ИР 2023, {e['page']}"
    return f"{e['src']}, с. {e['page']}"


# Отсев шума разбора (решение владельца 27.12: явные ошибки разбора не вносить, список отсеянного в отчёт).
# Начало строки записи Челехсаты -> (оставить формы | None = снять запись, причина).
ENTRY_FIX = {
    "Адешвили": (["Адешвили", "Адетæ", "Адеевы", "Адеишвили"],
                 "к записи приклеилась следующая строка (Аджиашвили, распознана с мусором): Аджи, Адзитæ, Азитæ относятся к ней"),
    "Беташвили": (["Беташвили", "Бетаевы"],
                  "Бететæ из пояснения «искаженное написание … Бететсе», Бетатог распознано с ошибкой"),
    "Бетошвили": (["Бетошвили", "Бетотæ", "Бетоевы"],
                  "Беташвили, Бететæ, Бетатæ, «Следовательно» из пояснения к записи, а не формы фамилии"),
    "Гæдæратæ / Дадиантæ": (["Гæдæратæ", "Гадаровы"],
                            "распознавание склеило две строки словаря; Дадиантæ, Дадиановы отдельной записью на с. 890"),
    "Туккатæ": (["Туккатæ", "Туккаевы"],
                "распознавание приклеило начало следующей строки «Тугъантæ - Тугановы»"),
    "Цуратæ": (None, "в разделе на «Ц» «Цуратæ - Дуровы»: вероятно, ошибка распознавания вместо «Цуровы»; без сверки со сканом не вносим"),
    "Дулошвили": (None, "«Дулатсе «Дудаевы»»: вероятно, ошибка распознавания вместо «Дулаевы» (словарь, с. 891: «Дулатæ - Дулаевы»); без сверки со сканом не вносим"),
}
# Запись приравнивает две фамилии, но вторая разорвана переносом: цели задаём вручную.
# «Дадианатæ / Дадиантæ - Дадиановы» (с. 890): та же осетинская форма Дадианатæ в АС-ИР №743 = Дадиановы/Дадьяновы.
# По написаниям каталога запись уходила к Гадаровым через шумные alias (Дадиантæ с. 889, Дадиановы из списка 1863 г.).
ENTRY_FAMILIES = {"Дзаттотæ / Дзангуыбеккатæ": ["Дзаттоевы", "Дзангубековы"], "Дадианатæ / Дадиантæ": ["Дадьяновы"]}
# Формы из правила «не добавлять как alias»: обычные слова, страны, личные имена.
NOT_ALIAS = {"бекон": "обычное слово", "габон": "название страны", "симеон": "личное имя"}


def main():
    cat = json.loads((D / "katalog-klyuchi.json").read_text())
    by_key = defaultdict(set)
    by_name = defaultdict(set)
    for k, name, src in cat:
        by_key[k].add(name)
        if src == "name":
            by_name[k].add(name)
    entries = chelekhsaty_entries() + asir_entries()
    dropped = []
    kept = []
    for e in entries:
        fix = next((v for k, v in ENTRY_FIX.items() if e["src"] != "АС-ИР 2023" and e["line"].startswith(k)), None)
        if fix:
            keep, why = fix
            gone = [f for f in e["forms"] if keep is None or f not in keep]
            dropped.append({"entry": e["line"][:120], "source": label(e), "forms": gone, "reason": why})
            if keep is None:
                continue
            e["forms"] = [f for f in e["forms"] if f in keep]
        kept.append(e)
    entries = kept
    for e in entries:
        e["forms"] = [f for f in e["forms"] if not re.search(r"(ых|ым|ыми|ого|ому)$", f)]
        # Цель записи: сначала фамилии каталога по названию (русские формы записи), иначе по написаниям.
        fam = set()
        for f in e["forms"]:
            fam |= by_name.get(family_key(f), set())
        if not fam:
            for f in e["forms"]:
                fam |= by_key.get(family_key(f), set())
        e["families"] = sorted(fam)
        for k, v in ENTRY_FAMILIES.items():
            if e["src"] != "АС-ИР 2023" and e["line"].startswith(k):
                e["families"] = v
    form_targets = defaultdict(lambda: defaultdict(list))
    for i, e in enumerate(entries):
        if len(e["families"]) != 1:
            continue
        for f in e["forms"]:
            if len(f) < 4:
                continue
            k = family_key(f)
            if k in NOT_ALIAS:
                dropped.append({"entry": e["line"][:120], "source": label(e), "forms": [f], "family": e["families"][0], "reason": NOT_ALIAS[k]})
                continue
            if i not in form_targets[family_key(f)][e["families"][0]]:
                form_targets[family_key(f)][e["families"][0]].append(i)
    two = {k: v for k, v in form_targets.items() if len(v) >= 2}
    res = {
        "entries": entries,
        "two_families": [
            {"form": k, "families": {fam: [label(entries[i]) for i in ids] for fam, ids in v.items()}}
            for k, v in sorted(two.items())
        ],
        "entries_equating_two": [e for e in entries if len(e["families"]) >= 2],
        "dropped": dropped,
        "single_target": {k: {fam: [label(entries[i]) for i in ids] for fam, ids in v.items()} for k, v in form_targets.items() if len(v) == 1},
        "entries_unmatched": [e for e in entries if not e["families"]],
    }
    (D / "napisaniya.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
    ch = [e for e in entries if e["src"] != "АС-ИР 2023"]
    print("записей Челехсаты:", len(ch), "АС-ИР:", len(entries) - len(ch))
    print("Челехсаты без фамилии в каталоге:", sum(1 for e in ch if not e["families"]),
          "с одной:", sum(1 for e in ch if len(e["families"]) == 1), "с двумя и больше:", sum(1 for e in ch if len(e["families"]) >= 2))
    print("АС-ИР без фамилии:", sum(1 for e in entries[len(ch):] if not e["families"]),
          "с двумя и больше:", sum(1 for e in entries[len(ch):] if len(e["families"]) >= 2))
    print("форм, ведущих к двум фамилиям (из разных записей):", len(two))
    print("отсеяно (форма, фамилия, запись):", len(dropped), "форм с одной фамилией:", sum(1 for v in form_targets.values() if len(v) == 1))


if __name__ == "__main__":
    main()
