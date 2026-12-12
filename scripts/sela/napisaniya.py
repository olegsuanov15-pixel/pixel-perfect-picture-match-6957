"""Выгрузка написаний сёл из village_aliases в src/data/sela-napisaniya.json (для страницы фамилии: Цимити = Цмити).
Только синонимы-названия (без описаний вида «Урсдон. Крепость…»). Ключ service — из переменной SB_KEY.
Запускать после каждой склейки сёл: python3 scripts/sela/napisaniya.py"""
import json, os, re, urllib.request
U = os.environ["SB_URL"].rstrip("/"); K = os.environ["SB_KEY"]
def get(path):
    r = urllib.request.Request(f"{U}/rest/v1/{path}", headers={"apikey": K, "Authorization": "Bearer " + K})
    return json.load(urllib.request.urlopen(r))
names = {v["id"]: v["name"] for v in get("villages?select=id,name")}
aliases = {}; skipped = []
# Синоним с другим словом-приметой («Старая/Новая», «Нижняя/Верхняя») или другим вторым словом — разные сёла
# (правило 6), на странице не склеиваются. Написание с пометкой «решение владельца» в source берётся всегда.
# Стыр Мизур = Верхний Мизур — решение владельца («Потерянная Осетия», объект 116).
APPROVED = {("Стыр Мизур", "Верхний Мизур")}
def lev(a, b):
    row = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        prev, row[0] = row[0], i
        for j, cb in enumerate(b, 1):
            prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (ca != cb))
    return row[-1]
def norm(w): return re.sub(r"[-\s]", "", w.lower().replace("ё", "е").replace("ы", "и").replace("ъ", ""))
def same_place(a, b):
    wa, wb = a.split(), b.split()
    if len(wa) != len(wb): return norm(a).startswith(norm(b)[:5]) or norm(b).startswith(norm(a)[:5])
    for x, y in zip(wa, wb):
        nx, ny = norm(x), norm(y)
        if nx == ny or nx.startswith(ny[:5]) and ny.startswith(nx[:5]): continue
        if len(nx) > 4 and len(ny) > 4 and nx[:4] == ny[:4]: continue
        if lev(nx, ny) <= (1 if min(len(nx), len(ny)) <= 5 else 2): continue
        return False
    return True
for a in get("village_aliases?select=alias,village_id,source&order=alias"):
    alias = a["alias"].strip()
    if not re.fullmatch(r"[А-ЯЁ][А-ЯЁа-яё-]*(?: [А-ЯЁа-яё-]+){0,2}", alias): continue
    main = names.get(a["village_id"])
    if not main or alias.lower() == main.lower(): continue
    if not same_place(alias, re.sub(r"\s*\(.*?\)", "", main)) and (alias, main) not in APPROVED \
            and "решение владельца" not in (a.get("source") or ""):
        skipped.append(f"{alias} → {main}"); continue
    aliases[alias] = main
out = {"_": "Создано scripts/sela/napisaniya.py из village_aliases, вручную не править.", "aliases": dict(sorted(aliases.items()))}
json.dump(out, open("src/data/sela-napisaniya.json", "w"), ensure_ascii=False, indent=1)
print(len(aliases), "написаний; не взяты:", skipped)
