#!/usr/bin/env python3
"""Every piece of Blood code in the documentation must occur in an example, a test or a check, and every link must lead somewhere."""
import pathlib
import re
import sys

root = pathlib.Path(__file__).resolve().parent.parent
code = [p.read_text() for d in ("examples", "examples_http", "examples_insight", "insight", "insight_metrics", "actor", "stream", "persist", "remote", "delivery", "cluster", "checks") for p in sorted((root / d).rglob("*.blood"))]
diagram = (root / "actor/diagram_tests.blood").read_text()
bad = 0
docs = ["README.md", "actor/README.md", "stream/README.md", "persist/README.md", "remote/README.md", "delivery/README.md", "cluster/README.md", "insight/README.md"]
guide = [str(p.relative_to(root)) for p in sorted((root / "docs/guide").glob("*.md"))]


def prose(path):
    """The text without its code, where links and headings do not count."""
    return re.sub(r"^```.*?^```$", "", path.read_text(), flags=re.M | re.S)


def anchors(path):
    """What GitHub makes of the headings of a page."""
    found = set()
    for head in re.findall(r"^#+ (.*)$", prose(path), re.M):
        text = re.sub(r"\[([^]]*)\]\([^)]*\)", r"\1", head).strip().lower()
        slug = re.sub(r"[^\w\- ]", "", text).replace(" ", "-")
        n = 1
        while slug in found:
            slug, n = f"{slug}-{n}", n + 1
        found.add(slug)
    return found


for doc in docs + guide:
    page = root / doc
    for target in re.findall(r"\]\(([^)\s]+)\)", prose(page)):
        if re.match(r"\w+:", target):
            continue
        name, _, anchor = target.partition("#")
        to = (page.parent / name).resolve() if name else page
        if not to.exists() or anchor and to.suffix == ".md" and anchor not in anchors(to):
            bad += 1
            print(f"{doc}: leads nowhere: {target}")
for doc in docs + guide:
    for kind, body in re.findall(r"^```(rust|mermaid)\n(.*?)^```$", (root / doc).read_text(), re.M | re.S):
        if kind == "mermaid" and doc in guide:
            continue
        if kind == "mermaid":
            ok = re.findall(r'^        "(.*)",$', diagram, re.M) == body.splitlines()
        else:
            ok = body.startswith(("Package {", "Workspace {")) or any(body in c for c in code)
        if not ok:
            bad += 1
            print(f"{doc}: not in any example:\n{body}")
print("ok  documentation" if not bad else f"FAIL  {bad} pieces")
sys.exit(bad > 0)
