# Design

## Context

See `proposal.md` for the motivation. What exists: [links](../../../remote/README.md) between two programs, [stored actors](../../../persist/README.md), and [reliable delivery](../../../delivery/README.md), which keeps a message until its receiver lives again. This change decides where an actor lives.

Checked against **Blood 0.0.26** on Linux x86-64, with a `verify` model of the protocol, a prototype for the way of a message, and measurements in PostgreSQL 16. The Blood documentation this relies on: [concurrency](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/concurrency.md), [effects](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/effects.md), [testing](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/testing.md) and [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify).

## The decisions that need a look

| | Recommended | Decision |
| --- | --- | --- |
| **Who decides who belongs to the cluster?** | A small table in PostgreSQL that all can reach, as in Orleans. Not the nodes among themselves, as in Pekko | [1](#1-a-board-instead-of-gossip) |
| **What prevents two copies of an account?** | The store itself. It refuses an owner that was replaced, whatever clocks say | [2](#2-the-store-refuses-the-old-owner) |
| **How long does it take until others take over?** | At most 15 seconds after a crash, unless chosen otherwise. At once if a program is ended in an orderly way | [3](#3-leases) |
| **What if the board is away?** | For 5 seconds at least nothing happens. After 10 everything stops, and comes back by itself | [3](#3-leases) |
| **What does a message cost?** | One more stop, about 0.2 µs. 8.8 instead of 16.5 million per second in one program | [4](#4-each-slot-has-one-actor-on-every-node) |
| **What is needed?** | A PostgreSQL for several machines. Nothing for a single one | [7](#7-packages-and-api) |

## Goals / Non-Goals

**Goals:**

- Nothing that was confirmed gets lost, and nothing is stored by two, without any assumption about clocks, networks or pauses.
- No node is special, so none has to be replaced before the work can go on.
- The code of an actor is the same with one node and with ten.
- Whoever has no cluster pays nothing.

**Non-Goals:**

- To go on without the board. Something has to decide, and two halves that both decide are the problem that this change shall solve.
- To hide that an actor can be far away. Questions have time limits, and messages can come back.

## Decisions

### 1. A board instead of gossip

There are three ways for programs to agree on who belongs together:

| | Needs | Trouble |
| --- | --- | --- |
| The nodes tell each other, as in **Pekko** | Nothing else | If the network falls apart, both halves think that the other one is dead. A [split brain resolver](https://pekko.apache.org/docs/pekko/1.1/split-brain-resolver.html) with five strategies has to decide who gives up, and each of them can be wrong or end the whole cluster |
| The nodes vote, with **Raft** or something like it | At least three nodes | A large protocol, and a disk for each node. With two nodes, none may fail |
| A **table** that all can reach, as in [Orleans](https://learn.microsoft.com/dotnet/orleans/implementation/cluster-management) | A database | Nothing changes while it is away |

**We take the table.** Actors that shall live on another machine after a failure need a store that both can reach anyway. So the third way asks for nothing new, and the hard question is answered by a database that has solved it already. A board has three functions, so another one, for example with etcd, is small:

```blood
pub shareable service Board {
    /// The page with its version, and what the clock of the board says.
    fn look() -> Sight fails { BoardError }
    /// Puts a new page there, if the version is still this one.
    fn change(from: u64, page: Page) -> bool fails { BoardError }
    /// Extends the lease of this run, unless it has ended. Answers the version, so that a change is noticed.
    fn renew(node: str, run: u64, lease: std.time.Duration) -> Option<u64> fails { BoardError }
}
```

- The **page** has the members and the slots, each with its owner, who shall get it next, and its term. Every change is made from the page that was read, and only one can win.
- Renewing touches only a line of its own, so it never gets in the way of others. It is one small update every 5 seconds for each node. PostgreSQL managed 15,800 per second here.
- Whoever changes the page tells the others over the links that there is something new. If that gets lost, they notice it with their next renewal.

*Different from Orleans:* there the nodes watch each other, and two have to suspect a third. Here only the lease counts. That is simpler, and nobody loses its membership because of a bad connection to somebody else. The price is that two members can be unable to reach each other for a long time. The application is told, and messages between them come back.

### 2. The store refuses the old owner

A lease alone is not enough. [A program can stand still between looking at the clock and writing](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html), and wake up when somebody else has taken over long ago. So each slot has a **term** that grows with each new owner, and the store knows the latest one:

1. The new owner **claims** the slot in the store, with its term. This waits for a write that is just being made, and refuses all later ones of older terms.
2. **Only then** does it read. So it sees everything that was ever confirmed, and nothing can follow behind its back.
3. Each batch of the journal says for which slots and terms it is. The store checks that in the same transaction. If one slot is lost, the journal tells its actors, and stores the others.

```blood
pub enum Change {
    Put { name: str, record: Record },
    Drop { name: str, first: u64, last: u64 },
    /// Everything in this batch holds only if this is still the latest term of the group.
    Under { group: str, term: u64 },
}
```

Claiming is a function of its own in `Store`. The files, SQLite and the memory get it as well, so that the same tests hold for all. They stay for one program at a time.

This protects what is stored even if the board is wrong, because the page was restored from an old copy, for example. Then the new terms are too small, the store refuses them, and the application hears of it.

*In the model:* a slot, two nodes that crash, freeze and lose the board, and a write that arrives late, even after the death of its sender. In all 129,833 states nothing confirmed is lost, no state follows an outdated one, and in the end somebody owns the slot. Without the check in the store, or if somebody reads before claiming, the model finds the course that destroys the data.

### 3. Leases

| | | Unless chosen otherwise |
| --- | --- | --- |
| A node renews its lease | A third of the lease | Every 5 s |
| It stops its actors, if it could not renew the lease | After two thirds, by its own watch | 10 s |
| The board gives its slots away | At the end, by the clock of the board | 15 s |

- The node measures from **before** it has asked for the renewal, so its own end always comes first. The times of day on the machines do not matter. Only how fast their clocks run does, and nobody is wrong there by a third.
- After a crash, somebody else owns the slots after 10 to 15 seconds, and works after 17 at the latest. The defaults of Pekko add up to [about 45 seconds](https://pekko.apache.org/docs/pekko/1.1/split-brain-resolver.html).
- **If the board is away for everybody**, all stop 10 seconds after their last renewal, so an outage of up to 5 seconds is never noticed. That sounds harsh. But nobody can know whether it is only away for itself, and actors that store in the same database could not work either. Whoever has to survive longer outages chooses a longer lease, and waits longer after a crash.
- A node that has lost its lease joins again as a new run, without a restart of the program.

**What remains:** a program that stands still for longer than its lease, for example a virtual machine that is being moved, does not know that when it wakes up. Until its watch rings, its actors can still answer from memory, and one that does not store lives twice for this moment. It cannot store anything. The model shows both. So an answer that has to be right has to wait for the store, as the [guide of persistence](../../../persist/README.md) already says.

*Found by the model:* a program that crashes and starts again at once was taken for the owner of its old slots, because the name was the same. Nobody would ever have opened them. So an owner is a name with the mark of its start, and joining gives the old slots back.

### 4. Each slot has one actor on every node

A **slot** is a part of all names. There are 256 unless chosen otherwise, and the name of an actor decides on its slot. Slots move, and not single actors.

Every node has one actor for each slot, all the time. What it does depends on who owns the slot:

| The slot belongs to | Its actor here is | What it does with a message |
| --- | --- | --- |
| This node | A **house** | Gives it to the actor with this name, and starts that one if necessary |
| Another node | A **door** | Sends it there, over the link |
| Nobody yet | A **waiting room** | Keeps it until there is an owner, up to a limit |

- The sender always tells the same local actor. It does not have to know anything, and no address has to be replaced when something moves.
- All messages of one node to one slot take the same way, so they stay in order.
- A house that gives up its slot becomes a door, and sends on whatever still arrives.
- A message says which term its sender knows. If the receiver knows only an older one, it waits for the board. So two doors cannot send a message to and fro.
- Houses are offered on the links under the number of their slot. So the lanes share the work, and there is no single actor through which everything passes.

*Measured* with a prototype, 16 senders, 1,000 receivers and 256 houses, median of three:

| Million messages per second | 1 worker | 2 | 4 |
| --- | --- | --- | --- |
| Direct, with a `Ref` | 5.9 | 10.5 | 16.5 |
| By name, through a house | 2.8 | 5.1 | 8.8 |

That is 0.18 µs more for each message, for finding the name and for one more mailbox. *Alternative:* the sender remembers the `Ref` of the actor. That is as fast as direct, but then a message can arrive while the actor is going to rest, and get lost without a word. Whoever needs the speed can exchange addresses in one program, as before.

*Different from Pekko:* there one `ShardRegion` for each kind stands in front of all shards of a node, and [asks a coordinator](https://pekko.apache.org/docs/pekko/1.0/typed/cluster-sharding-concepts.html) where they are. The coordinator is a single actor in the cluster, and while it moves, unknown shards have to wait. Here the board has this knowledge, and there is no coordinator.

### 5. Who gets which slot

Every node can make the plan, and whoever is first writes it on the board:

- Each owner keeps what it has, up to its share. The rest goes to those that have least.
- The page says for each slot who has it, and who gets it next. The owner gives it up when its actors have ended. The next one takes it. If an owner has lost its lease, its slots are free at once.

Tried with 1 to 10 nodes and 256 slots: the numbers never differ by more than one, and only as many slots move as the new node gets, for example 64 for the fourth. Hashing of node and slot, which needs no plan at all, gave between 15 and 34 slots to ten nodes.

The number of slots can only be changed when the whole cluster is off. The board remembers it, and refuses a node with another one.

### 6. Moving, resting and waking

An actor of the cluster gets one more kind of message, `Rest`. It comes from its house, and **nothing follows behind it**, because every message goes through the house:

1. The house sends `Rest`, and from then on keeps what arrives for this name.
2. The actor finishes, waits until everything is stored, and ends.
3. If something has arrived meanwhile, the house starts the actor again. When the slot is moving, the messages follow it to the new place instead.

- Resting for lack of messages, moving and leaving are the same thing for the actor. So there is only one end to get right.
- An actor that has not ended after 30 seconds is ended.
- A question that waits in a house when the slot moves was certainly not processed. The asker learns `Moved` at once and can ask again without a risk. Messages that were just told are sent on once.
- After a crash there is nobody to ask. What lay in the mailboxes is gone, as always. For what must not get lost there is `kvasir.delivery`, and its outbox finds the new place by itself.

Actors that are **always there** are started by the house when it opens, and never put to rest because of silence. One of them with a fixed name is what Pekko calls a [singleton](https://pekko.apache.org/docs/pekko/1.0/typed/cluster-singleton.html).

*Not taken over:* remembering all actors that were running, as Pekko does on request. After a crash that starts all of them at once, whether somebody needs them or not. An actor that has to wake up at a certain time belongs to one that is always there and keeps the list.

### 7. Packages and API

| Package | What | Needs |
| --- | --- | --- |
| `kvasir.cluster` | Membership, plan, slots, `Board` and a board in memory | `kvasir.actor`, `kvasir.remote`, `kvasir.persist` |
| `kvasir.cluster.postgres` | The board in PostgreSQL | `pg` |
| `kvasir.persist.postgres` | In addition `Shared(url)`, for several programs | |

As with links, the application has one variant for the parts of the cluster in its type for actors, and one in its messages. Everything is a child of the actor that joins, so its supervision is the ordinary one. A sketch, whose details can still change:

```blood
let town = kvasir.cluster.join(c, .{ node: "a", at, key }, { kind, name, title => if kind == "account" { .Some(Actor.Account(Account.new(name, title, journal))) } else { .None } }, ...)

let anna: kvasir.cluster.Someone<Deal, Sum, Msg> = town.find("account", "4711")
let _ = anna.tell(c, payment)
let _ = anna.ask(c, std.time.seconds(5), question)
```

- `Someone` can be copied and has `tell` and `ask`, like `Ref` and `Far`. `Post.flow` takes it without a change, because it only wants a function that asks.
- The **title** names slot and term. `Saved` gets it, and the journal does the rest. Without it, `Saved` works as before, for one program.
- What is sent needs `Wire`, also to an actor on the same node, because it can live elsewhere tomorrow. It is only written down if it has to travel.
- With a board in memory, a single node needs neither a network nor a database, and can store in files.

`Shared` and `Postgres` exclude each other: the first one takes the same lock, but shares it with others of its kind. In a shared store, `Journal.logged` is refused, because its numbers assume a single writer.

### 8. Performance

Batches per second in PostgreSQL 16 on this machine, with and without the check of 64 slots in the same transaction. The better of two runs, which differed by up to 40 %:

| Events in a batch | One node | With the check | Four nodes | With the check |
| --- | --- | --- | --- | --- |
| 1 | 5,200 | 2,500 | 14,800 | 7,400 |
| 100 | 1,570 | 1,150 | 4,550 | 3,410 |
| 1,000 | 266 | 227 | 563 | 574 |

So a single event waits 0.2 ms longer, and with large batches it hardly matters. These were plain SQL statements and not yet the journal, which uses `COPY`. Four nodes store more than twice as much as one, until the database is the limit.

| Target for the finished package, on the same machine | |
| --- | --- |
| By name in one program, 4 workers | At least 8 million messages per second |
| By name to another node, two nodes with 2 workers each | At least 1.3 million per second, 80 % of a link |
| A question to another node | At most 0.25 ms |
| Starting an actor without a store, with the first message | At most 3 µs |
| A slot with 100 stored actors moves | Within 0.5 s. Nothing gets lost |
| A node is killed | Everything works again after the lease and 2 s |
| Storing with `Shared`, compared with `Postgres` | At least 70 % with 100 actors that store at the same time |
| A cluster without work | At most one small order to the board and the signs of life of the links, per node in 5 s |
| Memory | At most 200 bytes for each running actor in addition, and 100 KB for each node |
| Programs without a cluster | No difference |

### 9. Failures and supervision

- **An actor of the application fails:** the application decides, as always. If it ends, the house starts it again with the next message.
- **A house fails:** it is started again with its state. Its actors are its children. They end, and start again when somebody needs them, so what was in their mailboxes is lost, but nothing that is stored. A house has no code of the application, so this should not happen.
- **The actor that talks to the board fails:** it is started again and renews the lease. Nothing else changes, as long as that takes less than two thirds of the lease.
- **The journal fails:** as in one program. It claims its slots again under the same terms.
- **The store refuses a term:** this node has lost the slot. The house closes it at once and looks at the board.

A call to the board takes no longer than a second of waiting on one worker, and has a time limit. The journal does the same already.

### 10. Verification and Blood features

| Feature | Use |
| --- | --- |
| `verify`: `explore`, `liveness` | One slot and two nodes, as tried above, with moving, waiting messages and resting in addition. Nothing confirmed is lost, never two that store, never two that work unless a program was frozen, and in the end somebody owns the slot |
| `breaks` | Planted mistakes. Eight are found already: the store ignores the term, reading before claiming, a term that stays the same, a board that is quicker than the node, going on without a lease, a frozen program without a store, a new start that is taken for the old one, and nobody who ends a lease |
| `conform` | The code of membership and slots against the model |
| `verify.property` | The plan: even, stable, and never more moves than necessary |
| `verify.linearizable` | The boards, with several who change the page at the same time |
| `kvasir.testkit` | Two nodes with a message, a move and a crash in every order |
| `std.sim`, seed sweeps, `--fuzz` | Random courses with three nodes that are killed, frozen and cut off, and arbitrary bytes instead of a page |
| Real programs | `checks/town.py`: three nodes and a PostgreSQL. They are killed, stopped with a signal, cut off from it and replaced, while shops pay into accounts |
| `Board` as a service with an effect | The board can be chosen and replaced. A program without a cluster cannot reach one |
| Refinement types | The number of slots and the length of the lease |
| `--tsan`, `--asan`, `--release`, `@budget` | Real threads, and memory for each actor |

Left out: `linear` for the ownership of a slot. It would fit, because ownership must not be copied or forgotten. But a rehearsal copies the states of all actors. `grpc` for the board, because `pg` is there already.

### 11. What this means for restarts

A restart by supervision does not touch the membership. What a node owns lies in the state of the cluster's actors, which is passed on. Only the end of the program or of the lease takes it away. An actor that is started on another node recovers like one that was started again on the same one: from the store.

## Risks / Trade-offs

- [The database is needed for everything] → It is needed for stored actors anyway. PostgreSQL can be run with a [standby](https://www.postgresql.org/docs/16/high-availability.html). It has to replicate synchronously, because a standby that has missed the last term would let an old owner in again. The guide says so.
- [The board is restored from an old copy] → Terms would be too small. The store refuses them, and the application is told. The guide says how to set them right.
- [One slot has a very busy actor] → A house does little for each message, and the lanes share the slots. One actor is always the limit for itself.
- [Two members cannot reach each other for a long time] → Both work, and messages between them come back. The application is told which connection is missing. Removing one of them would be a guess.
- [A page with 256 slots is written as a whole] → It has a few kilobytes, and only changes when somebody joins, leaves or moves slots. A node moves many slots in one step.
- [With 30 nodes there are 435 links] → Each node has 29, and an idle one uses no measurable time. The limit is in the guide.
- [A cluster is large for one change] → The tasks are ordered so that each group works by itself: first the store, then the board, then the slots on one node, then several.

## Open Questions

None that hold up the start. The length of the lease and the number of slots can be changed after the first measurements.
