#!/usr/bin/env python3
"""Kills a program with persistent actors in the middle of its work, again and again, and looks
whether everything that it has called safe is there afterwards. A view reads the events of all actors
meanwhile, and in the end it must have counted each of them once.

    checks/kill.py [ROUNDS]

With `KVASIR_POSTGRES`, the address of an empty database, it does the same with PostgreSQL."""
import os, pathlib, random, shutil, sqlite3, subprocess, sys, tempfile, time

ROOT = pathlib.Path(__file__).resolve().parent.parent


def said(text):
    """What was there at the beginning, the last payment of each account that was safe, and the view."""
    has, safe, view = {}, {}, None
    for line in text.split("\n")[:-1]:  # The last line may be cut.
        match line.split():
            case ["has", who, n, cents]: has[who] = (int(n), int(cents))
            case ["safe", who, n]: safe[who] = int(n)
            case ["view", n, cents]: view = (int(n), int(cents))
            case _: return None  # The store was still locked by the one before.
    return has, safe, view


def run(program, store, place, what, seconds):
    for _ in range(100):
        p = subprocess.Popen([program, store, what], env={**os.environ, "KVASIR_STORE": place}, stderr=subprocess.PIPE, text=True)
        if seconds is not None:
            time.sleep(seconds)
            p.kill()
        out = said(p.communicate()[1])
        if out is not None:
            return out
        time.sleep(0.05)
    sys.exit(f"FAIL {store}: does not start any more")


def check(program, store, place, rounds):
    known, payments, unheard = {}, 0, 0
    for i in range(rounds + 1):
        last = i == rounds
        has, safe, view = run(program, store, place, "have" if last else "work", None if last else random.uniform(0.05, 0.6))
        for who, (n, cents) in has.items():
            if n < known.get(who, 0): sys.exit(f"FAIL {store}: account {who} has {n} payments, but {known[who]} were safe")
            if cents != n * (n - 1) // 2: sys.exit(f"FAIL {store}: account {who} has {n} payments, but the wrong sum {cents}")
            unheard += n - known.get(who, 0)
            known[who] = n
        for who, n in safe.items():
            known[who] = max(known.get(who, 0), n)
        payments = sum(known.values())
    if view != (payments, sum(cents for _, cents in has.values())): sys.exit(f"FAIL {store}: the view says {view}, but there are {payments} payments")
    print(f"ok   {store}: killed {rounds} times, {payments} payments, {unheard} of them stored without a word, and the view has them all")


rounds = int(sys.argv[1]) if len(sys.argv) > 1 else 20
where = tempfile.mkdtemp()
try:
    program = f"{where}/program"
    subprocess.run(["blood", "build", "kvasir.persist.bench.main", "-o", program], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
    check(program, "files", f"{where}/files", rounds)
    check(program, "sqlite", f"{where}/bank.db", rounds)
    # Other programs can read it as well.
    bank = sqlite3.connect(f"{where}/bank.db")
    if bank.execute("PRAGMA integrity_check").fetchall() != [("ok",)] or bank.execute("SELECT count(DISTINCT name) FROM kvasir_record").fetchone() != (53,): sys.exit("FAIL sqlite: SQLite itself does not accept the file")
    if url := os.environ.get("KVASIR_POSTGRES"): check(program, "postgres", url, rounds)
    else: print("skip postgres: KVASIR_POSTGRES names no server")
finally:
    shutil.rmtree(where)
