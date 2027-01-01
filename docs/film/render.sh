#!/bin/sh
# Renders the film in the README with Bloodshot, a film studio written in Blood:
#   docs/assets/kvasir.mp4    1080p, 60 frames per second, with sound
#   docs/assets/kvasir.webp   the same without sound, small enough to play in the README
# Bloodshot is fetched into .bloodshot/ here on the first run. What it needs on Linux:
# https://github.com/anomalyco/bloodshot/blob/e313f71944afcf36d2fa6510b119a70a2204602c/docs/setup.md#linux-headless
set -eu
cd "$(dirname "$0")"
commit=e313f71944afcf36d2fa6510b119a70a2204602c
studio=${BLOODSHOT:-.bloodshot}
assets=$PWD/../assets
if [ ! -d "$studio" ]; then
    git init -q "$studio"
    git -C "$studio" remote add origin https://github.com/anomalyco/bloodshot
    git -C "$studio" fetch -q --depth 1 origin "$commit"
    git -C "$studio" checkout -q "$commit"
    (cd "$studio" && ./scripts/bloodshot setup)
fi
# Bloodshot builds only films that are inside its own tree.
film=$studio/src/examples/flagship/kvasir
mkdir -p "$film"
cp main.blood logo.blood jetbrains-mono-bold.ttf "$film/"
# The batteries are recorded from the website, with the actors running in it. This takes about ten minutes, so it is
# done once: delete .grid/ after a change of the website. It needs Node with Playwright and its Chromium.
if [ ! -f .grid/grid.mp4 ]; then
    ../../site/build.sh
    python3 -m http.server 8127 --bind 127.0.0.1 --directory ../../site/dist >/dev/null 2>&1 &
    server=$!
    trap 'kill $server' EXIT
    sleep 1
    node grid.js http://127.0.0.1:8127/ .grid
fi
cp .grid/grid.mp4 .grid/grid.txt "$film/"
(cd "$studio" && ./scripts/bloodshot verify kvasir && ./scripts/bloodshot render kvasir target/kvasir.mp4)
# Thousands of moving points need many bytes, so both files are smaller than what comes out of the studio.
ffmpeg -v error -y -i "$studio/target/kvasir.mp4" -c:v libx264 -preset slow -crf 30 -pix_fmt yuv420p -movflags +faststart -c:a copy "$assets/kvasir.mp4"
ffmpeg -v error -y -i "$studio/target/kvasir.mp4" -an -vf "fps=20,scale=800:-1:flags=lanczos:in_color_matrix=bt709:in_range=tv,format=bgra" \
    -c:v libwebp_anim -quality 35 -compression_level 4 -loop 0 "$assets/kvasir.webp"
