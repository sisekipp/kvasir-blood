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
mkdir -p "$studio/src/examples/flagship/kvasir"
cp main.blood logo.blood jetbrains-mono-bold.ttf "$studio/src/examples/flagship/kvasir/"
(cd "$studio" && ./scripts/bloodshot verify kvasir && ./scripts/bloodshot render kvasir "$assets/kvasir.mp4")
ffmpeg -v error -y -i "$assets/kvasir.mp4" -an -vf "fps=25,scale=960:-1:flags=lanczos:in_color_matrix=bt709:in_range=tv,format=bgra" \
    -c:v libwebp_anim -quality 80 -compression_level 6 -loop 0 "$assets/kvasir.webp"
