#!/usr/bin/env python3
"""Shops in one program pay into banks in another one, with reliable delivery, and both programs store.
Either of them is killed again and again, or both, or stopped for a while, and the connection between them is
cut. The banks fail with some payments and refuse others. In the end, each bank must have got exactly what its
shop has paid, once and in order, and each refused payment must be back.

    checks/deliver.py [SECONDS] [SEED]

With `KVASIR_POSTGRES`, the address of an empty database, the banks use PostgreSQL as well."""
import os, pathlib, random, signal, shutil, subprocess, sys, tempfile, threading, time

import cut

PAIRS = 8


class Scene:
    def __init__(self, program, where, store, seconds, seed):
        self.program, self.store, self.seconds, self.rng = program, store, seconds, random.Random(seed)
        self.port = cut.free_port()
        self.proxy = cut.Proxy(self.port)
        self.places = {"shop": f"{where}/{store}.shop", "bank": f"{where}/{store}.bank"}
        self.logs = f"{where}/{store}.log"
        self.did = {"killed": 0, "stopped": 0, "cut": 0}

    def start(self, job, last=""):
        who = "shop" if job == "shop" else "bank"
        # Two programs cannot share a store, so with PostgreSQL the shops use files.
        store = "files" if self.store == "postgres" and who == "shop" else self.store
        place = os.environ["KVASIR_POSTGRES"] if store == "postgres" else self.places[who]
        port = self.proxy.port if who == "shop" else self.port
        args = [self.program, job, str(port), "2", store, str(PAIRS), *([last] if last else [])]
        # Those that get disturbed write into a file, and only their errors matter.
        with open(self.logs, "a") as log:
            p = subprocess.Popen(args, env={**os.environ, "KVASIR_STORE": place}, stderr=log if last in ("work", "bad") else subprocess.PIPE, text=True)
        p.job = (job, last)
        return p

    def again(self, p):
        """A store can still be locked by the one before, or its server not reachable at once."""
        return self.start(*p.job) if p.poll() is not None else p

    def play(self):
        shop, bank = self.start("shop", "work"), self.start("bank", "bad")
        try:
            end = time.time() + self.seconds
            while time.time() < end:
                time.sleep(self.rng.uniform(0.02, 0.4))
                shop, bank = self.again(shop), self.again(bank)
                what = self.rng.choice(("shop", "bank", "both") * 3 + ("stop", "cut"))
                if what in ("shop", "both"): shop.kill()
                if what in ("bank", "both"): bank.kill()
                if what in ("shop", "bank", "both"): self.did["killed"] += 1
                if what == "stop":
                    p = self.rng.choice((shop, bank))
                    p.send_signal(signal.SIGSTOP); time.sleep(self.rng.choice((0.2, 1.0, 5.0))); p.send_signal(signal.SIGCONT)
                    self.did["stopped"] += 1
                if what == "cut": self.proxy.cut(self.rng); self.did["cut"] += 1
                if what in ("shop", "both"): shop.wait()
                if what in ("bank", "both"): bank.wait()
                if what in ("shop", "bank", "both") and self.rng.random() < 0.1: time.sleep(1)
            # The shops get rid of what is left, and say what they have paid.
            shop.kill(); shop.wait()
            while (bank := self.again(bank)) and time.sleep(0.5) is None and bank.poll() is not None: pass
            shops = self.last_words("shop", "0")
            bank.kill(); bank.wait()
            banks = self.last_words("look")
        finally:
            for p in (shop, bank):
                if p.poll() is None: p.kill()
        return self.judge(shops, banks)

    def last_words(self, job, last=""):
        for _ in range(50):
            p = self.start(job, last)
            try: out = p.communicate(timeout=60)[1]
            except subprocess.TimeoutExpired: p.kill(); return {}
            word = "shop" if job == "shop" else "bank"
            lines = [l.split() for l in out.splitlines()]
            said = {int(w[1]): [int(x) for x in w[2:]] for w in lines if w and w[0] == word and len(w) > 3 and w[1].isdigit()}
            if len(said) == PAIRS: return said
            time.sleep(0.2)
        return {}

    def judge(self, shops, banks):
        for line in open(self.logs):
            # The store of a program that was just killed can still be locked.
            if line.startswith("ended with") and "Wrong.Save" not in line: return False, f"FAIL {self.store}: a program {line.strip()}"
        if len(shops) != PAIRS: return False, f"FAIL {self.store}: the shops do not get rid of their payments: {shops}"
        if len(banks) != PAIRS: return False, f"FAIL {self.store}: the banks do not start any more: {banks}"
        for i, (paid, back) in shops.items():
            last, cents, refused, wrong = banks[i]
            if (last, wrong, cents, refused) != (paid, 0, 25 * (paid - refused), paid // 101) or back != refused:
                return False, f"FAIL {self.store}: shop {i} has paid {paid} times, and {back} came back, but its bank says last {last}, {cents} cents, {refused} refused, {wrong} in the wrong place"
        paid, back = (sum(x[k] for x in shops.values()) for k in (0, 1))
        if min(x[0] for x in shops.values()) < 200: return False, f"FAIL {self.store}: only {paid} payments, too few to say anything"
        did = ", ".join(f"{n} times {what}" for what, n in self.did.items())
        return True, f"ok   {self.store}: {did}, {paid} payments, each has arrived once and in order, and {back} refused ones are back"


if __name__ == "__main__":
    seconds = float(sys.argv[1]) if len(sys.argv) > 1 else 20
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else random.randrange(1000)
    where = tempfile.mkdtemp()
    try:
        program = f"{where}/program"
        subprocess.run(["blood", "build", "kvasir.delivery.bench.main", "-o", program], cwd=cut.ROOT, check=True, stdout=subprocess.DEVNULL)
        stores = ["files", "sqlite"] + (["postgres"] if os.environ.get("KVASIR_POSTGRES") else [])
        results = {}
        threads = [threading.Thread(target=lambda s=s: results.update({s: Scene(program, where, s, seconds, f"{seed} {s}").play()})) for s in stores]
        for t in threads: t.start()
        for t in threads: t.join()
        for s in stores: print(results[s][1] if s in results else f"FAIL {s}: the check itself broke")
        if "postgres" not in stores: print("skip postgres: KVASIR_POSTGRES names no server")
        good = len(results) == len(stores) and all(ok for ok, _ in results.values())
        if not good: print(f"seed {seed}")
        if not good and os.environ.get("KEEP"): shutil.copytree(where, os.environ["KEEP"], dirs_exist_ok=True)
        sys.exit(0 if good else 1)
    finally:
        shutil.rmtree(where)
