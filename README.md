<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg">
  <img src="docs/assets/banner-light.svg" alt="Kvasir. Actors for the Blood language. One blood, many vessels." width="860">
</picture>

[Plan](#the-plan) · [How fast](#how-fast) · [Design](openspec/changes/actor-core/design.md) · [Working on it](#working-on-it)

</div>

> [!WARNING]
> **There is nothing to install yet.** This repository holds the plan for Kvasir and no code. The numbers below come
> from small prototypes. Blood itself is early pre-alpha.

Kvasir is an actor toolkit for [Blood](https://github.com/anomalyco/blood). It takes the ideas of
[Apache Pekko](https://github.com/apache/pekko), such as typed actors, supervision and mailboxes, and builds them on what
Blood is good at: ownership, effects and structured concurrency.

- **A message is never lost in silence.** If a mailbox is full or the actor is gone, the sender gets the message back.
- **Actors can own things.** A connection or an open file can be part of an actor or a message, and Blood's compiler refuses
  a program that forgets to release it.
- **No actor is left behind.** A system returns when its last actor has stopped, and children always stop before their parent.
- **Failures are typed.** One actor fails and the others go on.
- **The rules are checked by a machine.** Kvasir's protocols are explored completely with Blood's own
  [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify), before and after they are written.

This is what an actor will look like. The code around it may still change:

```rust
struct Account { balance: u64 }
enum Msg { Deposit(u64), Withdraw(u64) }
@derive(Copy, Show) struct Overdrawn { missing: u64 }

fn receive(mut a: Account, m: Msg) -> kvasir.actor.Next fails { Overdrawn } {
    match m {
        .Deposit(n) => a.balance += n
        .Withdraw(n) => {
            if n > a.balance { fail Overdrawn { missing: n - a.balance } }
            a.balance -= n
        }
    }
    .Continue
}
```

## The plan

| | What | State |
|---|---|---|
| **Són** | | |
| [`actor-core`](openspec/changes/actor-core/proposal.md) | Spawn, tell, mailboxes, life cycle | Proposed |
| `supervision` | Restart, escalation | Next |
| `ask-pattern` | Questions with a time limit | Planned |
| `testkit` | Deterministic tests for your actors | Planned |
| **Óðrerir** | Streams, persistence | Later |
| **Boðn** | Remoting, cluster, sharding | Later |

## How fast

<img src="docs/assets/bench.svg" alt="25 million messages per second with a local queue per worker, 1.4 million with one shared queue, 0.72 million with one task per actor. An idle actor takes 151 bytes, 742 in Pekko and 750 in Akka" width="760">

Measured on 4 virtual Xeon cores at 2.1 GHz with Blood 0.0.26 and Java 21. Throughput is 1,000 pairs of actors playing
ping-pong, for three ways to build Kvasir. Memory is for a million idle actors with 16 bytes of state each.

**What the chart leaves out.** The prototypes do not have mailbox limits or a hierarchy yet, so Kvasir will be slower than
this. After its first message an actor takes about 220 bytes, against 844 in Pekko. When a hundred actors flood a single one,
four cores are slower than one. [The design](openspec/changes/actor-core/design.md) has all of it.

## What it will not do

- **Survive a trap.** An index out of bounds or an overflow ends the whole process, not one actor. That is how Blood works.
- **Run Pekko or Akka programs.** Kvasir shares their ideas, not their API.

## The name

In Norse mythology Kvasir is made when two peoples at war, the Æsir and the Vanir, make peace. After his death his blood is
kept in three vessels, [Són, Boðn and Óðrerir](https://en.wikipedia.org/wiki/Kvasir). They give the three phases their names.

## Working on it

Every change starts as a plan, with [OpenSpec](https://github.com/Fission-AI/OpenSpec). You need Node.js 22.20 or newer:

```sh
npm install -g @fission-ai/openspec
openspec list                                   # the changes in progress
openspec show actor-core                        # one of them
openspec validate --all --strict
```

With a coding agent, start with `/openspec-explore` or `/openspec-propose`.
