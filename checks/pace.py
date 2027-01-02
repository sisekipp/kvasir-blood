#!/usr/bin/env python3
"""Measures a cluster of real programs on this machine, see `cluster_bench/main.blood`.

    checks/pace.py [PROGRAM]"""
import os, pathlib, random, subprocess, sys, tempfile, threading, time

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGE, HERTZ = os.sysconf("SC_PAGE_SIZE"), os.sysconf("SC_CLK_TCK")


class Program:
    def __init__(self, program, nodes, name, port, workers, *job):
        self.said, self.p = [], subprocess.Popen([program, str(nodes), name, str(port), str(workers), *map(str, job)], stderr=subprocess.PIPE, text=True)
        self.t = threading.Thread(target=lambda: [self.said.append(l.strip()) for l in self.p.stderr], daemon=True)
        self.t.start()

    def wait(self, word, seconds=60):
        end = time.time() + seconds
        while time.time() < end:
            for l in list(self.said):
                if l.startswith("failed"): sys.exit(f"FAIL {self.p.args[1:]}: {l}")
                if word in l: return l
            time.sleep(0.05)
        sys.exit(f"FAIL {self.p.args[1:]}: has not said {word}, but {self.said}")

    def memory(self): return int(open(f"/proc/{self.p.pid}/statm").read().split()[1]) * PAGE

    def cpu(self): return sum(map(int, open(f"/proc/{self.p.pid}/stat").read().rsplit(")", 1)[1].split()[11:13])) / HERTZ

    def end(self): self.p.kill(); self.p.wait()


def run(program, nodes, workers, job, where, names, each, word, others=()):
    port = random.randrange(20000, 32000, 10)
    all = [Program(program, nodes, f"n{i}", port, workers, *others) for i in range(2, nodes + 1)] + [Program(program, nodes, "n1", port, workers, job, where, names, each)]
    out = all[-1].wait(word)
    for p in all: p.end()
    back = [l for l in all[-1].said if l.startswith(("back", "failed"))]
    return out + (f", {len(back)} came back" if back else "")


def measure(program):
    print("one node, 4 workers:", run(program, 1, 4, "direct", "here", 1000, 200, "million"))
    print("one node, 4 workers:", run(program, 1, 4, "flood", "here", 1000, 200, "million"))
    print("one node:           ", run(program, 1, 4, "ask", "here", 100, 100000, "question"))
    print("one node:           ", run(program, 1, 4, "start", "here", 200000, 1, "start"))
    print("to another node, 2 workers each:", run(program, 2, 2, "flood", "there", 1000, 100, "million"))
    print("to another node:    ", run(program, 2, 2, "ask", "there", 100, 20000, "question"))
    print("three voters agree on a new term, and an actor begins with it:", run(program, 3, 1, "agree", "here", 50, 500, "question"))
    for names, each in (1, 20000), (10, 10000), (1000, 200):
        print(f"a topic with {names} subscribers:", run(program, 1, 4, "crowd", "here", names, each, "million"))
        print(f"and in another node, 2 workers each:", run(program, 2, 2, "crowd", "there", names, each // 2, "million", ("ears", "there", names, 1)))
    print("a message in a topic, and an answer:", run(program, 1, 4, "chime", "here", 1, 50000, "back"))
    print("the same to another node:", run(program, 2, 2, "chime", "there", 1, 10000, "back", ("ears", "there", 1, 1)))
    topics(program)
    # Memory: a node alone, three nodes, and many actors.
    p = Program(program, 1, "n1", 0, 4); p.wait("ready"); time.sleep(1); one = p.memory(); p.end()
    port = random.randrange(20000, 32000, 10)
    three = [Program(program, 3, f"n{i}", port, 4) for i in (1, 2, 3)]
    for p in three: p.wait("ready")
    time.sleep(2)
    before = [p.cpu() for p in three]; time.sleep(10); used = [(p.cpu() - b) * 10 for p, b in zip(three, before)]
    print(f"memory of a node: {one / 1e6:.1f} MB alone, {three[0].memory() / 1e6:.1f} MB with two others. Without work, each needs {max(used):.1f} % of a core at most")
    for p in three: p.end()
    p = Program(program, 1, "n1", 0, 4, "start", "here", 400000, 1); p.wait("ready"); time.sleep(1); empty = p.memory(); p.wait("start"); time.sleep(1); full = p.memory(); p.end()
    print(f"memory of an actor: {(full - empty) / 400000:.0f} bytes, with its own state and mailbox")
    # A node joins while questions go on, and takes half of the actors.
    print("a second node joins and gets half of 1,000 actors, meanwhile a question every ms:", moves(program))


def topics(program):
    """Memory of subscribers that have a topic each, and of another node that has to know all of these."""
    many, size = 100000, {}
    for job in "deaf", "own":
        p = Program(program, 1, "n1", 0, 4, job, "here", many, 1); p.wait("ready"); time.sleep(3); size[job] = p.memory(); p.end()
    other = {}
    for n in 1, many:
        port = random.randrange(20000, 32000, 10)
        two, one = Program(program, 2, "n2", port, 2, "own", "there", n, 1), Program(program, 2, "n1", port, 2)
        one.wait("ready"); time.sleep(3); other[n] = one.memory()
        for p in one, two: p.end()
    print(f"{many} topics with a subscriber each: {(size['own'] - size['deaf']) / many:.0f} bytes for each of them here, and {(other[many] - other[1]) / many:.0f} in another node")


def moves(program):
    port = random.randrange(20000, 32000, 10)
    one = Program(program, 1, "n1", port, 2, "watch", "here", 1000, 12000)
    one.wait("ready"); time.sleep(5)
    two = Program(program, 2, "n2", port, 2)
    out = one.wait("question") + ", " + one.wait("slots are")
    two.end(); one.end()
    return out


if __name__ == "__main__":
    if len(sys.argv) > 1: measure(sys.argv[1])
    else:
        with tempfile.TemporaryDirectory() as where:
            program = f"{where}/program"
            subprocess.run(["blood", "build", "--release", "kvasir.cluster.bench.main", "-o", program], cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
            measure(program)
