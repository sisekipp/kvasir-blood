#!/usr/bin/env python3
"""The market in a small real Kubernetes, with the manifest of `examples/kubernetes`. Pods are killed and come back
with another address, and then all of them are replaced, while shops go on paying. In the end, every account must have
got each payment once, the view over all accounts must have the same sum, and the other pods must still know each other by name.

    checks/kube.py [SEED]

It needs Docker and the right to start a container with all privileges, in which k3s runs. `PROGRAM` names a market that
is built already, and `KEEP=file` keeps what the pods have said."""
import json, os, pathlib, random, re, shutil, subprocess, sys, tempfile, time

ROOT = pathlib.Path(__file__).resolve().parent.parent
K3S = "rancher/k3s:v1.33.6-k3s1"
# What k3s starts by itself. It gets them from here, so that nothing in there needs the internet.
PARTS = ["rancher/mirrored-pause:3.6", "rancher/mirrored-coredns-coredns:1.13.1", "rancher/local-path-provisioner:v0.0.32", "rancher/mirrored-library-busybox:1.36.1", "postgres:16"]
SHOPS, SECONDS, PAUSE, LEASE = 24, 60, 0.25, 5
PAYMENTS = int(SECONDS / PAUSE)
NODES = ["market-0", "market-1", "market-2"]
BESIDE = f"""
apiVersion: v1
kind: Secret
metadata: {{ name: market }}
stringData: {{ key: a key that only this check uses, store: "postgres://postgres:secret@postgres/postgres?sslmode=disable" }}
---
apiVersion: v1
kind: ConfigMap
metadata: {{ name: market }}
data: {{ MARKET_SHOPS: "{SHOPS}", MARKET_PAYMENTS: "{PAYMENTS}", MARKET_PAUSE: "{int(PAUSE * 1000)}", MARKET_LEASE: "{LEASE * 1000}", MARKET_LOG: "1" }}
---
apiVersion: v1
kind: Service
metadata: {{ name: postgres }}
spec: {{ selector: {{ app: postgres }}, ports: [{{ port: 5432 }}] }}
---
apiVersion: v1
kind: Pod
metadata: {{ name: postgres, labels: {{ app: postgres }} }}
spec: {{ containers: [{{ name: postgres, image: "postgres:16", env: [{{ name: POSTGRES_PASSWORD, value: secret }}], readinessProbe: {{ exec: {{ command: [pg_isready, -h, 127.0.0.1] }}, periodSeconds: 1 }} }}] }}
"""


class Failed(Exception): pass


def run(*args, given=None, most=120, check=True):
    p = subprocess.run(args, input=given, capture_output=True, text=True, timeout=most)
    if check and p.returncode: raise Failed(f"{' '.join(args[:6])}: {(p.stderr or p.stdout).strip()[-600:]}")
    return p.stdout


class Kube:
    def __init__(self, where):
        self.name, self.where, self.said = f"kvasir-kube-{os.getpid()}", where, {}

    def begin(self):
        """Starts k3s. Its images lie in a folder that it reads first."""
        images = f"{self.where}/agent/images"
        os.makedirs(images)
        for i in [K3S, *PARTS]:
            if not run("docker", "images", "-q", i).strip(): run("docker", "pull", "-q", i, most=300)
        run("docker", "save", "-o", f"{images}/all.tar", *PARTS, "kvasir-market:1", "kvasir-market:2", most=300)
        run("docker", "run", "-d", "--name", self.name, "--privileged", "--tmpfs", "/run", "--tmpfs", "/var/run", "-v", f"{self.where}:/var/lib/rancher/k3s", K3S,
            "server", "--disable", "traefik,metrics-server,servicelb", "--snapshotter", "native")
        # In some containers nobody may protect a process from the killer of the system. Then containerd must not try.
        if not int(re.search(r"CapEff:\s*(\w+)", open("/proc/self/status").read())[1], 16) >> 24 & 1 and os.geteuid() == 0:
            made = pathlib.Path(f"{self.where}/agent/etc/containerd/config.toml")
            self.until(lambda: made.exists() and "cri.v1.runtime'" in made.read_text(), 60, "k3s does not begin")
            (made.parent / "config-v3.toml.tmpl").write_text(made.read_text().replace("[plugins.'io.containerd.cri.v1.runtime']\n", "[plugins.'io.containerd.cri.v1.runtime']\n  restrict_oom_score_adj = true\n"))
            run("docker", "restart", "-t", "1", self.name)
        self.until(lambda: "created" in self.ctl("get", "serviceaccount", "default", "-o", "jsonpath=created", check=False), 90, "Kubernetes does not begin")

    def until(self, what, most, why):
        end = time.time() + most
        while not what():
            if time.time() > end: raise Failed(why)
            time.sleep(0.5)

    def ctl(self, *args, given=None, most=180, check=True): return run("docker", "exec", "-i", self.name, "kubectl", *args, given=given, most=most, check=check)

    def pods(self):
        """The address of each pod that is ready, and which one it is."""
        out = {}
        for p in json.loads(self.ctl("get", "pods", "-l", "app=market", "-o", "json"))["items"]:
            s = p["status"]
            if "deletionTimestamp" not in p["metadata"] and any(c["type"] == "Ready" and c["status"] == "True" for c in s.get("conditions", [])): out[p["metadata"]["name"]] = (s["podIP"], p["metadata"]["uid"], p["spec"]["containers"][0]["image"])
        return out

    def kill(self, n):
        """Ends a program without a word. Kubernetes alone would let it say goodbye, and would start it again in the same pod."""
        run("docker", "exec", self.name, "sh", "-c", f"kill -9 $(crictl inspect -o go-template --template '{{{{.info.pid}}}}' $(crictl ps -q --name '^market$' --label io.kubernetes.pod.name={n})) && kubectl delete pod {n} --force --grace-period=0")

    def hear(self):
        """What the pods have said, also those that are gone by now if this was called in time."""
        for n in NODES:
            uid = self.ctl("get", "pod", n, "-o", "jsonpath={.metadata.uid}", check=False)
            if uid: self.said[f"{n} {uid}"] = self.ctl("logs", n, check=False)

    def look(self):
        """What the accounts have, cents and fees, and under `all` what the view has."""
        out = run("docker", "exec", self.name, "kubectl", "exec", "market-0", "--", "sh", "-c", "MARKET_NOTES=/tmp/look timeout 40 /market look 2>&1", most=60, check=False)
        has = {int(a): (int(b), int(c)) for a, b, c in re.findall(r"account (\d+) has (\d+) cents and (\d+) in fees", out)}
        for b, c in re.findall(r"turnover is (\d+) cents and (\d+) in fees", out): has["all"] = (int(b), int(c))
        return has

    def end(self): run("docker", "rm", "-f", "-v", self.name, check=False)


def play(k, rng):
    k.begin()
    k.ctl("apply", "-f", "-", given=BESIDE)
    k.ctl("wait", "--for=condition=Ready", "pod/postgres", "--timeout=90s")
    begin = time.time()
    k.ctl("apply", "-f", "-", given=(ROOT / "examples/kubernetes/market.yaml").read_text())
    k.ctl("rollout", "status", "statefulset/market", "--timeout=90s")
    there = time.time() - begin
    first = k.pods()
    if sorted(first) != NODES: raise Failed(f"only {sorted(first)} are ready")
    # Each of them once without a word, and then it gets another address.
    back, moved = [], 0
    for n in rng.sample(NODES, 3):
        k.hear()
        before, since = k.pods()[n], time.time()
        k.kill(n)
        k.until(lambda: n in (p := k.pods()) and p[n][1] != before[1] and len(p) == 3, 90, f"{n} does not come back")
        back.append(time.time() - since)
        moved += k.pods()[n][0] != before[0]
    if moved == 0: raise Failed("no pod has got another address, so this says nothing about names")
    k.hear()
    since = time.time()
    k.ctl("set", "image", "statefulset/market", "market=kvasir-market:2")
    k.ctl("rollout", "status", "statefulset/market", "--timeout=170s")
    update = time.time() - since
    if any(p[2] != "kvasir-market:2" for p in k.pods().values()): raise Failed("not everybody was replaced")
    # Now everything has to arrive.
    has, end = {}, time.time() + SECONDS + 60
    while len(has) <= SHOPS or any(c < PAYMENTS for c, _ in has.values()) or has["all"] != tuple(map(sum, zip(*(x for i, x in has.items() if i != "all")))):
        if time.time() > end: raise Failed(f"not everything has arrived, but {has} of {PAYMENTS} each")
        has = k.look()
        for i, (c, f) in has.items():
            if i != "all" and c > PAYMENTS: raise Failed(f"account {i} has {c} cents, but its shop pays only {PAYMENTS} times")
        time.sleep(1)
    time.sleep(2)
    again = k.look()
    if again != has: raise Failed(f"the accounts go on changing: {has}, then {again}")
    k.hear()
    return (f"ok   kube: {SHOPS * PAYMENTS} payments in Kubernetes, each of them once, also in the view. Three pods were ready after {there:.0f} s. Each was killed and was back after {min(back):.0f} to {max(back):.0f} s, "
            f"{moved} with another address, and replacing all of them took {update:.0f} s")


if __name__ == "__main__":
    seed = int(sys.argv[1]) if len(sys.argv) > 1 else random.randrange(1000)
    where = tempfile.mkdtemp()
    k = None
    try:
        home = f"{where}/image"
        os.makedirs(home); os.makedirs(f"{where}/k3s")
        shutil.copy(ROOT / "examples/kubernetes/Dockerfile", home)
        if os.environ.get("PROGRAM"): shutil.copy(os.environ["PROGRAM"], f"{home}/market")
        else: subprocess.run(["blood", "build", "kvasir.examples.market.main", "--release", "-o", f"{home}/market"], cwd=ROOT, env={**os.environ, "BLOOD_CPU": "generic"}, check=True, stdout=subprocess.DEVNULL)
        run("docker", "build", "-q", "-t", "kvasir-market:1", home, most=300)
        # The same program, as if it were a newer one.
        run("docker", "tag", "kvasir-market:1", "kvasir-market:2")
        k = Kube(f"{where}/k3s")
        print(play(k, random.Random(seed)))
    except (Failed, subprocess.TimeoutExpired) as f:
        print(f"FAIL kube: {f}, seed {seed}")
        if k: print(k.ctl("get", "pods", "-o", "wide", check=False), *[l for l in k.ctl("get", "events", "--sort-by=.lastTimestamp", check=False).split("\n")[-12:]], sep="\n")
        if k: k.hear()
        sys.exit(1)
    finally:
        if k and os.environ.get("KEEP"): pathlib.Path(os.environ["KEEP"]).write_text("".join(f"== {n}\n{t}\n" for n, t in k.said.items()))
        if k: k.end()
        shutil.rmtree(where, ignore_errors=True)
