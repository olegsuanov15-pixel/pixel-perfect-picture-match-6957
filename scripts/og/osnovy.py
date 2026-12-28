"""Основы картинок превью ссылок (og:image) 1200x630, проверка перед анонсом 28.12.2026.

Общая панорама (docs/zadaniya/shapki/obshchaya/ossetia-panorama.png, кадр прижат вправо, башня в
кадре) и свои заставки сёл (src/assets/villages/*-1920.webp). Слева затемнение под белые надписи:
название страницы пишет сервер поверх (src/lib/og-image.server.ts). Запуск из корня репозитория:
  python3 scripts/og/osnovy.py [путь к ossetia-panorama.png]
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

W, H = 1200, 630
OUT = Path("src/assets/og")
PANORAMA = Path(sys.argv[1] if len(sys.argv) > 1 else "docs/zadaniya/shapki/obshchaya/ossetia-panorama.png")


def cover(im: Image.Image, anchor_x: float) -> Image.Image:
    scale = max(W / im.width, H / im.height)
    im = im.convert("RGB").resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    left = round((im.width - W) * anchor_x)
    top = (im.height - H) // 2
    return im.crop((left, top, left + W, top + H))


def shade(im: Image.Image) -> Image.Image:
    """Тёмная подложка слева под белые надписи: контраст не ниже 4,5:1, справа картинка как есть."""
    mask = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(mask)
    for x in range(W):
        t = 0.0 if x <= 430 else min(1.0, (x - 430) / 520)
        d.line([(x, 0), (x, H)], fill=round(222 * (1 - t) ** 1.6))
    return Image.composite(Image.new("RGB", (W, H), (26, 19, 16)), im, mask)


def save(im: Image.Image, name: str):
    path = OUT / f"{name}.jpg"
    im.save(path, "JPEG", quality=82, optimize=True, progressive=True)
    print(path, path.stat().st_size // 1024, "КБ")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    save(shade(cover(Image.open(PANORAMA), 1.0)), "obshchaya")
    for src in sorted(Path("src/assets/villages").glob("*-1920.webp")):
        save(shade(cover(Image.open(src), 0.5)), src.stem.removesuffix("-1920"))


if __name__ == "__main__":
    main()
