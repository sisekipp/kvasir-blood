#!/usr/bin/env python3
"""Runs every test. Most run in release mode, as fast as programs do. Some need Blood's VM, which can
decide what each thread does, and `blood test --release` refuses those. They run there afterwards.

    checks/tests.py [TARGET...]

It fails if a test fails, or if there is one that neither of the two could run. Without
`KVASIR_POSTGRES`, the address of an empty database, the tests of PostgreSQL say so and do nothing."""
import re, subprocess, sys


def run(*args):
    """What was said, the tests that were refused with the reason, and how many have passed."""
    p = subprocess.Popen(["blood", "test", *args], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    out = []
    for line in p.stdout:
        out.append(line)
        if not re.match(r"kvasir\.|  pass|refused ", line): print(line, end="", flush=True)
    p.wait()
    text = "".join(out)
    sums = re.findall(r"listed=\d+ picked=(\d+) executed=\d+ passed=(\d+) failed=(\d+)", text)
    if not sums: sys.exit(f"FAIL  blood test {' '.join(args[:3])} has no result\n{text[-3000:]}")
    return re.findall(r"^refused (.+?): ((?:the test|the VM|test).*)", text, re.M), int(sums[-1][1]), int(sums[-1][2]), text.count("\nrefused ")


refused, passed, failed, lines = run("--release", *sys.argv[1:])
if len(refused) != lines: sys.exit(f"FAIL  {lines} tests were refused, but only {len(refused)} of them could be read")
left = [name for name, why in refused if "VM fibers" in why]
bad = [f"{name}: {why}" for name, why in refused if "VM fibers" not in why]
print(f"release: {passed} passed, {failed} failed, {len(left)} need the VM", flush=True)
if left:
    again, more, wrong, lines = run("--engine", "vm", *left)
    bad += [f"{name}: {why}" for name, why in again]
    if more + wrong + lines != len(left): bad.append(f"only {more + wrong + lines} of {len(left)} tests have run on the VM")
    print(f"VM: {more} passed, {wrong} failed", flush=True)
    failed += wrong
for b in bad: print(f"FAIL  {b}")
sys.exit(bool(failed or bad))
