"""Страницы объектов lostosetia.ru (сохранённый HTML) → pages.jsonl и objects.json для библиотеки источников.

    python3 scripts/parse-lostosetia.py <папка с <id>.html> sources-library/lostosetia-2026

Каждый объект — одна страница источника: page_index = id объекта, printed_page = URL страницы,
content = название, сведения и текст; metadata = координаты, ущелье, общество, категория, фамилии, URL.
"""
import html as H, json, os, re, sys

src, out = sys.argv[1], sys.argv[2]

def text(fragment):
    fragment = re.sub(r"<(script|style)\b.*?</\1>", " ", fragment, flags=re.S | re.I)
    fragment = re.sub(r"<br\s*/?>|</p>|</div>|</li>|</h\d>", "\n", fragment, flags=re.I)
    fragment = H.unescape(re.sub(r"<[^>]+>", " ", fragment)).replace("\xa0", " ")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in fragment.split("\n")]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()

def block(page, number):
    m = re.search(rf"<div id='content_{number}'>(.*?)<!-- content_{number} ///", page, re.S)
    if not m:
        m = re.search(rf"<div id='content_{number}'>(.*?)(?=<!-- content_\d|<div id='content_\d)", page, re.S)
    return text(m.group(1)) if m else ""

objects, pages = [], []
ids = sorted(int(f[:-5]) for f in os.listdir(src) if re.fullmatch(r"\d+\.html", f))
for oid in ids:
    page = open(os.path.join(src, f"{oid}.html"), encoding="utf-8", errors="replace").read()
    name = text(re.search(r"<h1>(.*?)</h1>", page, re.S).group(1))
    desc = re.search(r"<div class='txt_desc'>(.*?)<!-- txt_desc ///", page, re.S)
    fields = {}
    for label, value in re.findall(r"<div class='cats[^']*'>\s*([^:<]+):(.*?)</div>", desc.group(1) if desc else "", re.S):
        fields[label.replace("C", "С").strip()] = value  # на сайте «Cвязь» с латинской C
    families = [H.unescape(f).strip() for f in re.findall(r"search_text=([^&']+)&where=family", fields.get("Связь с фамилиями", ""))]
    families = list(dict.fromkeys(f for f in families if f))
    coords = re.findall(r"-?\d+\.\d+", text(fields.get("Координаты", "")))
    lat, lon = (float(coords[0]), float(coords[1])) if len(coords) >= 2 else (None, None)
    plain = {k: text(v) for k, v in fields.items() if k not in ("Связь с фамилиями",)}
    url = f"https://lostosetia.ru/object/{oid}/"
    meta = {
        "source": "lostosetia.ru", "object_id": oid, "url": url, "name": name,
        "latitude": lat, "longitude": lon,
        "location": plain.get("Расположение", ""), "society": plain.get("Принадлежность", ""),
        "category": plain.get("Категория", ""), "condition": plain.get("Состояние", ""),
        "purpose": plain.get("Назначение", ""), "religion": plain.get("Религия", ""),
        "families": families,
        "other_fields": {k: v for k, v in plain.items() if k not in ("Расположение", "Принадлежность", "Категория", "Состояние", "Назначение", "Координаты", "Религия")},
    }
    description, specialists = block(page, 1), block(page, 7)
    head = [name] + [f"{k}: {v}" for k, v in plain.items() if v] + ([f"Связь с фамилиями: {', '.join(families)}"] if families else [])
    body = "\n".join(head) + ("\n\n" + description if description else "") + ("\n\nСпециалистам\n" + specialists if specialists else "")
    objects.append(meta)
    pages.append({"page_index": oid, "printed_page": url, "content": body, "metadata": meta})

os.makedirs(out, exist_ok=True)
with open(os.path.join(out, "pages.jsonl"), "w") as fh:
    for p in pages: fh.write(json.dumps(p, ensure_ascii=False) + "\n")
json.dump(objects, open(os.path.join(out, "objects.json"), "w"), ensure_ascii=False, indent=1)
print(f"объектов: {len(objects)}, с координатами: {sum(o['latitude'] is not None for o in objects)}, со списком фамилий: {sum(bool(o['families']) for o in objects)}")
