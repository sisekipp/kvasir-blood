# Design

## Context

See `proposal.md` for the motivation. What exists: [links](../../../remote/README.md) between two programs, [stored actors](../../../persist/README.md), and [reliable delivery](../../../delivery/README.md), which keeps a message until its receiver lives again. This change decides where an actor lives.

Checked against **Blood 0.0.26** on Linux x86-64, with two `verify` models, a prototype for the way of a message, and measurements in PostgreSQL 16. It will be built with **0.0.28**, because the library for Raft needs that. The Blood documentation this relies on: [concurrency](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/concurrency.md), [effects](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/effects.md), [packages](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/packages.md), [testing](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/testing.md) and [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify).

## The decisions that need a look

| | Recommended | Decision |
| --- | --- | --- |
| **Who decides who belongs to the cluster?** | The nodes themselves, with Raft. Three or five of them vote | [1](#1-the-nodes-agree-with-raft) |
| **Do we write Raft ourselves?** | No. We take the core of Blood Pact, a port of the Raft of etcd, after a trial | [2](#2-the-library) |
| **What prevents two copies of an account?** | The store itself. It refuses an owner that was replaced, whatever clocks say | [3](#3-the-store-refuses-the-old-owner) |
| **How long does it take until others take over?** | About 17 seconds after a crash, 20 if it was the leader. At once if a program is ended in an orderly way | [4](#4-leases) |
| **What if there is no majority?** | For 5 seconds at least nothing happens. After 10 the actors stop, and come back by themselves with the majority | [4](#4-leases) |
| **What does a message cost?** | One more stop, about 0.2 µs. 8.8 instead of 16.5 million per second in one program | [5](#5-each-slot-has-one-actor-on-every-node) |
| **What is needed?** | Three programs, two of which have to run, and a small folder for each. A common database only for actors that are stored | [8](#8-packages-and-api) |

## Goals / Non-Goals

**Goals:**

- Nothing that was confirmed gets lost, and nothing is stored by two, without any assumption about clocks, networks or pauses.
- No node is needed for good. As long as more than half of the voters run, the work goes on.
- The code of an actor is the same with one node and with ten.
- Whoever has no cluster pays nothing.

**Non-Goals:**

- To go on without a majority. Two halves that both decide are the problem that this change shall solve.
- To hide that an actor can be far away. Questions have time limits, and messages can come back.

## Decisions

### 1. The nodes agree with Raft

Some nodes are **voters**. They elect a leader among themselves, and the leader proposes each change. It holds as soon as more than half of the voters have it on their disks. So two halves can never decide differently, and nothing outside of the cluster is needed.

| Voters | May fail | |
| --- | --- | --- |
| 1 | 0 | For one's own machine. Others can join, but they depend on this one |
| 2 | 0 | Not offered, because it is worse than one |
| **3** | 1 | The recommendation |
| 5 | 2 | If one may fail while another one is being replaced |

What they agree on is one small **page**: the members, the voters, and the slots, each with its owner, who shall get it next, and its term. It has a few kilobytes. Nothing else goes through Raft, so its speed does not limit the messages of the actors.

- **Only the voters take part in Raft.** Every other node gets the page over its link, whenever it changes and with each renewal of its lease. It never takes an older one than it has. So thirty nodes cost no more votes than three.
- **Two machines:** a third program somewhere that votes and owns nothing is enough. It only needs a link and a folder.
- **Founding.** The first voters, the founders, are named in the settings, the same on each. A cluster is founded once, when **all** founders are there and none has ever heard of one. After that a majority is enough. If two were enough for founding, two that have lost their disks could found a second cluster while the third one is cut off.
- **A voter that has lost its disk** has forgotten what it has promised, so it must not vote under its old number. It asks the others, gets a new number, receives the page, and replaces its old self. Only a majority can decide that.
- **A voter that stays away** is replaced by another member that has a folder, if there is one. Otherwise its place stays free for its return.

*Different from Pekko:* there the nodes tell each other whom they can see, and if the network falls apart, a [split brain resolver](https://pekko.apache.org/docs/pekko/1.1/split-brain-resolver.html) with five strategies decides who gives up. With Raft there is only one answer: whoever has the majority goes on. *Alternative:* a table in a database, as in [Orleans](https://learn.microsoft.com/dotnet/orleans/implementation/cluster-management). That is less work, and two nodes are enough. But then every cluster needs a database, and stands still when that is away. That was the first draft of this design, and it was turned down.

### 2. The library

Blood itself has no Raft. Six libraries were found. Four of them can be considered:

| | [Blood Pact](https://github.com/thevilledev/blood-pact) | [AnonJon/blood-raft](https://github.com/AnonJon/blood-raft) | [Blood-Libs/raft](https://github.com/Blood-Libs/raft) | [mr-karan/blood-raft](https://github.com/mr-karan/blood-raft) |
| --- | --- | --- | --- | --- |
| What it is | A port of [etcd's Raft](https://github.com/etcd-io/raft) 3.7.0 | Written for Blood | Modelled on [raft-rs](https://github.com/tikv/raft-rs) | Speaks the protocol of [hashicorp/raft](https://github.com/hashicorp/raft) |
| License | Apache 2.0 | MIT | Apache 2.0 | MIT |
| Blood | 0.0.28 | 0.0.19 to 0.0.24 | 0.0.26 | 0.0.26 |
| Changes so far | 115 | 11 | 1 | 1 |
| Core without network, disk and clock | Yes | Yes | Yes | The function is, but the package wants all of them |
| Asks the majority whether it still leads | Yes | No, has to be added | Yes | |
| Tests, as its authors say | Those of etcd, comparison with the Go code, clusters of both, a model of changing voters, power cuts | Every order of events on the real code, 330 planted mistakes, power cuts | Random courses | |

[logres-io/blood-raft](https://github.com/logres-io/blood-raft) cannot change its voters. [toovinod/clot](https://github.com/toovinod/clot) and [zaneenders/blood-raft](https://github.com/zaneenders/blood-raft) have no license.

**We take the core of Blood Pact**, the packages `pact` and `pact.pb`, pinned to version 0.2.0. It follows the Raft of etcd, on which every [Kubernetes](https://kubernetes.io/docs/concepts/overview/components/) relies, and it has by far the most tests. It gets no access to anything: `caps: []`, which the compiler enforces. What it brings beyond that, we do not use:

| Its own part | Instead | Why |
| --- | --- | --- |
| Transport over gRPC | Our links | They exist, with keys and signs of life. Its transport has neither encryption nor a check of who is calling |
| Store on `kv` | A small notebook, see below | It cannot be copied, so a rehearsal could not try every order. And the page is tiny |
| Loop with its own threads | One of our actors | Supervision, and the same code in a rehearsal |

The notebook is a service with two functions, `read` and `write`. Everything that a voter must not forget is a few kilobytes: its number, its vote, the page, and the changes after it. It is written as a whole to a new file, brought to the disk, and put in the place of the old one, before the voter sends anything. Tried here with 4 KB: 0.4 ms as the median, 1.5 ms at worst in 99 of 100 cases. A check sum notices damage, and then the voter does not start.

**The trial.** All of these libraries are a few days old, and Blood Pact calls itself experimental. So it was tried before anything was built on it:

| Question | Result |
| --- | --- |
| Its own tests | All 575 pass with Blood 0.0.28 |
| Does it get access to anything? | No. `pact` and `pact.pb` are pinned to `v0.2.0` with their commit and the hash of their contents in `package.lock`, and have `caps: []` |
| Do two ever decide differently? | No. 3,000 random courses with one, three and five voters that are killed, cut off, and lose their disks, with power cuts before and after writing, and with letters that get lost, come twice, or in any order. More than 7,000 elections and 400 replaced voters. In every one, all voters had the same page at the same place, no election had two leaders, and in the end all agreed on something new |
| Does a leader notice that it was replaced? | Yes. Whenever a majority confirmed a leader, it knew everything that anybody had known when it asked |
| Can its state be copied and compared? | Yes, with functions of our own. Only its next random number cannot be seen, so two equal voters can differ in when they want to lead for the next time |
| Arbitrary bytes | It stops the whole program when something contradicts itself. So letters are checked before it sees them |

Two things came up. A page that got lost on its way made the leader wait forever, so our wrapper tells the library that it has arrived, and the next sign of life shows whether that is true. And a voter that has forgotten something would have ended its program. Now it notices that, falls silent, and says so.

It is used in one file, `cluster/ballot.blood`. If it has to go one day, AnonJon's core could take its place.

### 3. The store refuses the old owner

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

If a term is too small, the store says which one it knows. Then the owner has the cluster raise the term, and claims again. This happens if all voters have lost their folders and the cluster was founded anew. So nothing irreplaceable lies in these folders. The application is told, because the other possible reason is a second cluster that uses the same store by mistake. Even then nothing that is stored gets forked.

*In the model:* a slot, two nodes that crash, freeze and lose their connection, and a write that arrives late, even after the death of its sender. In all 129,833 states nothing confirmed is lost, no state follows an outdated one, and in the end somebody owns the slot. Without the check in the store, or if somebody reads before claiming, the model finds the course that destroys the data. What the majority has decided is one step in this model. That Raft does this right is not proved here, but is the business of the library and of the trial.

### 4. Leases

Raft says who owns a slot. But a node that is cut off does not hear it. So each node, voters as well, needs a lease from the leader:

| | | Unless chosen otherwise |
| --- | --- | --- |
| A node renews its lease | A third of the lease | Every 5 s |
| It stops its actors, if it could not renew the lease | After two thirds, by its own watch | 10 s |
| The leader gives its slots away, if it has not heard of it | At the end, by the watch of the leader | 15 s |
| Signs of life among the voters | | 0.25 s |
| They elect a new leader, if they do not hear of the old one | | 1.5 to 3 s |

- **The leader only extends a lease after a majority has told it that it is still the leader**, and that after the question has arrived. Otherwise one that was replaced without knowing it could go on extending leases. One round of signs of life is enough for all questions that wait.
- **The node measures from before it has asked.** So its own end always comes first. The times of day on the machines do not matter. Only how fast their clocks run does, and nobody is wrong there by a third.
- **A new leader waits for one whole lease** before it takes away anything, because it does not know what the old one has promised.
- Leases are not written down, so they cost no disk. A cluster in which nobody joins, leaves or moves does not write at all.
- A node that does not reach the leader asks another voter, which passes the question on.

*In the second model:* one node, a leader that changes twice, answers that arrive late or never, and a clock that is slower. In all 5,802 states nobody else gets the slot while the actors of the node still work. It finds the mistake if the leader does not ask the majority, if a new one does not wait, if the lease counts from the answer, and if the node goes on without a lease.

After a crash, others work after about 17 seconds, and after 20 if it was the leader. The defaults of Pekko add up to [about 45 seconds](https://pekko.apache.org/docs/pekko/1.1/split-brain-resolver.html). If the leader fails, nobody else stops, because an election usually takes less than the 5 seconds that everybody has left at least.

**Without a majority** all actors of the cluster stop 10 seconds after the last renewal. In a network that has fallen apart, only the smaller part stops. Whoever has to survive longer outages chooses a longer lease, and waits longer after a crash. A node that has lost its lease joins again as a new run, without a restart of the program. **If PostgreSQL is away**, the cluster stays as it is. Only actors that store have to wait.

**What remains:** a program that stands still for longer than its lease, for example a virtual machine that is being moved, does not know that when it wakes up. Until its watch rings, its actors can still answer from memory, and one that does not store lives twice for this moment. It cannot store anything. The model shows both. So an answer that has to be right has to wait for the store, as the [guide of persistence](../../../persist/README.md) already says.

*Found by the model:* a program that crashes and starts again at once was taken for the owner of its old slots, because the name was the same. Nobody would ever have opened them. So an owner is a name with the mark of its start, and joining gives the old slots back.

### 5. Each slot has one actor on every node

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
- A message says which term its sender knows. If the receiver knows only an older one, it waits for the newer page. So two doors cannot send a message to and fro.
- Houses are offered on the links under the number of their slot. So the lanes share the work, and there is no single actor through which everything passes.

*Measured* with a prototype, 16 senders, 1,000 receivers and 256 houses, median of three:

| Million messages per second | 1 worker | 2 | 4 |
| --- | --- | --- | --- |
| Direct, with a `Ref` | 5.9 | 10.5 | 16.5 |
| By name, through a house | 2.8 | 5.1 | 8.8 |

That is 0.18 µs more for each message, for finding the name and for one more mailbox. *Alternative:* the sender remembers the `Ref` of the actor. That is as fast as direct, but then a message can arrive while the actor is going to rest, and get lost without a word. Whoever needs the speed can exchange addresses in one program, as before.

*Different from Pekko:* there one `ShardRegion` for each kind stands in front of all shards of a node, and [asks a coordinator](https://pekko.apache.org/docs/pekko/1.0/typed/cluster-sharding-concepts.html) where they are. The coordinator is a single actor in the cluster, and while it moves, unknown shards have to wait. Here every node has the page, so it does not have to ask. If the leader fails, the messages go on, and only changes have to wait.

### 6. Who gets which slot

The leader makes the plan and proposes it:

- Each owner keeps what it has, up to its share. The rest goes to those that have least.
- The page says for each slot who has it, and who gets it next. The owner gives it up when its actors have ended. The next one takes it. If an owner has lost its lease, its slots are free at once.

Tried with 1 to 10 nodes and 256 slots: the numbers never differ by more than one, and only as many slots move as the new node gets, for example 64 for the fourth. Hashing of node and slot, which needs no plan at all, gave between 15 and 34 slots to ten nodes.

The number of slots can only be changed when the whole cluster is off. The page remembers it, and a node with another one is refused.

### 7. Moving, resting and waking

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

### 8. Packages and API

| Package | What | Needs |
| --- | --- | --- |
| `kvasir.cluster` | Voting, membership, plan, slots, and a notebook in memory | `kvasir.actor`, `kvasir.remote`, `kvasir.persist`, `pact` |
| `kvasir.cluster.files` | The notebook in a folder | Files |
| `kvasir.persist.postgres` | In addition `Shared(url)`, for several programs | |

As with links, the application has one variant for the parts of the cluster in its type for actors, and one in its messages. Everything is a child of the actor that joins, so its supervision is the ordinary one. A sketch, whose details can still change:

```blood
let town = kvasir.cluster.join(c, .{ node: "a", at, key, founders: [("a", at_a), ("b", at_b), ("c", at_c)] }, { kind, name, title => if kind == "account" { .Some(Actor.Account(Account.new(name, title, journal))) } else { .None } }, ...)

let anna: kvasir.cluster.Someone<Deal, Sum, Msg> = town.find("account", "4711")
let _ = anna.tell(c, payment)
let _ = anna.ask(c, std.time.seconds(5), question)
```

- `Someone` can be copied and has `tell` and `ask`, like `Ref` and `Far`. `Post.flow` takes it without a change, because it only wants a function that asks.
- The **title** names slot and term. `Saved` gets it, and the journal does the rest. Without it, `Saved` works as before, for one program.
- What is sent needs `Wire`, also to an actor on the same node, because it can live elsewhere tomorrow. It is only written down if it has to travel.
- A node that is not a founder names the founders as well, and asks them to let it in.
- A single node is its own founder. With a notebook in memory it needs no network, no folder and no database, and can store in files.
- Three machines with actors that are not stored need no database at all.

`Shared` and `Postgres` exclude each other: the first one takes the same lock, but shares it with others of its kind. In a shared store, `Journal.logged` is refused, because its numbers assume a single writer.

### 9. Performance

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
| A node is killed | Everything works again after the lease and 2 s, or 5 s if it was the leader |
| Three voters agree on a change, on one machine | At most 10 ms |
| Storing with `Shared`, compared with `Postgres` | At least 70 % with 100 actors that store at the same time |
| A cluster without work | Nothing is written to a disk. Below 1 % of a core for each node |
| Memory | At most 200 bytes for each running actor in addition, and 100 KB for each node |
| Programs without a cluster | No difference |

### 10. Failures and supervision

- **An actor of the application fails:** the application decides, as always. If it ends, the house starts it again with the next message.
- **A house fails:** it is started again with its state. Its actors are its children. They end, and start again when somebody needs them, so what was in their mailboxes is lost, but nothing that is stored. A house has no code of the application, so this should not happen.
- **The actor that votes fails:** it is started again and reads its notebook, like after a restart of the program. The lease goes on, so nobody notices it, as long as this takes less than two thirds of the lease.
- **The notebook cannot be written:** the voter falls silent and tells the application, because it must not promise what it could forget. The others go on.
- **The library runs into a contradiction**, for example because a voter has forgotten something: it traps, as the original panics, and a trap ends the whole program. That is better than a wrong decision, and the others take over. Messages are checked before they reach it, so that nobody can cause this from outside.
- **The journal fails:** as in one program. It claims its slots again under the same terms.
- **The store refuses a term:** this node has lost the slot. The house closes it at once, and the node asks for the newest page.

Writing the notebook keeps one worker busy for less than a millisecond on a good disk, and only if something changes. The journal does the same already.

### 11. Verification and Blood features

| Feature | Use |
| --- | --- |
| `verify`: `explore`, `liveness` | The two models above. The first one gets moving, waiting messages and resting in addition, the second one founding, and voters that lose their disks. Nothing confirmed is lost, never two that store, never two that work unless a program was frozen, and in the end somebody owns the slot |
| `breaks` | Planted mistakes. Twelve are found already. Eight in the first model: the store ignores the term, reading before claiming, a term that stays the same, a lease that ends too early, going on without a lease, a frozen program without a store, a new start that is taken for the old one, and nobody who ends a lease. Four more in the second one, see decision 4 |
| `conform` | The code of membership and slots against the model |
| `verify.property` | The plan: even, stable, and never more moves than necessary |
| `verify.linearizable` | The page, with several nodes that change and read it while leaders come and go |
| `kvasir.testkit` | Two nodes with a message, a move and a crash in every order, one of which votes. Three voters have too many orders, so they get random courses |
| `std.sim`, seed sweeps, `--fuzz` | Random courses with three and five voters that are killed, frozen, cut off in one or both directions, and lose their disks. A power cut at each step of writing the notebook. Arbitrary bytes instead of a page or a message |
| Real programs | `checks/town.py`: three nodes and a PostgreSQL. They are killed, stopped with a signal, cut off from each other and replaced, while shops pay into accounts |
| The notebook as a service with an effect | A folder, the memory, or a simulated disk. A program without a cluster needs none |
| `caps: []` for a dependency | The compiler makes sure that the library reaches neither files nor network |
| Refinement types | One, three or five founders, the number of slots and the length of the lease |
| `--tsan`, `--asan`, `--release`, `@budget` | Real threads, and memory for each actor |

Left out: `linear` for the ownership of a slot. It would fit, because ownership must not be copied or forgotten. But a rehearsal copies the states of all actors. `grpc` and `kv`, which the library uses in its other parts, see decision 2.

### 12. What this means for restarts

A restart by supervision does not touch the membership. What a node owns lies in the state of the cluster's actors, which is passed on. Only the end of the program or of the lease takes it away. A voter goes on from its notebook, also after a new start of the program, and does not vote twice in the same election. An actor that is started on another node recovers like one that was started again on the same one: from the store.

### 13. What came out

Everything is built as planned, apart from what stands here. The [guide](../../../cluster/README.md) describes how it is used.

**What came to light while it was built:**

- **14,000 random courses found two mistakes.** A question that had been under way for long could push out the later start of the same node. And a node that had just died could get the place of a voter. Now questions of an earlier start are ignored, and only somebody who was heard of lately can vote or lead.
- **Founding needs two agreements.** It is not enough that a founder sees all others. Each one says whom it sees, and it only begins when all have seen all. Without that, the model finds two clusters.
- **An ended lease stays ended.** Otherwise a leader extends one that is already over for the node itself. Now the node joins as a new one, with another mark and new terms.
- **A leader answers only when it knows the latest page.** One that has just been elected can lack a change of its predecessor.
- **Two programs that opened a new store at the same moment** disturbed each other, and one of them failed. Now it tries again.
- **An actor could be put to rest while it was needed**, because messages of its own node now take a shorter way, and did not count there. A test looks for that.

**Different from the plan:**

| | Planned | Built |
| --- | --- | --- |
| Leaving | A shutdown of the program does it | The application calls `Town.leave`, for example after a signal. A signal has to be opened before the first thread, so only `main` can do that |
| A question that waits when a slot moves | The asker learns `Moved` at once | The question goes on to the new owner. `Moved` comes only if nobody has taken it in time |
| Waiting messages | | They wait up to 60 seconds, so that a move with a slow actor does not lose any |
| `Someone` | What is sent is written down if it has to travel | The application says how, with one line for each kind. In one program its own message is moved, and nothing is written |
| Who takes the place of a voter or leads next | Any member | Only a node that was heard of lately |
| Every order, with two nodes and a store | One exploration of the real code | Models, and the real code has to follow them step by step. A rehearsal can be copied, but a store outside of its actors cannot |
| What a node takes | A budget | Measured. A budget of Blood counts allocations and not bytes |

- **Leaving takes at least half a second**, because the others have to see it on the page before it is taken off. Usually it takes one or two. The last node has nobody to hand over to, and gives up after 10 seconds.
- **A message can still come back as `Unknown`**, if it was on its way to a node that has just failed. Whatever must not get lost needs `kvasir.delivery`.
- **Order holds as long as the receiver does not move.** During a move, messages from two nodes, or one that is sent twice, can take different ways.
- **`Eq` and `Hash` cannot be derived** for a type of the application that contains a `Part`, because the compiler gives up. `Show` works, and no more is needed.
- A single founder without a folder founds a new cluster with each start. That is right for a program on its own.

**Performance**, on the machine from decision 9. Where there are two numbers, the measurements differed:

| | Result | Target | |
| --- | --- | --- | --- |
| By name in one program, 4 workers | 7.3 to 7.5 million per second | 8 | **Missed** |
| By name to another node, 2 workers each | 0.9 to 1.0 million per second | 1.3 | **Missed** |
| A question to another node | 0.10 ms | 0.25 | |
| Starting an actor with its first message | 1.3 to 1.4 µs | 3 | |
| Three voters agree, and an actor begins | 0.7 ms, at worst 5.3 | 10 | |
| A second node takes 500 of 1,000 actors | The slowest question took 33 to 37 ms | 500 | |
| Storing with `Shared`, compared with `Postgres` | About 60 % with 100 actors that wait | 70 % | **Missed** |
| A cluster without work | 0.4 % of a core for each node | 1 % | |
| Memory for each actor in addition | About 122 bytes | 200 | |
| Memory for each further node | 0.4 to 0.5 MB | 0.1 | **Missed** |
| Programs without a cluster | No difference in `bench`, `persist_bench` and `delivery_bench`. Links are 10 to 15 % faster | No difference | |

- **By name in one program** it was 2.1 million at first. Now a message needs no memory of its own on the way. One more mailbox remains, and the search for the name.
- **To another node**, each message carries the name of its receiver and the term, and is unpacked twice: once for the slot, and once for the actor. A plain link manages 1.7 to 1.9 million on the same day.
- **`Shared`** asks the database for the terms with each batch, in the same transaction. A prepared statement has doubled it from 30 %. The rest is the price for never having two owners.
- **Memory for a node** is mostly the buffers of its connections, two lanes and two others. With thirty nodes it would be about 13 MB for each program.
- A million names of which few are in use ran with room for 500,000 actors. Resting ones take nothing.

**The models** explore every state:

| | States | What it proves | Planted mistakes |
| --- | --- | --- | --- |
| Slots and late writes, stored | 129,833 | Nothing confirmed gets lost, never two that store, and somebody owns the slot in the end | 8, together with the next one |
| The same without a store | 1,872 | Never two at a time, if no program stands still for longer than its lease | |
| Leases and a changing leader | 16,134 | Nobody else begins before the node has stopped, and no slot is given away twice | 7 |
| Founding with lost disks | 451,980 | Never two clusters | 3 |
| Moving, waiting and resting | 11,554 | Each message is done once and in its order, and all of them in the end. Two real places follow it | 6 |
| Two programs with one store | 389 | The old owner is refused, and its other groups go on. Two real journals follow it | 3 |

**Real programs.** `checks/town.py` runs four of them with PostgreSQL. They are killed, stopped, sent away, cut off from one or from all others, and lose their folders. In every run each payment has arrived once, 1,920 or 2,400 of them, also with programs that Blood's sanitizers for memory and for threads watch. With a lease of 3 seconds, the others noticed a dead node after 5.6 seconds in the last run. Leaving took 1.2.

**Random courses.** 16,000 with voters and other nodes that are killed, frozen, cut off and replaced, and 4,000 of whole clusters with actors that get messages. The rule of the first ones was too strict at first: a leader that has just begun may take in a living node again that never got its lease. Planted mistakes in the finished code were all noticed, apart from one that changes nothing that is promised.

**The scenarios of the specs and their tests:**

| Scenario | Tests |
| --- | --- |
| Two want the same | `ballot: random courses`, `council: random courses`, `slot model: stored` |
| The network falls into two halves | `council: random courses`, `checks/town.py` |
| The leader fails | `council: a node is killed, and then the leader`, `town: others take over what a dead node had` |
| One founder is missing | `council: three founders, and a fourth node`, `council: other settings` |
| Two have forgotten everything | `council: two that have forgotten everything found no second cluster`, `founding model` |
| A power cut | `folder: a power cut at every step leaves the old note or the new one`, `ballot: random courses` |
| A voter that cannot write | `town: a voter promises nothing that it could not write down`, `folder: a full disk, and one that fails` |
| A new disk | `council: founders with new disks join the cluster that is there`, `checks/town.py` |
| A fourth node steps in | `council: a fourth node takes the place of a voter` |
| Alone at first | `council: alone`, `town: a single node starts an actor for its first message` |
| Started again at once | `council: started again at once`, `slot model: planted mistakes` |
| A node is killed | `council: a node is killed, and then the leader`, `market: every payment arrives once, whichever program is killed` |
| A leader that does not know that it was replaced | `council: whoever asks gets the latest page, while leaders come and go`, `lease model` |
| The clocks differ | `council: random courses`, where each clock shows another time |
| Cut off, no majority, a short outage | `council: short outage, long outage`, `lease model`, `cluster: random courses` |
| A new version of the program | `town: a node that leaves gives everything away at once`, `market: nobody waits when a program ends in an orderly way`, `checks/town.py` |
| A fourth node, only a sender | `page: the plan is even, stable, and moves no more than necessary`, `council: only a sender` |
| Two cannot see each other | `town: two that cannot see each other` |
| A look at the cluster | `town: a look at the cluster` |
| The one that votes fails | `town: a part of the cluster fails, and no actor notices it` |
| Every order | `slot model`, `move model: the code follows it`, `term model: two real journals follow it` |
| The first message, on one's own machine | `town: a single node starts an actor for its first message`, `town: three nodes have one actor of each name` |
| Nobody of that name | `town: nobody of this kind` |
| Moving, messages during a move | `move model`, `town: a node that comes later gets its share`, `cluster: random courses` |
| Frozen and awake again, a late write | `slot model: stored`, `term model`, the tests of `Shared`, `checks/town.py` |
| Somebody does not want to end | `town: an actor that does not end when it is asked to` |
| A question to somebody who is moving | `town: every question has one outcome while its actor moves` |
| Payments while nodes are killed | `market: every payment arrives once, whichever program is killed`, `checks/town.py` |
| Nobody takes over | `town: only so many messages wait, and the others come back at once` |
| A message in the wrong moment | `move model`, `town: an actor that nobody needs is put to rest`, `town: an actor of the same node is not put to rest while it is needed` |
| A million accounts | Measured, see above |
| The one that writes the invoices | `town: somebody who is always there` |
| One account always fails | `town: an actor that fails does not touch its neighbours` |
| The same name twice, second program | The tests of the stores, as before |
| Several programs, replaced, one mixture of events | `check_store`, `persist/term_tests.blood`, `term model`, the tests of `Shared` |
| A cluster that has forgotten its terms | `town: a store that knows greater terms`, `persist/term_tests.blood` |

## Risks / Trade-offs

- [The library is young, and nobody has run it for long] → The trial came first. Only its core is used, in one file, and there is a second candidate. Even if it decided wrongly, the store would refuse the old owner, so what is stored is safe.
- [The library changes, or is given up] → It is pinned to a version and its contents are locked. The license allows us to go on with a copy. Its `NOTICE` has to be passed on with programs, and the guide says so.
- [Blood 0.0.28 is needed] → Done: the PostgreSQL package needed changes in seven places, because `pg` wants encryption to be provided now. All tests pass, and the benchmarks are not slower.
- [More than half of the voters have lost their disks] → The cluster stands still, and nobody but a person can decide what holds. The guide says how to found it anew. Stored actors lose nothing by that.
- [Somebody runs all voters on one machine] → Then they fail together. The guide says so.
- [PostgreSQL has a [standby](https://www.postgresql.org/docs/16/high-availability.html) that takes over] → It has to replicate synchronously, because one that has missed the last term would let an old owner in again. The guide says so.
- [One slot has a very busy actor] → A house does little for each message, and the lanes share the slots. One actor is always the limit for itself.
- [Two members cannot reach each other for a long time] → Both work, as long as each reaches a voter, and messages between them come back. The application is told which connection is missing. Removing one of them would be a guess.
- [The page is sent and written as a whole] → It has a few kilobytes, and only changes when somebody joins, leaves or moves slots. A node moves many slots in one step.
- [With 30 nodes there are 435 links] → Each node has 29, and an idle one uses no measurable time. The limit is in the guide.
- [A cluster is large for one change] → The tasks are ordered so that each group works by itself: first the trial, then the store, then the voting, then the slots on one node, then several.

## Open Questions

None. The length of the lease and the number of slots stay as planned.
