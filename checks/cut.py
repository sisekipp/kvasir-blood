#!/usr/bin/env python3
"""Two real programs that send payments over a link, while one of them is killed or stopped, or the
connection between them is cut. Looks whether every payment has one true outcome.

    checks/cut.py [SECONDS] [SEED]"""
import os, pathlib, random, shutil, signal, socket, subprocess, sys, tempfile, threading, time

ROOT = pathlib.Path(__file__).resolve().parent.parent
RUN = 1_000_000


given, giving = set(), threading.Lock()


def free_port():
    """A port that no other scene gets. Otherwise one receiver would hear the payments of two senders."""
    while True:
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        with giving:
            if port not in given:
                given.add(port)
                return port


class Proxy:
    """Passes everything on, and can cut any connection in the middle of a message."""

    def __init__(self, to, port=0):
        self.to, self.pairs, self.closed, self.lock = to, [], False, threading.Lock()
        self.door = socket.create_server(("127.0.0.1", port))
        self.port = self.door.getsockname()[1]
        with giving: given.add(self.port)
        threading.Thread(target=self.accept, daemon=True).start()

    def accept(self):
        while True:
            a, _ = self.door.accept()
            try:
                if self.closed: raise OSError
                b = socket.create_connection(("127.0.0.1", self.to))
            except OSError:
                a.close()
                continue
            with self.lock: self.pairs.append((a, b))
            for x, y in ((a, b), (b, a)): threading.Thread(target=self.copy, args=(x, y), daemon=True).start()

    def copy(self, x, y):
        try:
            while data := x.recv(random.choice((7, 1000, 65536))): y.sendall(data)
        except OSError: pass
        self.hang_up((x, y))

    def hang_up(self, pair):
        for s in pair:
            try: s.shutdown(socket.SHUT_RDWR)
            except OSError: pass

    def cut(self, rng):
        with self.lock: pairs, self.pairs = self.pairs, []
        if pairs and rng.random() < 0.5:
            one = pairs.pop(rng.randrange(len(pairs)))
            with self.lock: self.pairs += pairs
            pairs = [one]
        for p in pairs: self.hang_up(p)


class Scene:
    def __init__(self, program, where, name, seconds, seed):
        self.program, self.where, self.name, self.seconds = program, where, name, seconds
        self.rng, self.port, self.logs, self.lives = random.Random(seed), free_port(), {"hear": [], "pay": []}, {"hear": 0, "pay": 0}
        self.proxy = Proxy(self.port) if name.startswith("cut") else None

    def start(self, who):
        n = self.lives[who]
        self.lives[who] += 1
        log = f"{self.where}/{self.name.replace(' ', '_')}.{who}.{n}"
        self.logs[who].append(log)
        port = self.proxy.port if self.proxy and who == "pay" else self.port
        # The payments go on until the last disturbance is over.
        more = ["work", str(int(self.seconds * 1000)), str(n)] if who == "pay" else ["stay"]
        with open(log, "w") as f: return subprocess.Popen([self.program, who, str(port), "2", "2", *more], stderr=f)

    def play(self):
        hear, pay = self.start("hear"), self.start("pay")
        try:
            end = time.time() + self.seconds
            times = 0
            while time.time() < end:
                # Who has called in vain for a while waits up to a second before calling again.
                time.sleep(self.rng.uniform(1.0, 2.0) if self.name == "cut for a while" else self.rng.uniform(0.1, 1.0))
                times += 1
                # Shorter and longer than the silence of 2 s and the patience of 4 s.
                pause = self.rng.choice((0.0, 0.3, 2.5)) if times % 3 else 5.0
                match self.name:
                    case "kill the receiver": hear.kill(); hear.wait(); time.sleep(pause / 10); hear = self.start("hear")
                    case "kill the sender": pay.kill(); pay.wait(); time.sleep(pause / 10); pay = self.start("pay")
                    case "stop the receiver" | "stop the sender":
                        p = hear if "receiver" in self.name else pay
                        p.send_signal(signal.SIGSTOP); time.sleep(pause); p.send_signal(signal.SIGCONT)
                    case "cut the connection": self.proxy.cut(self.rng)
                    case "cut for a while": self.proxy.closed = True; self.proxy.cut(random.Random(0)); self.proxy.cut(self.rng); time.sleep(pause); self.proxy.closed = False
            if pay.wait(self.seconds + 60) != 0: return self.fail("the sender ended with an error")
            time.sleep(0.5)
        except subprocess.TimeoutExpired: return self.fail("the sender does not end")
        finally:
            for p in (hear, pay):
                if p.poll() is None: p.kill()
                p.wait()
        return self.judge(times)

    def fail(self, why): return False, f"FAIL {self.name}: {why}"

    def judge(self, times):
        heard, sent, back, notes = [], [], {}, 0
        for log in self.logs["hear"]:
            for line in open(log).read().split("\n")[:-1]:
                w = line.split()
                if w[0] == "heard": heard.append(int(w[1]))
        for log in self.logs["pay"]:
            for line in open(log).read().split("\n")[:-1]:
                w = line.split()
                match w[0]:
                    case "sent": sent.append(int(w[1]))
                    case "back":
                        if int(w[1]) in back: return self.fail(f"payment {w[1]} came back twice")
                        back[int(w[1])] = w[2]
                    case "note": notes += 1
        last = {}
        for n in heard:
            who = n // 1_000_000_000
            if n <= last.get(who, 0): return self.fail(f"heard payment {n} after {last[who]}")
            last[who] = n
        all_heard = set(heard)
        for n, why in back.items():
            if why != "Why.Unknown" and n in all_heard: return self.fail(f"payment {n} came back with {why}, but was heard")
        lost = [n for n in sent if n not in all_heard and n not in back]
        # A program that is killed takes with it what is in its mailboxes, and what it knows.
        if lost and not self.name.startswith("kill"): return self.fail(f"nobody knows what became of {len(lost)} payments, for example {lost[0]}")
        if self.name == "kill the receiver" and len(lost) > 200 * self.lives["hear"]: return self.fail(f"{len(lost)} payments are lost")
        if len(heard) < len(sent) / 10: return self.fail(f"only {len(heard)} of {len(sent)} payments were heard")
        unknown = sum(1 for w in back.values() if w == "Why.Unknown")
        text = f"ok   {self.name}: {times} times, {len(sent)} payments, {len(heard)} heard once and in order, {len(back)} came back, {unknown} of them unknown"
        return True, text + (f", {len(lost)} lost with the program" if self.name.startswith("kill") else "")


if __name__ == "__main__":
    seconds = float(sys.argv[1]) if len(sys.argv) > 1 else 20
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else random.randrange(1000)
    where = tempfile.mkdtemp()
    try:
        program = f"{where}/program"
        subprocess.run(["blood", "build", "kvasir.remote.bench.main", "-o", program], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
        names = ["kill the receiver", "kill the sender", "stop the receiver", "stop the sender", "cut the connection", "cut for a while"]
        results = {}
        threads = [threading.Thread(target=lambda n=n: results.update({n: Scene(program, where, n, seconds, f"{seed} {n}").play()})) for n in names]
        for t in threads: t.start()
        for t in threads: t.join()
        for n in names: print(results[n][1] if n in results else f"FAIL {n}: the check itself broke")
        good = len(results) == len(names) and all(ok for ok, _ in results.values())
        if not good: print(f"seed {seed}")
        if not good and os.environ.get("KEEP"): shutil.copytree(where, os.environ["KEEP"], dirs_exist_ok=True)
        sys.exit(0 if good else 1)
    finally:
        shutil.rmtree(where)
