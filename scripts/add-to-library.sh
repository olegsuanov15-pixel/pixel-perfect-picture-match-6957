#!/bin/sh
# «Добавь в библиотеку <файл>»: подготовка текста, загрузка в Supabase и поиск связей одним запуском.
#
#   SUPABASE_SERVICE_ROLE_KEY="$(pbpaste)" sh scripts/add-to-library.sh ~/Downloads/книга.pdf avtor-nazvanie-god
#
# 1. scripts/prepare.py: текст по страницам (pages.jsonl) и заготовка info.json. Если книга уже подготовлена, шаг пропускается.
# 2. Если в info.json не заполнены название, автор, год или строка для цитаты, скрипт останавливается:
#    заполните info.json и запустите ту же команду ещё раз.
# 3. scripts/import.mjs: страницы в source_pages, оригинал в закрытое хранилище source-files.
# 4. lineage-scan.ts --write: черновики связей из новой книги (ничего не публикуется).
# Ключ service_role берётся только из окружения и никуда не сохраняется.
set -eu
[ $# -eq 2 ] || { echo "Использование: sh scripts/add-to-library.sh <файл.djvu|файл.pdf> <папка-slug>"; exit 1; }
file=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
slug=$2
root=$(cd "$(dirname "$0")/.." && pwd)
lib="$root/sources-library"
[ -f "$file" ] || { echo "Нет файла: $file"; exit 1; }
[ -n "${SUPABASE_SERVICE_ROLE_KEY:-}" ] || { echo "Нужен SUPABASE_SERVICE_ROLE_KEY в окружении (не сохранять в файлы)"; exit 1; }
SUPABASE_URL=${SUPABASE_URL:-$(sed -n 's/^SUPABASE_URL=//p' "$root/.env" | tr -d '"')}
export SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY

if [ ! -f "$lib/$slug/pages.jsonl" ]; then
  python3 "$root/scripts/prepare.py" "$file" "$slug"
fi

missing=$(python3 -I -c '
import json, sys
info = json.load(open(sys.argv[1]))
need = {"title": "название", "author_or_organization": "автор", "publication_year": "год", "citation": "строка для цитаты"}
print(", ".join(v for k, v in need.items() if not info.get(k)))
' "$lib/$slug/info.json")
if [ -n "$missing" ]; then
  echo "Заполните в $lib/$slug/info.json: $missing. Потом запустите эту же команду ещё раз."
  exit 2
fi

node "$root/scripts/import.mjs" "$slug"
node "$root/scripts/lineage-scan.ts" --write
echo "Готово: книга в библиотеке, черновики связей ждут в админке («Связи фамилий»)."
