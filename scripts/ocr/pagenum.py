# Печатный номер со скана, если в текстовом слое его нет:
#   python scripts/ocr/pagenum.py [--edge] <файл-без-расширения> …   (файлы .djvu в sources-library/_inbox; нужен Pillow)
# По умолчанию номер ищется по центру строки; --edge — для книг, где он у внешнего края (в таблицах у края стоят
# номера записей, поэтому без нужды края не смотрим).
# Страница рендерится в 300 dpi, полосы сверху и снизу распознаются tesseract'ом двумя способами (каждый иногда ошибается):
#   1) с координатами и утолщёнными штрихами (мелкий курсив сканер рвёт): числа по центру строки (или у края);
#   2) узкая полоса по центру (или у края) только цифрами.
# Пишет sources-library/_ocr/<файл>/<n>.num: все числа-кандидаты через пробел. Выбирает build.py по согласию с соседними
# страницами, так что случайное число из таблицы или обрывок номера в printed_page не попадёт.
import os, re, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageFilter
EDGE = "--edge" in sys.argv
lib = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "sources-library")

def tesseract(img, *args):
    with tempfile.NamedTemporaryFile(suffix=".png") as f:
        img.save(f.name)
        return subprocess.run(["tesseract", f.name, "stdout", *args], capture_output=True, text=True).stdout

def positioned(img, w):
    """Отдельные числа из 1–3 цифр по центру строки, с --edge и у внешнего края (первые/последние 12% ширины)."""
    out = tesseract(img.filter(ImageFilter.MinFilter(5)), "-l", "rus", "--psm", "11", "tsv")
    found = []
    for line in out.splitlines()[1:]:
        c = line.split("\t")
        if len(c) < 12: continue
        word = re.sub(r"[.,:;'`’]", "", c[11].strip())
        x = (int(c[6]) + int(c[8]) / 2) / w
        if re.fullmatch(r"\d{1,3}", word) and (0.44 < x < 0.56 or EDGE and (x < 0.12 or x > 0.88)):
            found.append(word)
    return found

def digits_only(img):
    m = re.fullmatch(r"\s*(\d{1,3})\s*", tesseract(img, "--psm", "7", "-c", "tessedit_char_whitelist=0123456789"))
    return [m.group(1)] if m else []

def page(book, i):
    d = f"{lib}/_ocr/{book}"; num = f"{d}/{i}.num"
    if os.path.exists(num): return
    pgm = f"{d}/{i}.pgm"
    subprocess.run(["ddjvu", "-format=pgm", f"-page={i}", "-scale=300", f"{lib}/_inbox/{book}.djvu", pgm], capture_output=True)
    got = []
    try:
        im = Image.open(pgm); w, h = im.size
        for top, bottom in ((0.86, 0.99), (0.01, 0.12)):
            got += positioned(im.crop((0, int(h * top), w, int(h * bottom))), w)
        s = int(h * 0.08)
        for top in (h - s, 0):
            for left, right in ((0.35, 0.65),) + (((0.0, 0.25), (0.75, 1.0)) if EDGE else ()):
                got += digits_only(im.crop((int(w * left), top, int(w * right), top + s)))
    except Exception:
        pass
    finally:
        if os.path.exists(pgm): os.remove(pgm)
    open(num, "w").write(" ".join(dict.fromkeys(got)))

for book in [a for a in sys.argv[1:] if a != "--edge"]:
    n = int(subprocess.run(["djvused", "-e", "n", f"{lib}/_inbox/{book}.djvu"], capture_output=True, text=True).stdout)
    with ThreadPoolExecutor(8) as pool: list(pool.map(lambda i: page(book, i), range(1, n + 1)))
    got = sum(1 for i in range(1, n + 1) if open(f"{lib}/_ocr/{book}/{i}.num").read().strip())
    print(f"{book}: кандидаты номера со скана на {got} страницах из {n}")
