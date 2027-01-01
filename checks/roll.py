#!/usr/bin/env python3
"""Puts a new version in place while everything goes on, with real programs and one PostgreSQL. A cluster of the
last release gets the program of today, one node after the other, goes back to the release, and then forward for
good. Meanwhile nodes are killed. In the end every payment has arrived once, no fee is lost, and the release is
refused, because it does not know fees.

    KVASIR_POSTGRES=... checks/roll.py [SEED]

`KVASIR_POSTGRES` is the address of an empty database. `RELEASE` names another tag than the last one, and
`KEEP=file` keeps what the programs have said."""
import io, os, pathlib, random, re, shutil, signal, subprocess, sys, tarfile, tempfile, time

import cut
from town import Failed, LEASE, NODES, SHOPS, Town

RELEASE = os.environ.get("RELEASE", "v0.2.0")
SECONDS = 50


class Roll(Town):
    def __init__(self, old, new, where, seed):
        super().__init__(old, where, SECONDS, seed)
        self.old, self.new, self.runs_new, self.hold, self.waits = old, new, set(), True, []

    def env(self, notes): return {**super().env(notes), "MARKET_HOLD": "1" if self.hold else "0"}

    def ready(self, n, since):
        """Until the next one can go. The release does not say when everything is calm."""
        self.wait(since, n.name, n.starts, "Joined", LEASE * 6)
        if n.name in self.runs_new: self.wait(since, n.name, n.starts, "Calm", LEASE * 6)
        else: time.sleep(1)

    def start(self, n, program):
        self.program = program
        (self.runs_new.add if program == self.new else self.runs_new.discard)(n.name)
        n.start()

    def replace(self, n, program):
        since = time.time()
        # Some crash instead of leaving.
        if self.rng.random() < 0.25:
            n.kill()
            self.note("killed")
        else:
            n.p.send_signal(signal.SIGINT)
            try: code = n.p.wait(LEASE * 6)
            except subprocess.TimeoutExpired: raise Failed(f"{n.name} does not leave")
            if code != 0: raise Failed(f"{n.name} has left with {code}")
            self.left.append(time.time() - since)
        self.start(n, program)
        self.ready(n, since)
        self.waits.append(time.time() - since)
        self.note("replaced")
        for x in self.nodes:
            if not x.runs(): raise Failed(f"{x.name} has ended with {x.p.returncode}")

    def risen(self): return any("Level { 0: 2 }" in l for _, _, _, l in self.said)

    def one_by_one(self, program):
        for n in self.rng.sample(self.nodes, len(self.nodes)): self.replace(n, program)

    def too_late(self, n):
        """The release comes back after the level has risen. It must do nothing, and if it had a
        vote, its notebook must stay as it is."""
        n.p.send_signal(signal.SIGINT)
        if n.p.wait(LEASE * 6) != 0: raise Failed(f"{n.name} has left with {n.p.returncode}")
        book = {p: p.read_bytes() for p in pathlib.Path(n.notes).rglob("*") if p.is_file()}
        since = time.time()
        self.start(n, self.old)
        time.sleep(LEASE * 2)
        if self.heard(since, n.name, n.starts, "Joined"): raise Failed(f"{n.name} has joined with the release, which does not know the level")
        if n.runs(): n.kill()
        # Without a vote there is nothing in the notebook that could do harm, and only its start is counted.
        votes = self.heard(since, n.name, n.starts, "Damaged") is not None
        for p, b in book.items():
            if votes and p.read_bytes() != b: raise Failed(f"the release has changed the notebook of {n.name}")
        since = time.time()
        self.start(n, self.new)
        self.ready(n, since)
        self.note("refused")

    def disturb(self):
        # Once is enough. The shops pay a little longer.
        if self.seconds == 0: return time.sleep(0.5)
        self.one_by_one(self.new)
        self.one_by_one(self.old)
        if self.risen(): raise Failed("the level has risen although it was held")
        self.hold = False
        self.one_by_one(self.new)
        since = time.time()
        while not self.risen():
            if time.time() > since + LEASE * 4: raise Failed("the level does not rise")
            time.sleep(0.05)
        self.too_late(self.nodes[self.rng.randrange(4)])
        n = self.rng.choice(self.nodes)
        since = time.time(); n.kill(); self.start(n, self.new); self.ready(n, since)
        self.note("killed")
        # Only the program of today knows what the accounts have got in fees.
        self.program, self.seconds = self.new, 0

    def fees(self):
        """What the shops have paid in fees, and what the accounts have written down."""
        ask = lambda kind, field: int(subprocess.run(["psql", os.environ["KVASIR_POSTGRES"], "-Atc", f"SELECT coalesce(sum(({field})::int), 0) FROM kvasir_record WHERE name LIKE '{kind}/%' AND NOT whole"], check=True, capture_output=True, text=True).stdout)
        return ask("shop", "body::json->'Paid'->'0'->>'fee'"), ask("account", "body::json->>'fee'")


def build(where, out): subprocess.run(["blood", "build", "kvasir.examples.market.main", "-o", out], cwd=where, check=True, stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    seed = int(sys.argv[1]) if len(sys.argv) > 1 else random.randrange(1000)
    if not os.environ.get("KVASIR_POSTGRES"): print("skip roll: KVASIR_POSTGRES names no server"); sys.exit(0)
    where = tempfile.mkdtemp()
    roll = None
    try:
        old, new = os.environ.get("OLD") or f"{where}/old", os.environ.get("PROGRAM") or f"{where}/new"
        if not os.environ.get("OLD"):
            files = subprocess.run(["git", "archive", RELEASE], cwd=cut.ROOT, check=True, capture_output=True).stdout
            tarfile.open(fileobj=io.BytesIO(files)).extractall(f"{where}/release", filter="data")
            build(f"{where}/release", old)
        if not os.environ.get("PROGRAM"): build(cut.ROOT, new)
        roll = Roll(old, new, where, seed)
        said = roll.play()
        paid, got = roll.fees()
        if paid == 0 or paid != got: raise Failed(f"the shops have paid {paid} in fees, and the accounts have {got}")
        print(re.sub(r" Others .* lease of \d+ s\.", "", said).replace("town:", f"roll from {RELEASE}:") + f". {paid} fees, and none is lost. The next node could go after {sorted(roll.waits)[len(roll.waits) // 2]:.1f} s, at most {max(roll.waits):.1f} s")
    except Failed as f:
        print(f"FAIL roll: {f}, seed {seed}")
        sys.exit(1)
    finally:
        if roll and os.environ.get("KEEP"):
            pathlib.Path(os.environ["KEEP"]).write_text("".join(f"{t:.3f} {n}.{s} {l}\n" for t, n, s, l in roll.said))
        shutil.rmtree(where)
