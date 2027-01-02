#!/usr/bin/env python3
"""Puts a new version in place while everything goes on, with real programs and one PostgreSQL. A cluster of the
last release gets the program of today, one node after the other, goes back to the release, and then forward for
good. Then one after the other turns on the log, and a view begins to count. Meanwhile nodes are killed. In the end
every payment has arrived once, no fee is lost, and no event is missing in the log from its first one on. The release
is refused by the cluster, because its level is higher than what it knows, and by the store, because of the log.

    KVASIR_POSTGRES=... checks/roll.py [SEED]

`KVASIR_POSTGRES` is the address of an empty database. `RELEASE` names another tag than the last one, and
`KEEP=file` keeps what the programs have said."""
import io, json, os, pathlib, random, re, shutil, signal, subprocess, sys, tarfile, tempfile, time

import cut
from town import Failed, LEASE, NODES, SHOPS, Town

RELEASE = os.environ.get("RELEASE", "v0.4.0")
# The highest level that the release knows. The program of today acts as if it knew one more.
KNOWS = 2
SECONDS = 75
LOG = r"E'\x01log'"


class Roll(Town):
    def __init__(self, old, new, where, seed):
        super().__init__(old, where, SECONDS, seed, more=0)
        self.old, self.new, self.hold, self.waits = old, new, True, []
        self.logs, self.log = False, {}

    def env(self, notes): return {**super().env(notes), "MARKET_HOLD": str(KNOWS) if self.hold else "0", "MARKET_NEWEST": str(KNOWS if self.program == self.old else KNOWS + 1)}

    def ready(self, n, since):
        """Until the next one can go."""
        self.wait(since, n.name, n.starts, "Calm", LEASE * 6)

    def start(self, n, program):
        self.program = program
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

    def risen(self): return any(f"Level {{ 0: {KNOWS + 1} }}" in l for _, _, _, l in self.said)

    def one_by_one(self, program, ticks=False):
        """With `ticks`, two programs of today must hear each other while the other two do not know topics."""
        for i, n in enumerate(done := self.rng.sample(self.nodes, len(self.nodes)), 1):
            self.replace(n, program)
            if ticks and i == 2: self.quiet(2, done[:2])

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

    def course(self):
        self.too_early()
        self.one_by_one(self.new, ticks=True)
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
        self.logs = True
        self.keep()
        self.one_by_one(self.new)
        self.program = self.new

    def too_early(self):
        """Somebody wants the log while the release still runs. That must fail, and harm nobody."""
        self.logs = True
        n = self.nodes[0]
        n.p.send_signal(signal.SIGINT)
        if n.p.wait(LEASE * 6) != 0: raise Failed(f"{n.name} has left with {n.p.returncode}")
        self.start(n, self.new)
        time.sleep(LEASE)
        if sql(f"SELECT count(*) FROM kvasir_record WHERE name = {LOG}") != "0": raise Failed("the log has begun although the release still runs")
        self.logs = False
        since = time.time(); n.kill(); self.start(n, self.new); self.ready(n, since)
        self.note("too early")

    def keep(self):
        """PostgreSQL keeps a copy of every record of the log, because the programs remove what the view has read."""
        sql("""CREATE TABLE kept (number bigint, body text);
            CREATE FUNCTION keep() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO kept VALUES (NEW.number, NEW.body); RETURN NULL; END $$;
            CREATE TRIGGER keep AFTER INSERT ON kvasir_record FOR EACH ROW WHEN (NEW.name = %s) EXECUTE FUNCTION keep()""" % LOG)

    def strangers(self):
        """Three programs of the release on the same database, which are a cluster of their own. Nothing of the
        others holds them back, only the store."""
        every = "SELECT count(*), max(number), md5(string_agg(name || number || body, ',' ORDER BY name, number)) FROM kvasir_record"
        before, ps = sql(every), []
        try:
            for n in ("n1", "n2", "n3"):
                env = {**self.env(f"{self.where}/stranger-{n}"), "MARKET_KEY": "the key of somebody else", "MARKET_PORT": str(self.base + 4), "MARKET_LISTEN": str(self.base + 4), "MARKET_PAYMENTS": str(2 * self.pay)}
                ps.append(subprocess.Popen([self.old, n], env=env, stderr=subprocess.PIPE, text=True))
            time.sleep(LEASE * 3)
        finally:
            for p in ps: p.kill()
        said = "".join(p.communicate()[1] for p in ps)
        if "Joined" not in said: raise Failed(f"the release does not even begin, so this says nothing: {said[-400:]}")
        if sql(every) != before: raise Failed("the release has written into a store that has a log")

    def judge_log(self):
        """From the first event of an account that is in the log, no other one is missing, and the view has them all."""
        for line in sql("SELECT json_build_array(number, body) FROM kept").split("\n"): number, body = json.loads(line); self.log[number] = json.loads(body)
        if sorted(self.log) != list(range(min(self.log), max(self.log) + 1)): raise Failed("the log has a gap")
        seen, cents = {}, 0
        for number in sorted(self.log):
            for e in self.log[number]:
                if not e[1].startswith("account/"): continue
                if e[2] != seen.get(e[1], e[2] - 1) + 1: raise Failed(f"in the log, event {e[2]} of {e[1]} comes after {seen[e[1]]}")
                seen[e[1]] = e[2]
                cents += e[3]["cents"]
        last = dict(l.split("|") for l in sql("SELECT name, max(number) FROM kvasir_record WHERE name LIKE 'account/%' GROUP BY name").split("\n"))
        if {n: int(x) for n, x in last.items()} != seen: raise Failed(f"the log ends at {seen}, and the accounts at {last}")
        if cents != self.turnover: raise Failed(f"the log has {cents} cents, and the view {self.turnover}")
        if not 0 < cents < SHOPS * self.pay: raise Failed(f"{cents} cents are in the log, so nobody paid before it or after it")
        return cents

    def whole(self, has): return all(x == self.pay for x in has.values())

    def fees(self):
        """What the shops have paid in fees, and what the accounts have written down."""
        ask = lambda kind, field: int(sql(f"SELECT coalesce(sum(({field})::int), 0) FROM kvasir_record WHERE name LIKE '{kind}/%' AND NOT whole"))
        return ask("shop", "body::json->'Paid'->'0'->>'fee'"), ask("account", "body::json->>'fee'")


def sql(text): return subprocess.run(["psql", os.environ["KVASIR_POSTGRES"], "-Atc", text], check=True, capture_output=True, text=True).stdout.rstrip("\n")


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
        cents = roll.judge_log()
        roll.strangers()
        paid, got = roll.fees()
        if paid == 0 or paid != got: raise Failed(f"the shops have paid {paid} in fees, and the accounts have {got}")
        print(re.sub(r" Others .* lease of \d+ s\.", "", said).replace("town:", f"roll from {RELEASE}:") + f". {paid} fees, and none is lost. The view has {cents} payments, all since the log was turned on. The next node could go after {sorted(roll.waits)[len(roll.waits) // 2]:.1f} s, at most {max(roll.waits):.1f} s")
    except Failed as f:
        print(f"FAIL roll: {f}, seed {seed}")
        sys.exit(1)
    finally:
        if roll and os.environ.get("KEEP"):
            pathlib.Path(os.environ["KEEP"]).write_text("".join(f"{t:.3f} {n}.{s} {l}\n" for t, n, s, l in roll.said))
        shutil.rmtree(where)
