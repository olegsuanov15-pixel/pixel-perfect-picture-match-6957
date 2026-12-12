"""Склейка и разделение сёл по решению владельца 12.12.2026 (ответ на docs/sela-dubli-2026-12-12.md).
  Группа 1: все 21 пара; группа 3: пары 1, 3, 4, 5, 6, 8.
  Цамал и Ноакау не склеиваются целиком: каждая связь идёт к своему Цамаду / Ногкау по ущелью из источника.
  Разделить: Калнахта Старая / Новая, Тимцина Нижняя / Верхняя, Хуссар Ламардон / Хинцаг (координаты из «Потерянной Осетии»).
  Склеить: Цагат Хнцег = Цагат Хинцаг (синоним уже на основной записи, уточняется пометка).
Склейка пары: связи family_villages второй записи переносятся на основную; повтор (та же фамилия и тот же источник)
сливается в одну строку (переписи объединяются, страница основной сохраняется); синонимы переносятся; второе написание
становится синонимом основной; вторая запись удаляется. Координаты основной пустые — берутся у второй.
python3 scripts/sela/skleyka.py ПАПКА_ВЫГРУЗКИ dubli.json → ПАПКА/skleyka.sql и ПАПКА/skleyka.md"""
import json, sys, collections
D, DUBLI = sys.argv[1], sys.argv[2]
V = {v["id"]: v for v in json.load(open(f"{D}/villages.json"))}
A = json.load(open(f"{D}/village_aliases.json"))
FV = json.load(open(f"{D}/family_villages.json"))
FAM = {f["id"]: f for f in json.load(open(f"{D}/families.json"))}
dubli = json.load(open(DUBLI))
G1 = [("Зильга", "Зильги"), ("Ксурта", "Ксурти"), ("Бабият", "Бабиат"), ("Мизур", "Музур"), ("Фазикау", "Фезикау"), ("Худисен", "Худисан"),
      ("Генал", "Ганал"), ("Цми", "Цмы"), ("Кулиат", "Клиат"), ("Барзикау", "Барзыкау"), ("Синзисар", "Синдзисар"), ("Згил", "Згиль"),
      ("Цасим", "Цасем"), ("Тибсли", "Тип-Сли"), ("Дзасих", "Засых"), ("Хонсар", "Хунсар"), ("Вакац", "Уакац"), ("Тапанкау", "Тапангау"),
      ("Урсдон", "Орсдон"), ("Верхний Кобан", "Верхний Кабан"), ("Дзинага", "Джинага")]
G3 = [("Далаци", "Уалаци"), ("Кадат", "Казат"), ("Кадат", "Кадад"), ("Каратикау", "Казатикау"), ("Дагом", "Дагож"), ("Гуркумта", "Буркумта")]
SRC = "написание, решение владельца 12.12.2026"
def find(main, other):
    hits = [d for d in dubli if d["main"] == main and d["other"] == other]
    assert len(hits) == 1, (main, other, len(hits)); return hits[0]["main_id"], hits[0]["other_id"]
def vid(name, q=None):
    hits = [v for v in V.values() if v["name"] == name and (q is None or (v.get("qualifier") or "") == q)]
    assert len(hits) == 1, (name, q, len(hits)); return hits[0]["id"]
def lit(x):
    if x is None: return "null"
    if isinstance(x, (dict, list)): return "'" + json.dumps(x, ensure_ascii=False).replace("'", "''") + "'::jsonb"
    return "'" + str(x).replace("'", "''") + "'"
famname = lambda fid: (FAM.get(fid) or {}).get("name") or fid
sql, md = ["begin;"], []
links = collections.defaultdict(list)
for x in FV: links[x["village_id"]].append(x)
aliases = collections.defaultdict(list)
for a in A: aliases[a["village_id"]].append(a)
moved_total = merged_total = 0
def merge(mid, oid, note):
    """Перенести всё со второй записи на основную и удалить вторую."""
    global moved_total, merged_total
    m, o = V[mid], V[oid]
    lines = []
    if m["lat"] is None and o["lat"] is not None:
        sql.append(f"update villages set lat={o['lat']}, lon={o['lon']}, coord_source={lit(o['coord_source'])} where id={lit(mid)};")
        lines.append(f"координаты взяты у «{o['name']}» ({o['coord_source']})")
    mine = {(x["family_id"], x["source"]): x for x in links[mid]}
    for x in links[oid]:
        same = mine.get((x["family_id"], x["source"]))
        if same:
            census = (same.get("census") or []) + [c for c in (x.get("census") or []) if c not in (same.get("census") or [])]
            page = same.get("page") or x.get("page")
            sql.append(f"update family_villages set census={lit(census)}, page={lit(page)} where id={lit(same['id'])};")
            sql.append(f"delete from family_villages where id={lit(x['id'])};")
            same["census"] = census; merged_total += 1
            lines.append(f"{famname(x['family_id'])}: повтор ({x['source']}), слит в одну связь")
        else:
            sql.append(f"update family_villages set village_id={lit(mid)} where id={lit(x['id'])};")
            mine[(x["family_id"], x["source"])] = x; moved_total += 1
            lines.append(f"{famname(x['family_id'])}: связь перенесена ({x['source']})")
    have = {a["alias"].lower() for a in aliases[mid]} | {m["name"].lower()}
    for a in aliases[oid]:
        if a["alias"].lower() in have: sql.append(f"delete from village_aliases where id={lit(a['id'])};")
        else: sql.append(f"update village_aliases set village_id={lit(mid)} where id={lit(a['id'])};"); have.add(a["alias"].lower())
    if o["name"].lower() not in have:
        sql.append(f"insert into village_aliases (village_id, alias, source) values ({lit(mid)}, {lit(o['name'])}, {lit(note)});")
    sql.append(f"delete from villages where id={lit(oid)};")
    return lines
md.append("## Склеено\n")
n = 0
for group, pairs in (("группа 1", G1), ("группа 3", G3)):
    for main, other in pairs:
        mid, oid = find(main, other)
        if oid not in V: md.append(f"- {main} ← {other}: второй записи уже нет"); continue
        n += 1; lines = merge(mid, oid, f"{SRC} ({group}: {main} = {other})")
        md.append(f"- **{V[mid]['name']}{' (' + V[mid]['qualifier'] + ')' if V[mid].get('qualifier') else ''}** ← {other}" + (": " + "; ".join(lines) if lines else ": связей не было"))
        V[oid]["_gone"] = True
md.append(f"\nПар склеено: {n}. Связей перенесено: {moved_total}, повторов слито: {merged_total}.\n")
# Цамал и Ноакау: по ущелью из источника (Именной список 1863 г.: таблица названий на с. 13–14 и заголовки аулов)
md.append("## Цамал и Ноакау: по ущелью из источника\n")
EVID = {
    "Цамал": (vid("Цамад", "алагир"), "«Именной список… 1863 года», с. 14: в списке аулов Алагирского общества «20 Цамал — Цамад (Цъамад)», рядом Бад, Ход, Холст, Луар, Архон; «АУЛ ЦАМАЛ», с. 133, идёт за «АУЛ НИЖНИЙ УНАЛ»"),
    "Ноакау": (vid("Ногкау", "дигорск"), "«Именной список… 1863 года», с. 13: в списке аулов Дигорского общества «26 Ногкау» между Дзинагой и Новохристианским; «АУЛ НОАКАУ», с. 63, стоит между «АУЛ ДЖИНАГА» и «АУЛ НОВОХРИСТИАНСКИЙ»"),
}
for other, (target, why) in EVID.items():
    oid = vid(other)
    lines = merge(target, oid, f"{SRC}: «{other}» в «Именном списке… 1863 года» = {V[target]['name']} ({V[target]['qualifier']})")
    md.append(f"- **{other} → {V[target]['name']} ({V[target]['qualifier']})**. Основание: {why}.")
    md += [f"  - {l}" for l in lines]
# Разделить: синоним становится отдельным селом с координатами из «Потерянной Осетии»
md.append("\n## Разделено на разные сёла\n")
SPLIT = [("Калнахта Новая", "Калнахта Старая", 1170, 42.951005, 43.806477),
         ("Тимцина Верхняя (Гончайе фаез)", "Тимцина Нижняя", 849, 42.67894, 43.93132),
         ("Хуссар Хинцаг", "Хуссар Ламардон", 666, 42.838838, 44.412657)]
for main, new, obj, lat, lon in SPLIT:
    mid = vid(main); m = V[mid]
    sql.append(f"insert into villages (name, kind, lat, lon, coord_source, source) values ({lit(new)}, {lit(m['kind'])}, {lat}, {lon}, {lit(f'Потерянная Осетия, объект {obj}')}, 'Потерянная Осетия');")
    newid = f"(select id from villages where name={lit(new)} order by id limit 1)"
    for a in aliases[mid]:
        if a["alias"] == new: sql.append(f"delete from village_aliases where id={lit(a['id'])};")
    moved = []
    for x in links[mid]:
        said = " ".join(str(v) for v in [x.get("site_name") or "", *[c.get("село в переписи", "") for c in (x.get("census") or [])]])
        if new.split()[-1] in said and m["name"].split()[-1] not in said.replace(new, ""):
            sql.append(f"update family_villages set village_id={newid} where id={lit(x['id'])};"); moved.append(f"{famname(x['family_id'])} (в источнике «{new}»)")
    stay = [famname(x["family_id"]) for x in links[mid] if famname(x["family_id"]) not in " ".join(moved)]
    md.append(f"- **{new}** отдельно от «{main}», координаты: «Потерянная Осетия», объект {obj}." + (f" Перенесены: {', '.join(moved)}." if moved else " Связей с фамилиями не было.") + (f" Остались у «{main}»: {', '.join(stay)}." if stay else ""))
sql.append("update village_aliases set source='перепись 1863; решение владельца 12.12.2026: Цагат Хнцег = Цагат Хинцаг' where alias='Цагат Хнцег';")
md.append("\n## Склеено по решению: Цагат Хнцег = Цагат Хинцаг\n\n- «Цагат Хнцег» (перепись 1863) уже записан синонимом «Цагат Хинцаг»; пометка источника уточнена, на странице фамилии теперь склеивается.")
sql.append("commit;")
open(f"{D}/skleyka.sql", "w").write("\n".join(sql) + "\n")
open(f"{D}/skleyka.md", "w").write("\n".join(md) + "\n")
print(f"пар {n}, связей перенесено {moved_total}, повторов слито {merged_total}, строк SQL {len(sql)}")
