#!/usr/bin/env bash
# Builds the presentation: slides/dist (a static site with relative paths, it
# works from any folder) and slides/paraclet.pdf. Both are committed; run this
# script again after any change in slides/. Needs the dev shell (slidev,
# chromium, img2pdf, python3).
#
# The PDF is made of screenshots at twice the resolution: Slidev's own export
# needs Playwright, and its print view does not print with a bare Chromium.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
slides="$root/slides"
port=${PORT:-28780}
work=$(mktemp -d)
server=

cleanup() {
  [ -n "$server" ] && kill "$server" 2>/dev/null || true
  rm -rf "$work" "$slides/node_modules"
}
trap cleanup EXIT

cd "$slides"
rm -rf dist
slidev build slides.md --out dist --base ./ >/dev/null

# One slide per `#/N`; the count is the number of slides Slidev built.
total=$(grep -oh '[{,]no:[0-9]*' dist/assets/*.js | sed 's/.*://' | sort -n | tail -1)
[ -n "$total" ] || { echo "build-slides: cannot count the slides" >&2; exit 1; }

python3 -m http.server "$port" --bind 127.0.0.1 --directory dist >/dev/null 2>&1 &
server=$!
for _ in $(seq 50); do
  python3 -c "import socket; socket.create_connection(('127.0.0.1', $port), 1)" 2>/dev/null && break
  sleep 0.1
done

for i in $(seq 1 "$total"); do
  chromium --headless=new --no-sandbox --hide-scrollbars \
    --force-device-scale-factor=2 --window-size=1280,720 \
    --virtual-time-budget=5000 \
    --screenshot="$work/$(printf %03d "$i").png" \
    "http://127.0.0.1:$port/index.html#/$i" >/dev/null 2>&1
done

# 16:9 pages, 1280x720 CSS pixels at 96 dpi.
img2pdf --pagesize 960ptx540pt --title Paraclet --author Paraclet \
  -o paraclet.pdf "$work"/*.png
echo "build-slides: $total slides, slides/dist and slides/paraclet.pdf"
