#!/bin/sh
# page.sh <book> <n>: страница n из _inbox/<book>.djvu → _ocr/<book>/<n>.txt (+ png для показа)
set -e
lib=$(cd "$(dirname "$0")/../.." && pwd)/sources-library
b=$1; n=$2; d=$lib/_ocr/$b; mkdir -p $d
[ -s $d/$n.txt ] && exit 0
ddjvu -format=tiff -page=$n -mode=black $lib/_inbox/$b.djvu $d/$n.tif
tesseract $d/$n.tif $d/$n -l rus --psm 3 >/dev/null 2>&1 || : > $d/$n.txt
rm -f $d/$n.tif
