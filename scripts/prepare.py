# Подготовить новую книгу для библиотеки: python3 scripts/prepare.py <файл.djvu|файл.pdf> <папка-slug>
# Папка книги создаётся в sources-library/ (она в .gitignore: книги не попадают на GitHub).
# Нужен djvutxt (brew install djvulibre) для DjVu или pdftotext (brew install poppler) для PDF.
# Создаёт <папка>/pages.jsonl и заготовку info.json, которую нужно заполнить (название, автор, год, ссылка для цитаты).
import json, os, re, shutil, subprocess, sys
src, name = sys.argv[1], sys.argv[2]
library = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "sources-library")
slug = os.path.join(library, name)
os.makedirs(slug, exist_ok=True)
ext = os.path.splitext(src)[1].lower()
def norm(t):
    t = re.sub(r"(\w)-\s*\n\s*(\w)", r"\1\2", t)
    return re.sub(r"\s+", " ", t).strip()
if ext == ".djvu":
    n = int(subprocess.run(["djvused", "-e", "n", src], capture_output=True, text=True).stdout)
    get = lambda i: subprocess.run(["djvutxt", f"--page={i}", src], capture_output=True, text=True).stdout
elif ext == ".pdf":
    out = subprocess.run(["pdfinfo", src], capture_output=True, text=True).stdout
    n = int(re.search(r"Pages:\s+(\d+)", out).group(1))
    get = lambda i: subprocess.run(["pdftotext", "-f", str(i), "-l", str(i), "-layout", src, "-"], capture_output=True, text=True).stdout
else:
    sys.exit("Нужен .djvu или .pdf")
rows = []
for i in range(1, n + 1):
    c = get(i).replace("\x00", "").strip()
    if not c: continue
    lines = [l.strip() for l in c.splitlines() if l.strip()]
    num = next((l for l in lines[-4:] + lines[:3] if re.fullmatch(r"\d{1,4}", l)), "")
    rows.append(dict(page_index=i, printed_page=num, content=c, content_norm=norm(c)))
with open(f"{slug}/pages.jsonl", "w") as o:
    for r in rows: o.write(json.dumps(r, ensure_ascii=False) + "\n")
shutil.copy(src, f"{slug}/book{ext}")
if not os.path.exists(f"{slug}/info.json"):
    json.dump(dict(title="", author_or_organization="", publication_year=None, citation="", url="",
                   slug=name, file=f"book{ext}"), open(f"{slug}/info.json", "w"), ensure_ascii=False, indent=2)
print(f"{name}: {len(rows)} страниц с текстом из {n}. Заполните sources-library/{name}/info.json и запустите node scripts/import.mjs {name}")
if len(rows) < n * 0.5: print("Внимание: мало текста, похоже на скан без распознавания (нужен OCR).")
