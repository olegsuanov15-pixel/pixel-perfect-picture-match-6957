#!/bin/bash
# Дирижёр конвейера набора фамилий: scripts/nabor-run.sh [пачек=1] [размер=10] [параллельно=5, не больше 5]
# Подробно: scripts/nabor/dirizher.py. Журнал: data/nabor/dirizher.log, отчёт пачки: data/nabor/pachka-N/otchet.md
set -euo pipefail
cd "$(dirname "$0")/.."
exec python3 -u scripts/nabor/dirizher.py "${1:-1}" "${2:-10}" "${3:-5}"
