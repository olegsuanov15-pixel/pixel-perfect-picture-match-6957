#!/bin/sh
# Книга с текстовым слоем: sh scripts/ocr/extract.sh <файл-без-расширения> …  (файлы в sources-library/_inbox, .djvu или .pdf)
# Раскладывает текст по страницам в sources-library/_ocr/<файл>/<n>.txt, дальше как после распознавания: scripts/ocr/build.py.
lib=$(cd "$(dirname "$0")/../.." && pwd)/sources-library
for b in "$@"; do
  d="$lib/_ocr/$b"; mkdir -p "$d"
  if [ -f "$lib/_inbox/$b.djvu" ]; then
    n=$(djvused -e n "$lib/_inbox/$b.djvu")
    seq 1 "$n" | xargs -P 8 -I{} sh -c 'djvutxt --page={} "$0" > "$1/{}.txt"' "$lib/_inbox/$b.djvu" "$d"
  else
    n=$(pdfinfo "$lib/_inbox/$b.pdf" | sed -n 's/^Pages: *//p')
    seq 1 "$n" | xargs -P 8 -I{} sh -c 'pdftotext -f {} -l {} "$0" "$1/{}.txt"' "$lib/_inbox/$b.pdf" "$d"
  fi
  echo "$b: $(ls "$d"/*.txt | wc -l)/$n"
done
