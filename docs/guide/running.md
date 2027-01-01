---
title: Running it
description: What to think of before a program with Kvasir does real work on a server.
section: Run and look up
order: 20
---

> [!WARNING]
> Blood is [early pre-alpha](https://github.com/anomalyco/blood#readme): its developers advise against production, and its encryption has not been audited. Kvasir is tested thoroughly, but stands on that ground.
> Decide with that in mind.

## Building it

```sh
blood build --release -o app-server
```

The program needs a processor with AVX2, or an Apple M1 or newer. On an older one it does not start, unless you set
[`BLOOD_CPU=generic`](https://github.com/anomalyco/blood/blob/v0.0.28/docs/blood-defaults.md#cpu) when you build it.

Take the exact version of Kvasir and Blood that you have tested. `package.lock` belongs into your repository, and `blood toolchain use 0.0.28` notes the version of Blood in your `package.blood`.

## When it crashes

A failure ends one actor. A **trap** ends the whole process with exit code 101: an overflow, an index out of bounds, a broken `requires`. Nothing in the program can stop that. So somebody outside has to start it again,
for example systemd:

```ini
[Service]
ExecStart=/opt/app/app-server
WorkingDirectory=/var/lib/app
Restart=always
RestartSec=1
```

What survives that?

| | |
| --- | --- |
| The state of an ordinary actor | Gone |
| Messages in mailboxes | Gone |
| What a persistent actor has confirmed | [There](../../persist/README.md) |
| Messages in an `Outbox` that is stored | [Are sent again](../../delivery/README.md#what-holds) |
| Actors of a cluster | [Go on elsewhere](../../cluster/README.md#when-something-fails), after about 17 seconds |

Try it. End your program with `kill -9` while it works, and look whether everything that matters is there.

## Ending it

Wait for `SIGTERM` and [shut down in an orderly way](recipes.md#end-properly-with-ctrl-c). Every actor finishes its message then. What still waits in mailboxes goes to `discard`, and `Outcome.discarded` counts it.
If a handler takes long, so does the end. Give your service manager enough patience.

## How large?

| `Config` | Think about |
| --- | --- |
| `workers` | One for each core, and one more for each actor that [blocks](recipes.md#do-slow-work). More do not make a program faster |
| `max_actors` | The most that can live at the same time. The places are reserved at the start, and one actor too many is refused |
| `mailbox` | How long a queue may get before senders are told. It also limits open questions and timers |

An idle actor takes [about 170 bytes](../../README.md#how-fast) and one that has worked about 300, in addition to your own state. What a mailbox holds comes on top.

Measure with your own work. The numbers in the guides come from a certain machine and from actors that do nearly nothing.

## What you can see

[`kvasir.insight`](../../insight/README.md) looks at the actors from outside. It tells you when a mailbox is full, or when an actor is behind, stuck or keeps failing, and has numbers for Prometheus.
To stay on the safe side, let it run in every program that is on a server.

Kvasir writes no log by itself. These are the places where you can do that:

- **`decide`** is called for each failure, with the state, the reason and how often it has happened.
- **`finish`** gets the last state of each actor, and why it has ended.
- **`discard`** gets each accepted message that nobody has read.
- **`Outcome`** has the number of restarts and of discarded messages when the system has ended.
- **`tell` and `ask`** say when a mailbox is full. Count that. It is the first sign of too much work.
- **Links and the cluster** report what happens as [news](../../cluster/README.md#news).

## Keeping the data

- **One program for each store.** A second one is refused with `Locked`. If it was just ended, wait a moment. The exception is [`Shared`](../../persist/README.md#several-programs-in-one-store).
- **Files and SQLite:** end the program, then copy the folder, or the database with the files beside it. A copy made while it writes can be damaged.
- **PostgreSQL:** back it up as you always do. If a standby takes over, it has to [replicate synchronously](../../cluster/README.md#actors-that-store) in a cluster.
- **Restore one now and then.** A backup that nobody has ever restored is a hope.
- With [reliable delivery](../../delivery/README.md#limits), a sender and a receiver belong together. If you restore only one of them from an old copy, they notice, and stop.

## A new version of your program

What is stored was written by the old version, so the new one has to understand it. New fields need a default, and events that are stored somewhere must not be renamed. The rules are under
[Changing your types](../../persist/README.md#changing-your-types), and for messages between programs under [Messages](../../remote/README.md#messages).

Test it with a copy of real data before you do it.

Going back is the harder way. The old version silently drops fields that it does not know, and cannot read new kinds of events. [`Samples`](../../persist/README.md#changing-your-types) tells you in a test what it would lose.

In a cluster you replace one node after the other, and nobody notices. Wait for `Calm` each time, and write new things only when the [level of the cluster](../../cluster/README.md#updating) allows it.

## With Kubernetes

[`examples/kubernetes`](../../examples/kubernetes/market.yaml) has an image and a manifest for the market. For each change, [a check](../../checks/kube.py) starts a small real Kubernetes with it,
kills pods, and replaces all of them while shops pay. Each payment arrives once. We have tried one machine with three pods, and no large cluster.

Take the manifest as a beginning. It consists of these parts:

- **A [StatefulSet](https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/).** Each node keeps its name and its volume, and an update replaces one after the other, as soon as the one before is ready.
- **A [headless Service](https://kubernetes.io/docs/concepts/services-networking/service/#headless-services)**, so that each pod has a name, such as `market-0.market`. Use these names for `at` and in `founders`, and let the node listen at `0.0.0.0`.
  A pod gets a new address each time, and the others find it by its name. `publishNotReadyAddresses: true` is needed, because the founders have to find each other before they are ready.
- **`podManagementPolicy: Parallel`**. Otherwise Kubernetes starts the second founder when the first one is ready, and the first one waits for the second. Updates still go one after the other.
- **A readiness probe** that says yes from the first `Calm` on, and does not take it back. The market writes a file then. A node that is not calm for a moment because another one is being replaced can still work.
  Leave the liveness probe to something simpler, or a cluster that waits for somebody is killed for it.
- **A volume for the notebook**, so that a voter that comes back is the same one.
- **`terminationGracePeriodSeconds`** longer than `end_within`, here 60. Kubernetes sends `SIGTERM`, and your program [leaves](../../cluster/README.md#leaving).
- **A [PodDisruptionBudget](https://kubernetes.io/docs/tasks/run-application/configure-pdb/)** with `maxUnavailable: 1`, so that nobody empties two machines at the same time.
- **A [Secret](https://kubernetes.io/docs/concepts/configuration/secret/)** with the key of the cluster and the address of the database.

Build the program with [`BLOOD_CPU=generic`](https://github.com/anomalyco/blood/blob/v0.0.28/docs/blood-defaults.md#cpu) if you do not know on which machines it runs.

## Safety

- Links and clusters [encrypt what they send](../../remote/README.md#which-networks-are-safe-enough), but nobody has audited that yet. So keep them in a private network or a tunnel all the same. Take a long random key, and read it from a file or a variable, and not from the program.
- A program only gets what is in its `caps`. If it needs no network, do not give it one.
- Check what comes from outside before an actor uses it. One trap is enough to end everything.
