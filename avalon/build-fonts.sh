#!/bin/sh
# 改了畫面文字之後，重新產生只含用到的字的標題字體（需要 pip install fonttools brotli）
# 用法：sh avalon/build-fonts.sh <CactusClassicalSerif-Regular.ttf> <GrenzeGotisch[wght].ttf>
cd "$(dirname "$0")" || exit 1
cat page.html app.js face.js > .chars.txt
pyftsubset "$1" --text-file=.chars.txt --unicodes=U+20-7E --flavor=woff2 --layout-features='*' --output-file=title.woff2
rm .chars.txt
fonttools varLib.instancer "$2" wght=560 -o .num.ttf -q
pyftsubset .num.ttf --unicodes=U+20,U+2D,U+2F-39,U+FF0F,U+D7 --flavor=woff2 --output-file=num.woff2
rm .num.ttf
ls -la title.woff2 num.woff2
