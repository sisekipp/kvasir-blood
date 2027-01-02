<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg">
  <img src="docs/assets/banner-light.svg" alt="Kvasir. Actors for the Blood language. One blood, many vessels." width="860">
</picture>

[**Website**](https://sisekipp.github.io/kvasir-blood/) · [**Start here**](docs/guide/index.md) · [Actors](actor/README.md) · [Streams](stream/README.md) · [Persistence](persist/README.md) · [Views](persist/README.md#the-events-of-all-actors) · [Remoting](remote/README.md) · [Reliable delivery](delivery/README.md) · [Cluster](cluster/README.md) · [Insight](insight/README.md) · [Plan](#the-plan) · [Add it](#add-it) · [How fast](#how-fast) · [Design](openspec/changes/archive/2026-12-29-actor-core/design.md) · [Working on it](#working-on-it)

</div>

> [!WARNING]
> **This is a first version.** The core works and is tested thoroughly, but its API may still change, and Blood itself is early
> pre-alpha.

Kvasir is an actor toolkit for [Blood](https://github.com/anomalyco/blood). It takes the ideas of
[Apache Pekko](https://github.com/apache/pekko), such as typed actors, supervision and mailboxes, and builds them on what
Blood is good at: ownership, effects and structured concurrency.

<a href="docs/assets/kvasir.mp4"><img src="docs/assets/kvasir.webp" width="860" alt="The film: a face made of 25,000 actors falls apart into 25,000 batteries. A storm comes and they fill up, lines go down and the rest goes on, a region fails and starts again, and together the batteries are a power plant. Three programs share them: one is killed, and the others take over. Then the code of one battery. Two homes report at the same time and one is not counted, and with an actor nothing is lost. Kvasir plays the reports in every order, shows the way to the mistake, and proves the version without it. What was confirmed is still there after a crash. A full mailbox hands a message back, a question gets an answer or none in time, and a stream takes the pace of the slower one."></a>

<sub>[With sound](docs/assets/kvasir.mp4). The batteries are recorded from the website while the actors run, only the three programs are drawn. The rest of [the film](docs/film/main.blood) is written in Blood with [Bloodshot](https://github.com/anomalyco/bloodshot).</sub>

**[See it run in your browser](https://sisekipp.github.io/kvasir-blood/).** A power plant made of 25,000 batteries, 10,000 on a phone, and each one is
an actor: with its own memory and its own clock, and it talks to others only by message. Send a storm, let a region fail, or pull the plug.
[How the page works](site/README.md).

- **A message is never lost in silence.** If a mailbox is full or the actor is gone, the sender gets the message back.
- **A question always has an outcome.** An actor that asks another one is told exactly once: the answer, or that there was none in
  time.
- **Actors can own things.** A connection or an open file can be part of an actor or a message, and Blood's compiler refuses
  a program that forgets to release it.
- **No actor is left behind.** A system returns when its last actor has stopped, and children always stop before their parent.
- **Streams at the pace of the slower one.** Millions of elements go from actor to actor without filling a mailbox.
  [How](stream/README.md).
- **State that survives the end of the program.** An answer goes out when everything before it is safe on the disk. You choose where:
  files, SQLite, PostgreSQL or a store of your own. [How](persist/README.md).
- **Views over all actors.** What is the sum of all accounts? An actor adds up the events of all others, and counts each one exactly
  once, whatever crashes. In a cluster it follows the actors of all programs. [How](persist/README.md#the-events-of-all-actors).
- **Actors in several programs.** Tell, ask and watch an actor on another machine. If the connection breaks for a moment, nobody
  notices, and nothing arrives twice. If the other program is gone, everybody is told. [How](remote/README.md).
- **Messages that are kept until they are finished.** A shop and a bank that store what they have can both be killed at any moment, and
  every payment still counts exactly once. [How](delivery/README.md).
- **Several programs that work as one.** Send a message to account 4711, wherever it lives. If its program is killed, another one goes on
  with it, and two never store for the same account. The programs agree among themselves, without a server beside them. [How](cluster/README.md).
- **Topics.** An actor publishes a price, and everybody in all programs who has subscribed gets it, without knowing each other. A slow one holds
  up nobody. [How](cluster/README.md#topics).
- **Failures are typed, and you decide what follows.** Stop the actor, go on, or start it again at once or after a delay. Its
  address and its waiting messages stay.
- **Your actors can be checked in every order.** A test plays a small scene in all orders that are possible, and shows a
  shortest way to a mistake. [An example](actor/README.md#every-order).
- **The rules are checked by a machine.** Kvasir's protocols are explored completely with Blood's own
  [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify), before and after they are written.

An actor is a state, its messages and a function:

```rust
struct Account { balance: u64 }
enum Msg { Deposit(u64), Withdraw(u64), Close }
@derive(Copy, Eq, Show) struct Overdrawn { missing: u64 }

/// The application's message type, here with a single kind of actor.
impl kvasir.actor.Protocol<Msg> for Msg { fn wrap(move m: Self) -> Msg { m } }

fn receive(mut a: Account, m: Msg) -> kvasir.actor.Next fails { Overdrawn } {
    match m {
        .Deposit(n) => a.balance += n
        .Withdraw(n) => {
            if n > a.balance { fail Overdrawn { missing: n - a.balance } }
            a.balance -= n
        }
        .Close => { return .Stop }
    }
    .Continue
}
```

`run` starts it and returns when it has ended. New to actors? [Start here](docs/guide/index.md). [The guide](actor/README.md) has all the
details, and [`examples`](examples) has whole programs.

## Add it

You need Blood 0.0.28. In a new project:

```sh
blood pkg add github:sisekipp/kvasir-blood@v0.4.0 --path actor --name kvasir.actor --caps .Clock,.Scheduler
```

The other packages are added in the same way. Each guide says under "Add it" what its package needs:
[streams](stream/README.md#add-it), [persistence](persist/README.md#add-it), [remoting](remote/README.md#add-it),
[reliable delivery](delivery/README.md#add-it), [cluster](cluster/README.md#add-it) and, for your tests, [the testkit](actor/README.md#every-order).
What changes from version to version is in the [changelog](CHANGELOG.md).

To look around first, fetch this repository and start an example:

```sh
blood run kvasir.examples.account.main
```

## The plan

| | What | State |
|---|---|---|
| **Són** | | |
| [`actor-core`](openspec/changes/archive/2026-12-29-actor-core/proposal.md) | [Spawn, tell, mailboxes, life cycle](actor/README.md) | Works |
| [`supervision`](openspec/changes/archive/2026-12-29-supervision/proposal.md) | [Restart, delays](actor/README.md#supervision), [watching other actors](actor/README.md#watching) | Works |
| [`ask-pattern`](openspec/changes/archive/2026-12-29-ask-pattern/proposal.md) | [Questions with a time limit](actor/README.md#asking) | Works |
| [`testkit`](openspec/changes/archive/2026-12-29-testkit/proposal.md) | [Tests that run your actors by hand, or in every order](actor/README.md#testing) | Works |
| [`timers`](openspec/changes/archive/2026-12-29-timers/proposal.md) | [An actor can wake itself up](actor/README.md#timers), once or regularly | Works |
| **Óðrerir** | | |
| [`streams`](openspec/changes/archive/2026-12-30-streams/proposal.md) | [Many elements from actor to actor](stream/README.md), at the pace of the slower one | Works |
| [`persistence`](openspec/changes/archive/2026-12-30-persistence/proposal.md) | [State that survives the end of the program](persist/README.md), in files, SQLite, PostgreSQL or a store of your own | Works |
| [`projections`](openspec/changes/archive/2026-12-30-projections/proposal.md) | [Read the events of all actors in one order](persist/README.md#the-events-of-all-actors), and keep sums and lists of them | Works |
| **Boðn** | | |
| [`remoting`](openspec/changes/archive/2026-12-30-remoting/proposal.md) | [Tell, ask and watch actors in another program](remote/README.md) or on another machine | Works |
| [`reliable-delivery`](openspec/changes/archive/2026-12-30-reliable-delivery/proposal.md) | [Messages that are kept until they are processed or stored](delivery/README.md) | Works |
| [`cluster`](openspec/changes/archive/2026-12-31-cluster/proposal.md) | [Several machines share the actors](cluster/README.md), and take over for each other | Works |
| [`topics`](openspec/changes/archive/2027-01-02-topics/proposal.md) | [Publish and subscribe](cluster/README.md#topics) in the whole cluster | Works |
| **All three** | | |
| [`insight`](openspec/changes/archive/2027-01-01-insight/proposal.md) | [See full mailboxes, stuck actors and constant restarts](insight/README.md) while the program runs, also in Prometheus | Works |
| [`rolling-updates`](openspec/changes/archive/2027-01-01-rolling-updates/proposal.md) | [Replace the programs of a cluster one after the other](cluster/README.md#updating), with a way back | Works |
| [`safe-links-and-names`](openspec/changes/archive/2027-01-01-safe-links-and-names/proposal.md) | [Encryption between programs](remote/README.md#which-networks-are-safe-enough), names as addresses, and a cluster [in Kubernetes](docs/guide/running.md#with-kubernetes) | Works |

## How fast

<img src="docs/assets/bench.svg" alt="23 million messages per second with four workers, 12 million with two, 6 million with one. An idle actor takes 170 bytes, 742 in Pekko and 750 in Akka" width="760">

Measured on 4 virtual Xeon cores at 2.1 GHz with Blood 0.0.26 and Java 21, and the memory of Kvasir with 0.0.28. Throughput is 1,000 pairs of actors playing
ping-pong. Memory is for a million idle actors with 16 bytes of state each.

**What the chart leaves out.** After its first message an actor takes about 300 bytes, against 844 in Pekko. When a hundred
actors flood a single one, four workers are slower than one: 4.1 against 9 million messages per second. The same is true for
an actor that starts very many children.

**Questions.** One worker manages about 2 million questions with their answers per second, four workers about 7 million. Every
question has a time limit.

**Timers.** With one worker, 3.7 million messages per second can each set a timer again. About a million timers can ring per
second. More workers make that slower, not faster, because all deadlines share one lock: 0.5 million with four.

**Restarts.** One worker manages 2.7 million restarts per second. When 100,000 delays end at the same moment, all of these actors
are running again after about 0.2 seconds. Supervision costs nothing measurable as long as nobody fails.

**Streams.** About 130 million elements per second go through a chain of three actors with one worker, and 300 to 370
million through eight chains with four. A single chain that does almost nothing is slower with more workers. Shared among four consumers, work
of 1 µs for each element is done almost 4 times as fast.

**Persistence.** A thousand actors that each wait until their event is safe store 470,000 events per second in files, 170,000 in
PostgreSQL and 120,000 in SQLite. A recovery reads between one and four million events per second.
If a view follows all of them, storing is 5 to 15% slower. The view knows of an event a few microseconds after it is safe.
For three programs with one log and one view it is about 20% slower, and events of other programs take 0.05 seconds.

**Between two programs.** On one machine, two lanes carry 1.6 million messages per second, and four carry 2.2 million. With a
thousand questions at the same time, 0.5 million per second are answered. A single one takes 0.1 ms.

**Reliable delivery.** Its messages travel in parcels, so 6.6 million per second go from 16 senders through a link, and 11 million from one actor
to another one in the same program. If both sides store in files, a pair manages 150,000 per second, and a hundred pairs 400,000.

**Being watched.** A look at 2,000 busy actors takes 0.15 ms and one at a million 61 ms, by default every ten seconds. The actors do not get
measurably slower.

**In a cluster.** A message by name costs about three times as much as one with an address: 7.4 million per second in one program, and 2.3 to 3
million to another one, if many are on their way. Starting an actor with its first message takes 1.4 µs. If a program joins and takes half of 1,000 actors, no question waits
longer than 37 ms. After a crash it takes about 17 seconds until others go on, and you can choose that.

The designs of [the core](openspec/changes/archive/2026-12-29-actor-core/design.md), of
[supervision](openspec/changes/archive/2026-12-29-supervision/design.md#9-performance), of
[asking](openspec/changes/archive/2026-12-29-ask-pattern/design.md#9-performance), of
[timers](openspec/changes/archive/2026-12-29-timers/design.md#9-performance), of
[streams](openspec/changes/archive/2026-12-30-streams/design.md#10-performance), of
[persistence](openspec/changes/archive/2026-12-30-persistence/design.md#10-performance), of
[views](openspec/changes/archive/2026-12-30-projections/design.md#9-performance), of
[remoting](openspec/changes/archive/2026-12-30-remoting/design.md#13-what-came-out), of
[reliable delivery](openspec/changes/archive/2026-12-30-reliable-delivery/design.md#11-what-came-out), of the
[cluster](openspec/changes/archive/2026-12-31-cluster/design.md#13-what-came-out) and of
[watching a program](openspec/changes/archive/2027-01-01-insight/design.md#12-what-came-out) have all numbers. [`bench`](bench/main.blood),
[`persist_bench`](persist_bench/main.blood), [`remote_bench`](remote_bench/main.blood), [`delivery_bench`](delivery_bench/main.blood) and
[`cluster_bench`](cluster_bench/main.blood) are the programs.

## How it is tested

Blood's [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify) explores every reachable state of eighteen models,
up to 1,773,759 of them: the life cycle, the scheduler, watching, asking, timers, streams, the journal and its log, a session between two
programs, reliable delivery, and topics. It checks the code against the first one in 82,085 steps, and also against those of asking, timers,
streams, the journal, its log, the session, reliable delivery, moving in a cluster, and two programs with one store.
It also plays 53 small scenes with real actors in every order, to check the promises above.
Calls from several threads at once have to fit some order. Random trees of actors run on many seeds, on real threads and under
fuzzing. In the core this found four mistakes that ordinary tests had missed, and one more in asking. The testkit found one in
restarts, and three more came to light in streams. They are described in the designs.

The stores lose their power on a simulated disk thousands of times, at random operations, and programs with real files, SQLite and
PostgreSQL are killed in the middle of their work, again and again. Everything they had called safe was there afterwards, and
a view had counted each event once. PostgreSQL itself is stopped in the middle as well, while three programs store in it.

Two real programs send each other payments while one of them is killed or stopped, or the connection is cut. In more than a million
payments none arrived twice or out of order, and none was lost in silence.

Four programs of a cluster are killed, stopped, cut off from each other, replaced and deprived of their folders, while shops pay into accounts.
Every payment counted once, also in a view over all accounts, and nobody heard of one twice in a topic. In thousands of random courses, nobody ever voted twice, no actor lived twice, and nothing that was agreed on got lost.

With reliable delivery, shops and banks in two programs are killed hundreds of times, and both store. In the end, each bank has exactly what its
shop has paid.

## What it will not do

- **Survive a trap.** An index out of bounds or an overflow ends the whole process, not one actor. That is how Blood works.
- **Run Pekko or Akka programs.** Kvasir shares their ideas, not their API.

## The name

In Norse mythology Kvasir is made when two peoples at war, the Æsir and the Vanir, make peace. After his death his blood is
kept in three vessels, [Són, Boðn and Óðrerir](https://en.wikipedia.org/wiki/Kvasir). They give the three phases their names.

## Working on it

```sh
blood check && blood lint
checks/tests.py                                 # every test, in release mode or on Blood's VM
checks/kill.py                                  # programs that are killed while they store
checks/cut.py                                   # two programs whose connection breaks
checks/deliver.py                               # two programs that both store and are both killed
checks/town.py                                  # a cluster whose programs are killed, stopped and cut off
checks/roll.py                                  # the last release and this version in one cluster
checks/kube.py                                  # a cluster in a small real Kubernetes, which needs Docker
checks/run.sh                                   # programs that must not compile, or must end in a certain way
python3 checks/docs.py                          # the code in the documentation is the code of the examples
python3 checks/use.py                           # every package can be added to a new project, as the guides say
```

The tests of PostgreSQL need a server with an empty database. Without `KVASIR_POSTGRES=postgres://…` they are skipped, and the
result says so.

Every change starts as a plan, with [OpenSpec](https://github.com/Fission-AI/OpenSpec). You need Node.js 22.20 or newer:

```sh
npm install -g @fission-ai/openspec
openspec list                                   # the changes in progress
openspec show timers                            # one of them
openspec validate --all --strict
```

[GitHub runs all of this](.github/workflows/tests.yml) for each pull request, except the lints.

With a coding agent, start with `/openspec-explore` or `/openspec-propose`.

## License

Copyright 2026 The Kvasir Authors. [Apache License 2.0](LICENSE). Kvasir takes ideas from Pekko, but no code.

A program with `kvasir.cluster` also contains [Blood Pact](https://github.com/thevilledev/blood-pact), which has the same license and wants you to
pass on [its notice](cluster/README.md#licenses). The font in the film is JetBrains Mono, under the [SIL Open Font License](docs/film/jetbrains-mono-OFL.txt).
