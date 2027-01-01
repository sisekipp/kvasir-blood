#!/bin/sh
# Programs that must not compile (`refused`), and programs whose end matters (`ends`). `blood test`
# can express neither, so each program takes the place of the benchmark in a copy of the workspace.
# The first line of a program says what is expected.
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp -r "$root/workspace.blood" "$root/package.lock" "$root/actor" "$root/stream" "$root"/insight* "$root/testkit" "$root/bench" "$root"/examples* "$root/site" "$root"/delivery* "$root"/persist* "$root"/remote* "$root"/cluster* "$tmp/"
rm -f "$tmp"/site/*/*_tests.blood "$tmp"/actor/*_tests.blood "$tmp"/stream/*_tests.blood "$tmp"/insight*/*_tests.blood "$tmp"/testkit/*_tests.blood "$tmp"/examples*/*_tests.blood "$tmp"/persist*/*_tests.blood "$tmp"/delivery*/*_tests.blood "$tmp"/remote*/*_tests.blood "$tmp"/cluster*/*_tests.blood
cd "$tmp" || exit 1
bad=0
say() { echo "$1  $2"; [ "$1" = ok ] || bad=1; }

for f in "$root"/checks/refused/*.blood; do
    want=$(sed -n '1s|^// refused: ||p' "$f")
    # Programs that use a link take the place of its benchmark.
    if grep -q '^namespace kvasir.remote.bench' "$f"; then place=remote_bench; else place=bench; fi
    cp "$f" $place/main.blood
    if out=$(blood check 2>&1); then say FAIL "$(basename "$f"): was accepted"
    elif echo "$out" | grep -q -- "$want"; then say ok "$(basename "$f")"
    else say FAIL "$(basename "$f"): refused for another reason"; echo "$out" | head -8; fi
    cp "$root/$place/main.blood" $place/main.blood
done
for f in "$root"/checks/ends/*.blood; do
    want=$(sed -n '1s|^// exits: ||p' "$f")
    cp "$f" bench/main.blood
    if ! out=$(blood build kvasir.bench.main -o "$tmp/program" 2>&1); then say FAIL "$(basename "$f"): does not build"; echo "$out" | head -8; continue; fi
    "$tmp/program" >/dev/null 2>&1; got=$?
    if [ "$got" = "$want" ]; then say ok "$(basename "$f")"; else say FAIL "$(basename "$f"): exit $got instead of $want"; fi
done
exit $bad
