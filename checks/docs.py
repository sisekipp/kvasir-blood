#!/usr/bin/env python3
"""Every piece of Blood code in the documentation must occur in an example, a test or a check."""
import pathlib
import re
import sys

root = pathlib.Path(__file__).resolve().parent.parent
code = [p.read_text() for d in ("examples", "actor", "stream", "persist", "remote", "delivery", "cluster", "checks") for p in sorted((root / d).rglob("*.blood"))]
diagram = (root / "actor/diagram_tests.blood").read_text()
bad = 0
for doc in ("README.md", "actor/README.md", "stream/README.md", "persist/README.md", "remote/README.md", "delivery/README.md", "cluster/README.md"):
    for kind, body in re.findall(r"^```(rust|mermaid)\n(.*?)^```$", (root / doc).read_text(), re.M | re.S):
        if kind == "mermaid":
            ok = re.findall(r'^        "(.*)",$', diagram, re.M) == body.splitlines()
        else:
            ok = body.startswith("Package {") or any(body in c for c in code)
        if not ok:
            bad += 1
            print(f"{doc}: not in any example:\n{body}")
print("ok  documentation" if not bad else f"FAIL  {bad} pieces")
sys.exit(bad > 0)
