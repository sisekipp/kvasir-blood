#!/usr/bin/env python3
"""Stops a PostgreSQL in the middle, as if the machine had lost its power, while three programs store their events in it
and a view in each of them reads the events of all. Afterwards everything that was called safe must be there, and every
view must have each event once.

    checks/crash.py [ROUNDS]

It starts a server of its own, and needs the programs of PostgreSQL. `PROGRAM` names a `persist_bench` that is built
already."""
import glob, os, pathlib, random, shutil, subprocess, sys, tempfile, time

from cut import ROOT
from kill_words import said

HOMES = ("1", "2", "3")


class Server:
    def __init__(self, where):
        self.bin = os.environ.get("PGBIN") or max(glob.glob("/usr/lib/postgresql/*/bin"), default=None)
        self.where, self.port = where, random.randrange(20000, 30000)
        self.url = f"postgres://postgres@127.0.0.1:{self.port}/postgres?sslmode=disable"

    def run(self, command):
        # PostgreSQL does not run as root.
        args = ["su", "postgres", "-c", command] if os.geteuid() == 0 else ["sh", "-c", command]
        subprocess.run(args, check=True, stdout=subprocess.DEVNULL, cwd="/")

    def make(self): self.run(f"{self.bin}/initdb -D {self.where}/data -A trust -U postgres")
    def start(self): self.run(f"{self.bin}/pg_ctl -D {self.where}/data -l {self.where}/log -o '-p {self.port} -k {self.where} -c max_connections=50' -w start")
    # The server does not write anything any more, also not what it has in its memory.
    def crash(self): self.run(f"{self.bin}/pg_ctl -D {self.where}/data -m immediate stop")


def words(text):
    """Without what it says about the end of the server."""
    return said("".join(l + "\n" for l in text.split("\n")[:-1] if l.startswith(("has ", "safe ", "view "))))


def begin(program, url, home, what, to=subprocess.PIPE): return subprocess.Popen([program, "shared", what], env={**os.environ, "KVASIR_STORE": url, "KVASIR_HOME": home}, stderr=to, text=True)


def play(program, server, rounds):
    known, payments = {}, 0
    server.make()
    for i in range(rounds):
        server.start()
        # Nobody reads a pipe meanwhile, and then the programs would stand still.
        notes = [open(f"{server.where}/said{h}", "w+") for h in HOMES]
        ps = [begin(program, server.url, h, "work", f) for h, f in zip(HOMES, notes)]
        time.sleep(random.uniform(0.5, 1.5))
        server.crash()
        for h, p, f in zip(HOMES, ps, notes):
            # They notice it by themselves. It does not matter how they end.
            try: p.wait(timeout=3)
            except subprocess.TimeoutExpired: p.kill(); p.wait()
            f.seek(0); text = f.read(); f.close()
            for who, n in words(text)[1].items(): known[h, who] = max(known.get((h, who), 0), n)
        server.start()
        has, views = {}, []
        for h in HOMES:
            there, _, view = words(begin(program, server.url, h, "have").communicate(timeout=60)[1])
            views.append(view)
            for who, x in there.items(): has[h, who] = x
        for who, n in known.items():
            if has[who][0] < n: sys.exit(f"FAIL crash: account {who} has {has[who][0]} payments, but {n} were safe")
        for who, (n, cents) in has.items():
            if cents != n * (n - 1) // 2: sys.exit(f"FAIL crash: account {who} has {n} payments, but the wrong sum {cents}")
        sums = (sum(n for n, _ in has.values()), sum(c for _, c in has.values()))
        if sums[0] <= payments: sys.exit("FAIL crash: nobody has stored anything")
        payments = sums[0]
        for h, view in zip(HOMES, views):
            if view != sums: sys.exit(f"FAIL crash: the view of program {h} says {view}, but the accounts say {sums}")
        unheard = payments - sum(known.values())
        server.crash()
    print(f"ok   crash: PostgreSQL stopped {rounds} times in the middle, {payments} payments of three programs, {unheard} of them stored without a word, and every view has them all")


if __name__ == "__main__":
    rounds = int(sys.argv[1]) if len(sys.argv) > 1 else 5
    where = tempfile.mkdtemp()
    server = Server(where)
    if not server.bin: print("skip crash: there is no PostgreSQL here"); sys.exit(0)
    try:
        if os.geteuid() == 0: shutil.chown(where, "postgres")
        program = os.environ.get("PROGRAM") or f"{where}/program"
        if not os.environ.get("PROGRAM"): subprocess.run(["blood", "build", "kvasir.persist.bench.main", "-o", program], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
        play(program, server, rounds)
    finally:
        if pathlib.Path(f"{where}/data/postmaster.pid").exists(): server.crash()
        shutil.rmtree(where)
