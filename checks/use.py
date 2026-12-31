#!/usr/bin/env python3
"""Adds Kvasir to new projects, exactly as each guide says under "Add it", and compiles a program with it.

It takes the last commit of this repository, not GitHub, under the tag that the guides name."""
import concurrent.futures, os, pathlib, re, shutil, subprocess, sys, tempfile

root = pathlib.Path(__file__).resolve().parent.parent
URL = "https://github.com/sisekipp/kvasir-blood.git"
env = dict(os.environ, BLOOD_PKG_ALLOW_LOCAL="1")


def run(*what, at): return subprocess.run(what, cwd=at, env=env, capture_output=True, text=True)


def use(tmp, name, manifest):
    at = tmp / name
    at.mkdir()
    (at / "package.blood").write_text(manifest.replace(URL, f"file://{tmp}/kvasir").replace('name: "my.app"', 'name: "my.app"\n    entry: "my.app.main"\n    toolchain: "0.0.28"', 1))
    (at / "main.blood").write_text((root / "examples/account.blood").read_text().replace("kvasir.examples.account", "my.app"))
    for step in (["pkg", "lock"], ["check"], ["run"]):
        r = run("blood", *step, at=at)
        # The program of this example ends with a failure of its actor, and says so.
        if r.returncode != 0 or (step == ["run"] and "missing: 20" not in r.stdout + r.stderr): return f"FAIL  {name}: blood {' '.join(step)}\n{(r.stdout + r.stderr)[-1500:]}"
    return f"ok  {name}"


tmp = pathlib.Path(tempfile.mkdtemp())
try:
    run("git", "clone", "-q", str(root), str(tmp / "kvasir"), at=tmp)
    all, tags = {}, set()
    for guide in sorted(root.glob("*/README.md")):
        for i, m in enumerate(re.findall(r"^```rust\n(Package \{.*?)^```$", guide.read_text(), re.M | re.S)):
            all[f"{guide.parent.name}-{i + 1}"] = m
            tags |= set(re.findall(r'tag: "([^"]+)"', m))
    for t in tags: run("git", "tag", "-f", t, at=tmp / "kvasir")
    with concurrent.futures.ThreadPoolExecutor(4) as pool: said = list(pool.map(lambda x: use(tmp, *x), all.items()))
    print("\n".join(said))
    sys.exit(any(s.startswith("FAIL") for s in said) or not said)
finally:
    shutil.rmtree(tmp)
