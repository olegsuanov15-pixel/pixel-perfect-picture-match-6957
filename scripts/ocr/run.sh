#!/bin/sh
# Распознать книги-сканы без текста: sh scripts/ocr/run.sh <файл-без-.djvu> …  (файлы лежат в sources-library/_inbox)
# Нужны djvulibre и tesseract с русским (brew install djvulibre tesseract tesseract-lang). 8 потоков.
# Потом: python scripts/ocr/build.py <файл> <папка-slug>, заполнить info.json, node scripts/import.mjs <папка-slug>.
here=$(cd "$(dirname "$0")" && pwd); lib=$(cd "$here/../.." && pwd)/sources-library
for b in "$@"; do
  n=$(djvused -e n "$lib/_inbox/$b.djvu")
  seq 1 "$n" | xargs -P 8 -I{} sh "$here/page.sh" "$b" {}
  echo "$b: $(ls "$lib/_ocr/$b"/*.txt | wc -l)/$n"
done
