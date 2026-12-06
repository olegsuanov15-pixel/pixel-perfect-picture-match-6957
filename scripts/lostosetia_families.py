"""Сопоставление фамилий из «Потерянной Осетии» с каталогом Иронкарты (для памятников и покинутых сёл).

Фамилия связывается с нашей, только если:
  1) family_key совпадает с названием нашей фамилии, или
  2) с любым её вариантом написания из family_aliases, или
  3) отличается от нашей на одну букву И обе формы стоят в одной строке реестра АС-ИР 2023.
«Санаев (Айляров)» — две фамилии: если части скобок указывают на разные наши фамилии
или одна из них не наша, каждая часть показывается отдельно.
"""
import json, re, unicodedata

def canon(value):  # = public.canonical_family_name / src/lib/family-normalization.ts
    n = unicodedata.normalize("NFKC", value).strip()
    n = re.sub(r"\s+", " ", n).lower()
    if re.search(r"[a-z]", n):
        n = re.sub(r"off$", "ov", n); n = re.sub(r"eff$", "ev", n)
        pairs = {"shch": "щ", "sch": "щ", "yo": "ё", "zh": "ж", "kh": "х", "ts": "ц", "ch": "ч", "sh": "ш", "yu": "ю", "ya": "я"}
        n = re.sub(r"shch|sch|yo|zh|kh|ts|ch|sh|yu|ya", lambda m: pairs[m.group(0)], n)
        letters = dict(a="а", b="б", v="в", g="г", d="д", e="е", z="з", i="и", j="й", k="к", l="л", m="м", n="н", o="о", p="п", r="р", s="с", t="т", u="у", f="ф", h="х", c="к", y="ы", w="в", q="к", x="кс")
        n = re.sub(r"[a-z]", lambda m: letters.get(m.group(0), m.group(0)), n)
    n = re.sub(r"(ов|ев|ёв|ин)(а|ы)?$", r"\1ы", n)
    return n[:1].upper() + n[1:] if n else ""

def key(value):  # = public.family_key
    return canon(value).lower().replace("ё", "е")

def one_letter(a, b):
    if abs(len(a) - len(b)) > 1 or a == b:
        return False
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a):
        row = [i + 1]
        for j, y in enumerate(b):
            row.append(min(row[j] + 1, prev[j + 1] + 1, prev[j] + (x != y)))
        prev = row
    return prev[-1] == 1


def linker(catalog_path, asir_path):
    """(entries, report): entries(label) → [{"n": как в источнике, "f": наша фамилия?}, ...]."""
    catalog = json.load(open(catalog_path, encoding="utf-8"))
    by_name = {c["k"]: c["n"] for c in catalog}
    by_alias = {}
    for c in catalog:
        for alias in c["a"]:
            if alias and alias != c["k"]:
                by_alias.setdefault(alias, set()).add(c["n"])
    name_key = {c["n"]: c["k"] for c in catalog}

    asir_rows = []
    for line in open(asir_path, encoding="utf-8"):
        row = json.loads(line)
        forms = row["old_russian"] + row["new_russian_forms"] + row["ossetian_forms"] + row["english_forms"] + row["georgian"]
        asir_rows.append((row["row"], {key(form) for form in forms if form.strip()}))

    report = {"alias": {}, "asir": {}, "near_left": {}, "split": []}

    def resolve(name):
        """Название нашей фамилии для написания из памятника, или None."""
        k = key(name)
        if k in by_name:
            return by_name[k]
        owners = by_alias.get(k, set())
        if len(owners) == 1:
            report["alias"][name] = next(iter(owners))
            return next(iter(owners))
        near = sorted(n for n, nk in name_key.items() if one_letter(k, nk))
        linked = [n for n in near if any(k in forms and name_key[n] in forms for _, forms in asir_rows)]
        if len(linked) == 1:
            rows = [r for r, forms in asir_rows if k in forms and name_key[linked[0]] in forms]
            report["asir"][name] = [linked[0], rows]
            return linked[0]
        if near:
            report["near_left"][name] = near
        return None

    # Решение владельца: это две разные фамилии, хотя написания отличаются на одну букву.
    ALWAYS_SPLIT = {"Уртаевы (Муртаевы)"}

    def entries(label):
        parts = [re.sub(r"^или\s+", "", p.strip(), flags=re.I) for p in re.split(r"[()]", label) if p.strip()]  # «Датиевы (или Дашиевы)»
        if len(parts) == 1:
            found = resolve(parts[0])
            return [{"n": label, **({"f": found} if found else {})}]
        found = [resolve(p) for p in parts]
        known = [f for f in found if f]
        if not known:
            return [{"n": label}]
        # «Балауевы (Балауовы)», «Элкановы (Елкановы)», «Макиевы (Махъит?)» — одна фамилия в двух написаниях:
        # все части наши и об одной фамилии, или не найденная часть — пометка с «?» либо отличается на одну букву.
        target = name_key[known[0]]
        same = label not in ALWAYS_SPLIT and len(set(known)) == 1 and all(f or "?" in p or one_letter(key(p), target) for p, f in zip(parts, found))
        if same:
            return [{"n": label, "f": known[0]}]
        report["split"].append([label, [canon(p) for p in parts], found])
        return [{"n": canon(p), **({"f": f} if f else {})} for p, f in zip(parts, found)]

    return entries, report
