#!/usr/bin/env python3
"""A cluster of four real programs with one PostgreSQL. Shops pay into accounts, and everybody lives on some
node. Meanwhile nodes are killed, stopped for longer than their lease, sent away in an orderly way, cut off,
and lose their folders. In the end, every account must have got each payment of its shop once, and the view over
the events of all of them must have the same sum.

    KVASIR_POSTGRES=... checks/town.py [SECONDS] [SEED]

`KVASIR_POSTGRES` is the address of an empty database. `KEEP=file` keeps what the programs have said."""
import os, pathlib, random, re, shutil, signal, socket, subprocess, sys, tempfile, threading, time

import cut

SHOPS, LEASE = 24, 3.0
NODES = ["n1", "n2", "n3", "n4"]


def free_block():
    """Two times ten ports in a row that nobody uses: one that the others call, and one behind the proxy."""
    while True:
        base = random.randrange(20000, 32000, 20)
        try:
            for p in range(base, base + 20): socket.create_server(("127.0.0.1", p)).close()
            return base
        except OSError: pass


class Node:
    def __init__(self, town, name):
        self.town, self.name, self.starts, self.p, self.stopped = town, name, 0, None, False
        self.notes = f"{town.where}/{name}"

    def start(self):
        self.starts += 1
        self.p = subprocess.Popen([self.town.program, self.name], env=self.town.env(self.notes), stderr=subprocess.PIPE, text=True)
        threading.Thread(target=self.listen, args=(self.p, self.starts), daemon=True).start()

    def listen(self, p, start):
        for line in p.stderr: self.town.hear(self.name, start, line.rstrip("\n"))

    def kill(self): self.p.kill(); self.p.wait()

    def runs(self): return self.p is not None and self.p.poll() is None


class Town:
    def __init__(self, program, where, seconds, seed):
        self.program, self.where, self.seconds, self.rng = program, where, seconds, random.Random(seed)
        self.base = free_block()
        self.proxies = [cut.Proxy(self.base + 10 + i, self.base + i) for i in range(1, 5)]
        self.nodes = [Node(self, n) for n in NODES]
        self.said, self.lock, self.did = [], threading.Lock(), {}
        self.pay = int(seconds / 0.25)
        self.logs, self.turnover = True, None

    def env(self, notes):
        return {**os.environ, "MARKET_STORE": os.environ["KVASIR_POSTGRES"], "MARKET_NOTES": notes, "MARKET_PORT": str(self.base), "MARKET_LISTEN": str(self.base + 10),
                "MARKET_SHOPS": str(SHOPS), "MARKET_PAYMENTS": str(self.pay), "MARKET_PAUSE": "200", "MARKET_LEASE": str(int(LEASE * 1000)), "MARKET_LOG": str(int(self.logs))}

    def hear(self, name, start, line):
        with self.lock: self.said.append((time.time(), name, start, line))

    def heard(self, since, who, start, what):
        """When this node has said this, or None."""
        with self.lock: return next((t for t, n, s, l in self.said if t >= since and n == who and s == start and re.search(what, l)), None)

    def wait(self, since, who, start, what, most):
        while time.time() < since + most:
            if (t := self.heard(since, who, start, what)) is not None: return t - since
            time.sleep(0.05)
        raise Failed(f"{who} has not said {what} within {most} s")

    def look(self, most):
        """What the accounts have, and the view in `turnover`. None if they do not all answer in time."""
        p = subprocess.Popen([self.program, "look"], env=self.env(f"{self.where}/look"), stderr=subprocess.PIPE, text=True)
        try: out = p.communicate(timeout=most)[1]
        except subprocess.TimeoutExpired: p.kill(); p.communicate(); return None
        has = {int(a): int(b) for a, b in re.findall(r"account (\d+) has (\d+) cents", out)}
        self.turnover = next((int(x) for x in re.findall(r"turnover is (\d+) cents", out)), None)
        return has if len(has) == SHOPS and (self.turnover is not None or not self.logs) else None

    def judge(self, has):
        for i, n in has.items():
            if n > self.pay: raise Failed(f"account {i} has {n} cents, but its shop pays only {self.pay} times")
        if self.logs and self.turnover > SHOPS * self.pay: raise Failed(f"the view has {self.turnover} cents, but there are only {SHOPS * self.pay}")

    def whole(self, has): return all(x == self.pay for x in has.values()) and (not self.logs or self.turnover == SHOPS * self.pay)

    def note(self, what): self.did[what] = self.did.get(what, 0) + 1

    def disturb(self):
        n = self.rng.choice(self.nodes)
        others = [x for x in self.nodes if x is not n]
        what = self.rng.choice(["kill", "kill", "stop", "leave", "cut", "alone", "folder"])
        since = time.time()
        self.note(what)
        match what:
            case "kill" | "folder":
                n.kill()
                # Sometimes it is back before anybody has noticed.
                if what == "folder" or self.rng.random() < 0.6: self.over.append(self.wait(since, others[0].name, others[0].starts, f"Out .*{n.name}", LEASE * 5))
                if what == "folder": shutil.rmtree(n.notes)
                since = time.time(); n.start()
                self.wait(since, n.name, n.starts, "Joined", LEASE * 6)
            case "stop":
                n.p.send_signal(signal.SIGSTOP)
                time.sleep(self.rng.choice((0.5, 1.5, 2 * LEASE)))
                n.p.send_signal(signal.SIGCONT)
            case "leave":
                n.p.send_signal(signal.SIGINT)
                try: code = n.p.wait(LEASE * 6)
                except subprocess.TimeoutExpired: raise Failed(f"{n.name} does not leave")
                if code != 0: raise Failed(f"{n.name} has left with {code}")
                self.left.append(time.time() - since)
                since = time.time(); n.start()
                self.wait(since, n.name, n.starts, "Joined", LEASE * 6)
            case "cut": self.proxies[self.nodes.index(n)].cut(self.rng)
            case "alone":
                # Nobody reaches anybody, so everybody has to give up what it has.
                for p in self.proxies: p.closed = True
                for p in self.proxies: p.cut(random.Random(0)); p.cut(random.Random(1)); p.cut(random.Random(0))
                time.sleep(self.rng.choice((1.0, 2 * LEASE)))
                for p in self.proxies: p.closed = False
        time.sleep(self.rng.uniform(0.2, 2.0))
        for x in self.nodes:
            if not x.runs(): raise Failed(f"{x.name} has ended with {x.p.returncode}")

    def play(self):
        self.over, self.left = [], []
        try:
            for n in self.nodes: n.start()
            begin = time.time()
            while any(self.heard(0, n.name, 1, "Joined") is None for n in self.nodes):
                if time.time() > begin + 30: raise Failed("the cluster does not begin")
                time.sleep(0.05)
            end = time.time() + self.seconds
            while time.time() < end: self.disturb()
            # Now everything has to arrive.
            has, end = None, time.time() + 60 + self.seconds
            while time.time() < end:
                has = self.look(20)
                if has:
                    self.judge(has)
                    if self.whole(has): break
                time.sleep(0.5)
            else: raise Failed(f"not everything has arrived, but {has} of {self.pay} each, and {self.turnover} in the view")
            time.sleep(2)
            has = self.look(30)
            if has is None: raise Failed("the accounts do not answer any more")
            if not self.whole(has): raise Failed(f"it goes on changing: {has}, and {self.turnover} in the view")
            for n in self.nodes: n.p.send_signal(signal.SIGTERM)
            for n in self.nodes:
                try:
                    if n.p.wait(LEASE * 8) != 0: raise Failed(f"{n.name} has ended with {n.p.returncode}")
                except subprocess.TimeoutExpired: raise Failed(f"{n.name} does not end")
        finally:
            for n in self.nodes:
                if n.runs(): n.kill()
        did = ", ".join(f"{k} {v}" for k, v in sorted(self.did.items()))
        middle = lambda x: f"{sorted(x)[len(x) // 2]:.1f} s, at most {max(x):.1f} s" if x else "never"
        return f"ok   town: {did}. {SHOPS * self.pay} payments, each has arrived once{', also in the view' if self.logs else ''}. Others noticed a dead node after {middle(self.over)}, with a lease of {LEASE:.0f} s. Leaving took {middle(self.left)}"


class Failed(Exception): pass


if __name__ == "__main__":
    seconds = float(sys.argv[1]) if len(sys.argv) > 1 else 40
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else random.randrange(1000)
    if not os.environ.get("KVASIR_POSTGRES"): print("skip town: KVASIR_POSTGRES names no server"); sys.exit(0)
    where = tempfile.mkdtemp()
    town = None
    try:
        program = os.environ.get("PROGRAM") or f"{where}/program"
        if not os.environ.get("PROGRAM"): subprocess.run(["blood", "build", "kvasir.examples.market.main", "-o", program], cwd=cut.ROOT, check=True, stdout=subprocess.DEVNULL)
        town = Town(program, where, seconds, seed)
        print(town.play())
    except Failed as f:
        print(f"FAIL town: {f}, seed {seed}")
        sys.exit(1)
    finally:
        if town and os.environ.get("KEEP"):
            pathlib.Path(os.environ["KEEP"]).write_text("".join(f"{t:.3f} {n}.{s} {l}\n" for t, n, s, l in town.said))
        shutil.rmtree(where)
