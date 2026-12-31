#!/bin/sh
# Builds the website into site/dist: Kvasir as WebAssembly for the scenes, and the pages.
# It needs Blood, clang and wasm-ld. To look at it:
#   site/build.sh && python3 -m http.server -d site/dist
set -eu
cd "$(dirname "$0")/.."
out=site/dist
rm -rf "$out"
mkdir -p "$out"
blood build kvasir.site.live.root -o "$out/kvasir.wasm" --emit cdylib --target wasm32-unknown-unknown --opt z
blood run kvasir.site.builder.main -- . "$out"
