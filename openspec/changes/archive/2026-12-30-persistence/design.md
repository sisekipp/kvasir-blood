# Design

## Context

See `proposal.md` for the motivation. `kvasir.actor` has questions with exactly one outcome, restarts that keep the mailbox, and rehearsals. It has nothing that touches a disk.

Checked with prototypes against **Blood 0.0.26** on Linux x86-64: a journal actor with three stores that can be exchanged, one of them on Blood's simulated disk with crashes, and an actor whose messages wait. The Blood documentation this relies on: [effects](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/effects.md), [ownership](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/ownership.md), [testing](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/testing.md), the [simulated disk](https://github.com/anomalyco/blood/blob/HEAD/std/sim/fs.blood), Blood's packages [`kv`](https://github.com/anomalyco/blood/blob/v0.0.26/pkg/kv/README.md), [`bsqlite`](https://github.com/anomalyco/blood/blob/v0.0.26/pkg/bsqlite/README.md) and [`pg`](https://github.com/anomalyco/blood/blob/v0.0.26/pkg/pg/README.md), and [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify).

| Question | Result |
| --- | --- |
| Can the store be exchanged? | Yes, with one line. Journal and actors stay the same |
| How fast is it, if every event is stored safely before it is confirmed? | With 1,000 actors that each wait for every single one: about 580,000 events per second in files, 250,000 in PostgreSQL and 130,000 in SQLite. They share about 90 writes for 50,000 events |
| Does the store in files survive crashes? | Yes. 20,000 random courses of up to five lives with crashes, failed writes, flushing and compacting lose nothing that was confirmed. Without `fsync`, the same test finds a loss |
| Can messages wait without holding up the others? | Yes. All 169 tests of `kvasir.actor` still pass |

## The decisions that need a look

| | Recommended | Decision |
| --- | --- | --- |
| **Where is it stored?** | The application chooses. Kvasir comes with files, SQLite, PostgreSQL and memory, and anybody can add a store | [4](#4-the-application-chooses-the-store) |
| **What are the files?** | Blood's own key-value store `kv`, and no format of our own | [5](#5-files-with-kv) |
| **What does an event look like?** | JSON, the same in every store | [5](#5-files-with-kv) |
| **When is it safe?** | When the store says that it is on the disk. Nothing is confirmed earlier, and there is no switch for "faster but unsafe" | [6](#6-writing-together) |

The first version of this plan had a file format of our own, because it said that Blood has no database. That was wrong. Blood comes with several, and they are what this version builds on.

## Goals / Non-Goals

**Goals:**

- Whatever left the actor is true after a crash.
- Many actors that store a little are fast, not only one that stores a lot.
- The store is a choice of the application, and not of its actors.
- An ordinary actor becomes persistent with a few lines, and can still be explored in every order.

**Non-Goals:**

- Searching the events of all actors. Whoever needs that can use the tables in SQLite or PostgreSQL directly.
- Several programs that write to the same store. That comes with the cluster.

## Decisions

### 1. Events change the state, and the library owns it

```blood
@derive(std.Json, Copy, Eq, Hash, Show) struct Account { cents: u64 }
@derive(std.Json, Copy, Eq, Hash, Show) enum Entry { Paid { cents: u64 }, Taken { cents: u64 } }

impl kvasir.persist.Remembers<Entry> for Account {
    fn apply(mut a: Self, e: Entry) { match e { .Paid { cents } => a.cents += cents, .Taken { cents } => a.cents -= cents } }
}
```

The actor holds a `Saved<Account, Entry, X>` in its state. It is the third pair of hands beside `Outlet` and `Inlet` of [streams](../../../../stream/README.md), and is used the same way:

| | |
| --- | --- |
| `Saved.new(key, name, journal, first, saving)` | Under this name, beginning with `first`. `saving` says after how many events the whole state is stored, and how long to wait for the journal. `key` is that of its timer |
| `state()` | Reads the state. Only `save` can change it |
| `save(e)` | Changes the state with `e` at once, and stores `e` |
| `when_saved(x)` | Keeps `x` until everything up to now is stored safely |
| `next_saved()` | The next `x` whose time has come |
| `forget()` | Forgets everything under this name |
| `heard(...)`, `missed(...)`, `flow(c)` | For outcomes of its questions, and at the end of every event. `flow` returns the answer of the handler, or why the actor cannot go on |

As the state can only be changed through an event, nobody can forget to store a change. The compiler sees to that.

*Alternative: only the latest state*, like Pekko's [durable state](https://pekko.apache.org/docs/pekko/1.0/typed/durable-state/persistence.html). With `whole_after` 1 that is a special case of the above, so it needs no API of its own.

### 2. The state is ahead, and what leaves the actor waits

```blood
.Message(.Pay { cents, reply }) => {
    a.saved.save(.Paid { cents })
    a.saved.when_saved(Receipt { reply, balance: a.saved.state().cents })
}
.Message(.Balance { reply }) => a.saved.when_saved(Receipt { reply, balance: a.saved.state().cents })
```

```blood
while a.saved.next_saved() is .Some(r) { let _ = c.answer(r.reply, Balance { cents: r.balance }) }
```

The state changes at once, and the next message sees it. What must not happen is that somebody outside learns of something that a crash could still undo. So answers and messages wait, and not the actor. `x` is a value of the application. That is why nothing is needed that Blood does not have: a closure that captures something cannot be kept.

*Different from Pekko:* there the actor waits. The [next command does not start](https://pekko.apache.org/docs/pekko/1.0/typed/durable-state/persistence.html) before the last event is stored, and `thenRun` gets a function. That is simpler to think about, but each actor then manages one event for each write to the disk: about 8,000 per second on the fast disk of the measurement, and a few hundred on a slow one. Whoever wants the simple order gets it: a handler that answers `.Await` (decision 3) after `save` hears nothing else before the event is stored.

*What this asks of the user:* reading has to wait as well, as in the second line above. An answer that is sent directly could tell of a payment that a crash undoes. The guide says it first, and the example has a scene in every order that finds it.

### 3. Messages wait during recovery

`kvasir.actor` gets a third answer for handlers:

```blood
pub enum Next { Continue, Stop, Await }
```

After `.Await` an actor gets no messages, until a handler answers `.Continue`. Outcomes of questions, ended actors and timers still arrive. The messages stay in the mailbox, so its limit holds, and whoever sends too much gets it back as always.

A `Saved` asks the journal for its events in `.Started`, answers `.Await`, and asks again until it has all of them.

*Alternative: keep the messages in the state*, like Pekko's [stash](https://pekko.apache.org/docs/pekko/current/typed/stash.html). Then the mailbox is always empty, and its limit does not limit anything. A second limit would need a second way to refuse, after the message was already accepted.

The outcomes lie in the mailbox like messages, with a note of their places. The prototype takes them out past the waiting messages. That only happens in the rare path of an actor with news, so ordinary messages are as fast as before. Questions became 10 to 25% slower in the prototype, because it takes the lock of the actor once more after each outcome. The real version must not: the rare path has that lock anyway, and only has to remember whether the actor was waiting.

### 4. The application chooses the store

The journal is an ordinary actor, started by the application like any other. All persistent actors send it their events. So supervision, watching and rehearsals work for it as well. **It decides what belongs together, who may write, and who is told what. Where the data goes, it leaves to a store:**

```blood
pub shareable service Store {
    fn append(changes: [Change]) fails { StoreError }
    fn read(name: str, from: u64, most: u64) -> Vec<Record> fails { StoreError }
    fn reopen() fails { StoreError }
}
```

A store is a service in Blood, so it is chosen where the program begins, and the compiler checks that there is one:

```blood
provide { std.tasks.PoolTasks, kvasir.persist.files.Files("data") } { serve() }
provide { std.tasks.PoolTasks, kvasir.persist.postgres.Postgres("postgres://...") } { serve() }
```

The journal opens the store when it starts, with `reopen`. So a store that is locked, damaged or out of reach is a failure like any other, and supervision can wait and try again. `provide` closes it after the last actor has ended, also after a failure.

| Store | Package | For |
| --- | --- | --- |
| Files | `kvasir.persist.files`, on `kv` | The usual choice. The fastest one, and needs nothing beside the program |
| SQLite | `kvasir.persist.sqlite`, on `bsqlite` | One file that many tools can open. Written in Blood, without the C library |
| PostgreSQL | `kvasir.persist.postgres`, on `pg` | Data in a database that is already there, with its backups. The state survives the loss of the machine |
| Memory | `kvasir.persist` | Tests, and trying things out |

- **Each one is a package of its own.** Whoever uses files does not load a client for PostgreSQL, and does not allow the program to use the network.
- **A store of one's own** needs these three functions. `append` must store all changes or none, and must return only when they are safe. Kvasir comes with the tests for it: `check_store` runs any store through the same courses, compares it with a list and lets writes fail. The four above have to pass the same tests.
- **The journal asks for no more than that.** So a store does not need to know actors, order or restarts.

Several journals with different stores in one program are not part of this plan, because a service exists once in each scope. An application that needs them can write a store that divides by name.

*Alternative: use Blood's [`sql`](https://github.com/anomalyco/blood/blob/v0.0.26/pkg/sql/README.md)*, which has one interface for SQLite and PostgreSQL. Tried: its service may not be used by several workers, and the compiler refuses it inside of an actor. The packages below it can be used, behind a lock of ours. PostgreSQL also gets its `COPY` that way, which is the fastest way in.

*Alternative: one journal for each kind of store*, like the [plugins](https://pekko.apache.org/docs/pekko/1.0/persistence-plugins.html) of Pekko. Then each of them has to get the difficult parts right again: batches, owners and failures. Here they exist once and are checked once.

The journal occupies a worker while it waits for the store. The others go on, because workers take over what waits behind a busy one. **A system with a persistent actor should have at least two workers.** With one, everything waits for the disk, or for the network.

For scenes in every order there is also a journal that has the data itself in its state. A rehearsal goes back and forth, and has to take the data with it.

### 5. Files with `kv`

[`kv`](https://github.com/anomalyco/blood/blob/v0.0.26/pkg/kv/README.md) belongs to Blood and is written in it. It keeps sorted keys in a directory, writes to a log first, and does what we would have to build otherwise: checksums, one program at a time, telling a write that was cut off from damage, and giving back space.

| Key | Content |
| --- | --- |
| Name of the actor, a zero, number of the event | Kind (event or whole state), then JSON |

So all events of an actor are next to each other, in their order. Names must not contain a zero, and are refused otherwise. SQLite and PostgreSQL have one table with the same three columns, and name and number as the primary key. There, a second writer with the same number is refused by the database as well.

**JSON** comes from `std.Json`. It can be read without the program that wrote it, for example when something has gone wrong. Checked: a field with `Option` or a default value may be missing in old events, and unknown fields are skipped. New kinds of events are no problem. Checksum and JSON are read at about 40 million small events per second with one worker, so they are not what limits a start.

*Alternative: a file format of our own.* The prototype for it was 10 to 40% faster in the most important case, with 650,000 to 800,000 events per second, and had passed 60,000 courses with crashes. But its cleaning had a mistake at first that lost a state, and it would have to be maintained, documented and trusted. `kv` has to be maintained by Blood anyway.

*Alternative: binary content.* Smaller, perhaps by half. But then each change of a type needs care, or the store needs a description of its types. The kind of a record leaves room for it.

### 6. Writing together

The journal puts what arrives into the next batch. With the first piece it sends a mark to itself. The mark lands behind everything that is already in the mailbox, so all of that gets into the same batch. When the mark arrives, the store gets the batch, and everybody gets an answer. What arrives meanwhile is the next batch. If more has arrived when the mark comes back, the journal sends another one, and stores as soon as nothing new comes. That made four workers about 10% faster, because actors that have just been answered get into the next batch together. So nobody waits for a timer, and batches grow with the load by themselves, as in streams. A slow store gets larger batches, and that is why PostgreSQL is not far behind.

A `Saved` has at most one question open at the journal. What is added meanwhile goes with the next one. The questions of `kvasir.actor` have exactly one outcome, also with full mailboxes. If the journal's mailbox is full, the question comes back and is tried again after a millisecond.

**If `append` fails**, the journal tells everybody who waits, and fails as well. Its supervisor decides. It does not try the same batch again: after a failure nobody knows whether it is stored, be it because of [`fsync`](https://wiki.postgresql.org/wiki/Fsync_Errors) or because the connection broke before the answer came. A journal that starts again calls `reopen`, and then reads what is really there.

**What a store shows after opening may not be safe yet.** If only the program was killed in the middle of a write, the system still has it in memory, and shows it. A power failure a moment later would take it away again. So the journal stores a small record of its own and waits for it, before it gives anybody an event. With `kv` and SQLite that makes the same log durable, including what came before.

**An actor that was told of a failure fails**, because its state is ahead of the store. It recovers, and then knows. The same holds if there was no answer in time.

**Who reads a name owns it.** The journal gives every recovery a new term, and accepts a piece only with the latest term of its name. That keeps two actors with the same name apart, and late messages of an actor that has been started again. The plan wanted to compare only the number before a piece. That is not enough: if one of two actors forgets everything and stores anew, both can agree on a number by chance. The number is still compared as a second defence. A second program is kept out by a lock: `kv` has one, SQLite gets a lock file, and PostgreSQL an [advisory lock](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS) for as long as the connection lasts.

### 7. Whole states and cleaning

After `whole_after` events a `Saved` also sends its whole state. From then on, recovery needs nothing older. The journal gives the store the new state and the removal of everything before it **in the same batch**. So there is no moment in which both or neither are there. Forgetting is the same without a new state.

Giving the space back is up to the store. `kv` compacts its files, SQLite uses free pages again, and PostgreSQL has its [autovacuum](https://www.postgresql.org/docs/current/routine-vacuuming.html). The tests check it for files and SQLite with an actor that never stops.

The journal only remembers the owner and the last number of each name that has been in use since it started. So a start does not read the whole store, however large it is.

### 8. What a restart means

- **The persistent actor.** `renew` calls `renewed()`, which throws the state away. After a failure this is the point of it all: the new state comes from the disk and not from the memory of an actor that has just failed. Its mailbox stays, and waits until it has recovered. Effects that were not released are dropped. Whoever had asked gets no answer in time, which is true: it is not known.
- **The journal.** It opens the store again, in `.Started`, and still knows who owns which name. Actors that send something meanwhile wait, as its mailbox stays. Those that were waiting have been told.
- **A crash of the program** is the same as both together.

An event that makes `apply` fail or trap would do so again at every start. The guide says that `apply` must only calculate. What can be refused has to be refused before `save`.

*Different from Pekko:* there a failure to store [stops the actor](https://pekko.apache.org/docs/pekko/current/typed/persistence.html), unless a restart with a delay is configured just for this. Here `decide` is asked as for any other failure.

### 9. Tests and Blood features

| Feature | Use |
| --- | --- |
| `verify`: `explore`, `liveness` | A model of the journal and two actors with the same or different names, with failures of each, a failed write whose outcome is unknown, a full mailbox and crashes |
| `breaks` | Planted mistakes: confirmed before it is stored, the same batch tried again, events given out before the first record is safe, a whole state in another batch than the removal, a refused piece that is dropped, no check of the number before |
| `conform` | The journal against the model, and the waiting messages against the model of questions |
| Services and layers | The store. `kvasir.persist` needs neither files nor the network, only the packages of the stores do |
| Simulated disk | `std.sim.SimDisk` below `kv` and `bsqlite`: crashes that lose, keep or tear whatever was not made durable, failing writes, a full disk |
| Differential tests | `check_store`: all stores go through the same courses, and must agree with a list and with each other |
| `kvasir.testkit` | An account with a journal in memory in every order, with failures at any point |
| `verify.property`, `--fuzz` | Random courses of several lives. Random bytes changed in files, which must be noticed |
| `ReachTracker` | They must contain a write whose outcome was unknown, a crash during compaction and during recovery, and a whole state that was just stored |
| `linear` | The open stores. The compiler refuses a layer that forgets to close one |
| `std.Json` | The content |
| `--tsan`, `--asan` | Many actors and a journal on real threads |

`--fuzz` runs the bank with a journal in memory. Blood's virtual machine does not run `kv` and `bsqlite`, so their random courses are seed sweeps.

PostgreSQL cannot run on a simulated disk. Its tests run against a real server if there is one, with a program that is killed in the middle, and are skipped visibly otherwise. The part of the journal is covered by the other stores.

Left out: `sql`, see decision 4. `redis`, because the package is marked as early, and Redis usually [does not store every change](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/) before it answers. `Unsafe` and FFI.

### 10. Performance

The prototype on 4 virtual Xeon cores at 2.1 GHz. An `fsync` takes 0.11 ms there, which is fast, and PostgreSQL 16 runs on the same machine. Small events of about 40 bytes, everything safely stored before the answer:

| Case | Files | PostgreSQL | SQLite |
| --- | --- | --- | --- |
| 1 actor, waits for each event | 9,000 to 10,000/s | 6,000 to 7,000/s | 5,000 to 6,000/s |
| 1,000 actors, each waits for each event | 570,000 to 590,000/s | 245,000 to 250,000/s | 130,000 to 135,000/s |
| Reading, 1,000 actors one after another | 13 to 16 million/s | 0.8 million/s | 1.4 million/s |

Reading was measured without actors, and for the two databases through `sql`.

| Target | |
| --- | --- |
| 1,000 actors, each waits for each event, 4 workers | At least 400,000/s with files, 150,000/s with PostgreSQL, 100,000/s with SQLite |
| 1 actor that does not wait, files | At least 300,000/s |
| Recovery, files | At least 1 million events per second for 1,000 actors, everything included |
| Memory | At most 100 bytes in the journal for each name in use, and nothing for each event |
| Actors that do not use it | No measurable difference, neither for messages nor for questions |

**Results** with the finished code, in millions of events per second with 4 workers. Every target is met.

| Case | Files | PostgreSQL | SQLite |
| --- | --- | --- | --- |
| 1,000 actors, each waits for each event | 0.47 to 0.51 | 0.16 to 0.17 | 0.12 to 0.13 |
| The same for ten times as long | 0.45 | 0.19 to 0.21 | 0.05 to 0.06 |
| 1,000 actors that do not wait | 1.5 | 0.4 to 0.6 | 0.66 |
| 1 actor that does not wait | 1.7 to 1.9 | 0.5 to 0.7 | 0.64 |
| Recovery of 1,000 actors with 1,000 events each | 4.5 | 1.1 to 1.4 | 1.0 |
| 1 actor that waits for each event | 0.008 to 0.009 | 0.0055 | 0.0055 |

- **Memory.** 56 bytes in the journal for each name, measured with a million names of 15 bytes, and nothing for each event.
- **Actors that do not use it.** 7.6 million messages and 2.2 million questions per second with one worker, before and after.
- **SQLite falls behind when its store has grown.** The primary key puts the events of an actor next to each other. If a thousand actors take turns, each event changes another page. That is the price for a quick recovery.
- **Opening SQLite** reads every record and compares the checksums: 0.4 seconds for a million.

## What came to light

- **Terms instead of numbers**, see decision 6.
- **A changed byte in SQLite could make records vanish** without any error, because SQLite has no checksums. Now every record has one, and the total over all of them is compared when the store opens.
- **A hole in the log of `kv`.** Blood's simulated disk may lose any part of what was not flushed, also one in the middle. In about one of 200 courses `kv` then refuses to open its log. Its documentation excludes such a hole at the end of a file, which is right for the usual file systems. So the tests accept exactly this case, and the guide names it. SQLite does not have it.
- **A server that says nothing.** `pg` waits for ever for an answer. The store gives up after 30 seconds, and asks the server to notice a dead connection, so that its lock is released.
- **Marks that grow**, see decision 6.

## How it was checked

| | |
| --- | --- |
| Model of the journal | 4 plans proved with `liveness`, 9 planted mistakes found. The code follows it in 4 plans, and a model that differs is noticed |
| Every order | 6 scenes proved, up to 28,425 situations. An answer that is sent too early is found |
| Random courses of a bank | 4,000 seeds with failures of accounts and journal, small mailboxes and crashes, and 60 seconds of `--fuzz` |
| Simulated disk | Files: 4,000 seeds, SQLite: 1,350 seeds, up to six lives each, with cuts, a full disk and lost or torn data. Changed bytes, missing files, removed records |
| `check_store` | Accepts the four stores, finds 9 flawed ones |
| Killed programs | `checks/kill.py`: 20 times each with files, SQLite and PostgreSQL. By hand, the PostgreSQL server was stopped 8 times without a farewell |
| Real threads | A store that fails every ninth batch, and a shutdown in the middle, also with `--tsan` and `--asan` |
| Planted mistakes in the finished code | 29 in journal, `Saved` and the stores. 28 were found at once, and a new test finds the last one |

| Requirement | Tests |
| --- | --- |
| What was confirmed is stored, Recovery | `account_tests`, `scene_tests`, `course_tests` |
| Crashes, Space comes back | `files_tests`, `sqlite_tests`, `checks/kill.py` |
| Failures of the store | `account_tests` for unknown outcomes and time limits, `files_tests` for a full disk, `postgres_tests` for lost connections |
| One owner for each name | `account_tests`, `scene_tests`, the model, and a second program in the tests of each store |
| Whole states | `account_tests`, `scene_tests`, `course_tests` |
| Damage is noticed | `files_tests`, `sqlite_tests`, and `account_tests` for gaps |
| Events outlive the program that wrote them | `account_tests` |
| Shutdown | `thread_tests` |
| The application chooses the store | `piggy_tests`, `persist_bench`. The package of the files does not ask for the network, and the compiler holds it to that |
| Stores of one's own | `check_tests` |
| Testing without a disk | `scene_tests`, `piggy_tests` |

## Risks / Trade-offs

- [An answer is sent directly, and not with `when_saved`] → The most likely mistake. The guide begins with it, and scenes with a failure at any point find it.
- [Blood's packages are young] → Each store is one small package behind the same three functions, so one can be replaced without touching the rest. `check_store` and the simulated disk test exactly what we rely on, also after every new version of Blood.
- [PostgreSQL over a network] → Blood calls its [encryption unaudited and not for production](https://github.com/anomalyco/blood/blob/v0.0.26/pkg/README.md). The guide says so, and recommends the same machine or a private network for now.
- [Changing the store later] → The records are the same everywhere, but nothing moves them. A small program that copies them can follow when somebody needs it.
- [`fsync` lies on some hardware] → Nobody can notice that from a program. The guide says it.
- [A whole state is large] → It is written by the actor's worker, and limits how much fits into a batch. One record may have 16 MiB at most in every store, and is refused beyond that before anything is stored.
- [An application changes its events so that old ones cannot be read] → The actor fails with this reason and does not start empty. The guide shows how to add fields, and says to keep a few old events as a test.

## Open Questions

None that block the work. The four decisions at the top are recommendations and wait for the review.
