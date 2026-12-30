# kvasir.persist

Actors whose state survives the end of the program. This is the guide. The
[design](../openspec/changes/archive/2026-12-30-persistence/design.md) explains why it is built this way. You should know
[actors](../actor/README.md) first.

[State and events](#state-and-events) · [Messages](#messages) · [The handler](#the-handler) · [The journal](#the-journal) ·
[Choosing a store](#choosing-a-store) · [Failures](#failures) · [Whole states](#whole-states) · [Changing your types](#changing-your-types) ·
[How fast](#how-fast) · [Limits](#limits) · [Testing](#testing) · [A store of your own](#a-store-of-your-own)

An actor does not store what it is, but what has happened to it. At the next start the events happen again, and the actor is
where it was.

- **What was confirmed is there.** An answer goes out when everything before it is safe on the disk, and never earlier.
- **You decide where it is stored:** in files, in SQLite, in PostgreSQL or in memory. That is one line in `main`.
- **Many actors share one trip to the disk.** So a thousand waiting actors store about 470,000 events per second, although a
  single one that waits every time manages 8,000.
- **An actor never sees half of its past.** Its messages wait until it knows everything, and a gap is an error.
- **Nothing pretends.** If a write fails, nobody knows whether it is stored. Then the actor begins again and looks.

## Add it

```rust
Package {
    name: "my.app"
    deps: [
        Dep { name: "kvasir.actor", source: .Path { path: "../kvasir-blood/actor" }, caps: [] },
        Dep { name: "kvasir.persist", source: .Path { path: "../kvasir-blood/persist" }, caps: [] },
        Dep { name: "kvasir.persist.files", source: .Path { path: "../kvasir-blood/persist_files" }, caps: [.Fs] },
    ]
    caps: [.Scheduler, .Clock, .Fs]
}
```

Each store is a package of its own. A program that stores in files does not get the network, and the compiler checks that.

This guide builds a piggy bank. [`examples/piggy.blood`](../examples/piggy.blood) is the whole program. Every start puts 5 cents
into it:

```sh
blood run kvasir.examples.piggy.main
```

## State and events

```rust
/// What the piggy bank is, and what can happen to it. Both are stored as JSON.
@derive(Copy, Eq, Hash, Show, std.Json) struct Purse { cents: u64 }
@derive(Copy, Eq, Hash, Show, std.Json) enum Event { PaidIn { cents: u64 }, Emptied }

/// The only place where the state changes: now, and again at every start.
impl kvasir.persist.Remembers<Event> for Purse {
    fn apply(mut p: Self, move e: Event) {
        match e {
            .PaidIn { cents } => p.cents += cents
            .Emptied => p.cents = 0
        }
    }
}
```

`apply` only calculates. It does not send anything, does not look at the clock and refuses nothing, because all that would happen
again at the next start. If something can be refused, do that before you save an event.

## Messages

One actor, the journal, stores for all others. You need two variants for the messages between them, and say which ones:

```rust
impl kvasir.persist.Messages for Msg {
    fn call(move c: kvasir.persist.Call<Self>) -> Self { Msg.Journal(move c) }
    fn told(move t: kvasir.persist.Told<Self>) -> Self { Msg.Saved(move t) }
}
```

## The handler

The actor has a `Saved` in its state. It holds the purse, and the answers that have to wait:

```rust
/// An answer that waits until everything before it is safe.
@derive(Eq, Hash, Show) struct Answer { to: kvasir.actor.Reply<Msg>, cents: u64 }

@derive(Eq, Hash, Show)
struct Piggy { saved: kvasir.persist.Saved<Purse, Event, Answer, Msg> }
```

```rust
    match move e {
        .Message(.PayIn { cents, reply }) => {
            p.saved.save(Event.PaidIn { cents })
            p.saved.when_saved(Answer { to: move reply, cents: p.saved.state().cents })
        }
        .Message(.Empty(to)) => {
            let cents = p.saved.state().cents
            p.saved.save(Event.Emptied)
            p.saved.when_saved(Answer { to: move to, cents })
        }
        .Answered { ask, msg: .Saved(t) } => { let _ = p.saved.heard(ask, move t) }
        .Unanswered { ask } => { let _ = p.saved.missed(ask) }
        _ => {}
    }
    let next = p.saved.flow(c)
    while move p.saved.next_saved() is .Some(a) { let _ = c.answer(a.to, Msg.Cents(a.cents)) }
    next
```

- `save` changes the state at once, and the event is on its way to the disk. The actor does not wait for it and takes the next
  message.
- `when_saved` keeps something until all events so far are safe. `next_saved` hands it out when it is time, in the same order.
- `flow` comes at the end of every event, also of `Started`. It talks to the journal. Return what it returns: during the recovery
  that is `.Await`, and your messages [wait](../actor/README.md#waiting-for-an-answer).

> [!CAUTION]
> Do not answer from `state()` directly if the answer promises something. The state is ahead of the disk. If the power fails now,
> you have confirmed a payment that never happened. This also holds for an answer that only reads. A test in
> [every order](#testing) finds this mistake.

If one actor needs an event of its own to be safe before it does something else, put that into `when_saved` as well. `X` in
`Saved<S, E, X, M>` can be any type, so an enum of things to do works.

## The journal

It is an ordinary actor. You start it, and give its address to the others:

```rust
/// The actor that stores for all others.
fn keep(mut j: kvasir.persist.Journal<Msg>, move e: kvasir.actor.Event<Msg, kvasir.persist.SaveError>, c: kvasir.actor.Context<Actor, Msg, kvasir.persist.SaveError>) -> Result<kvasir.actor.Next, kvasir.persist.SaveError> needs { kvasir.persist.Store } {
    if move e is .Message(.Journal(m)) { j.called(move m, c) }
    match j.flow() { .Ok(_) => .Ok(.Continue), .Err(why) => .Err(.Store(why)) }
}
```

Its mailbox decides how many actors can wait at the same time. If it is full, the others try again after a millisecond. The journal
occupies one worker while it writes, so have at least two.

## Choosing a store

```rust
    // The one line that decides where everything is stored.
    let cents = provide { std.tasks.PoolTasks, kvasir.persist.files.Files("piggy") } { pay_in(5) }
```

| Store | Package | Good for |
|---|---|---|
| `kvasir.persist.files.Files("dir")` | `persist_files` | One program on one machine. The fastest one, with nothing to install. |
| `kvasir.persist.sqlite.Sqlite("file.db")` | `persist_sqlite` | The same, if you want to look into the data. It is an ordinary SQLite database in one file. |
| `kvasir.persist.postgres.Postgres("postgres://…")` | `persist_postgres` | If you have a PostgreSQL server that is taken care of and backed up already. |
| `kvasir.persist.Memory` | `persist` | Tests. At the end everything is gone. |

All of them keep the same promises and pass the same tests. Some things differ:

- **Files.** The format belongs to Blood's [`kv`](https://github.com/anomalyco/blood/tree/HEAD/pkg/kv). It relies on a file system
  that does not leave holes at the end of a file when the power fails. The usual settings of ext4 and XFS are fine. If there is a hole
  nevertheless, the store refuses to open with `Damaged`, and never shows wrong data.
- **SQLite.** Every record has a checksum. All of them are compared at the start, which takes about 0.4 seconds for a million
  records. The log beside the database grows to about 4 MB.
- **PostgreSQL.** The table is `kvasir_record`, in the first schema of the search path. Each program needs a schema of its own. A
  server that does not answer for 30 seconds counts as a failure.

> [!WARNING]
> Blood calls its [encryption](https://github.com/anomalyco/blood/blob/HEAD/pkg/README.md) unaudited and not ready for production.
> Use PostgreSQL on the same machine or in a network that you trust.

Only one program can use a store at a time. A second one gets `Locked`.

## Failures

`flow` returns an error if something is wrong. Fail with it, and let `decide` [start the actor again](../actor/README.md#supervision).
`renewed()` makes it recover:

```rust
/// A journal and a persistent actor begin again after a failure, and read what is stored.
fn renew(move a: Actor) -> Actor {
    match move a {
        .Journal(j) => .Journal(j.renewed())
        .Piggy(p) => .Piggy(Piggy { saved: p.saved.renewed() })
```

After a failed write nobody knows whether the data is on the disk, also not the operating system. So the journal opens the store
again, and the actors that were waiting read it again. Whoever waits for one of their answers gets none, and the
[question ends](../actor/README.md#asking) at its time limit. The payment may be there or not. If that matters, give each payment a number of its own, so that
it can be sent again without counting twice.

Use a delay, as in the example. If the disk is full, trying again at once does not help.

| Error | What it means | Does a restart help? |
|---|---|---|
| `Store(Failed)` | The disk or the connection has a problem | Often |
| `Store(Locked)` | Another program uses the store, or the one before is not quite gone | When it ends |
| `Store(Damaged)` | Bytes have changed. Get your backup | No |
| `Store(Foreign)` | This is not a store, or one of a later version | No |
| `NoAnswer`, `NoJournal` | The journal is stuck or gone | If the journal comes back |
| `Taken` | A second actor has recovered under this name | It would take the name back |
| `Unreadable`, `Gap` | A record does not fit your types, or one is missing | No |
| `TooLarge`, `BadName` | A record has more than 16 MiB, or the name is not allowed | No |

## Whole states

After 1,000 events the whole state is stored and the events before it are removed, in one step. So a recovery reads 1,000 events at
most, and the store does not grow for ever. `Saving { whole_after: 100 }` as the last argument of `Saved.new` changes that. A small number suits small
states, a large one suits large states.

`forget` removes everything that is stored under the name, for example when a customer leaves. The actor starts from the
beginning, and may go on under the same name.

## Changing your types

What is stored outlives your program, also its next version. The JSON of the older one has to fit:

- A new field needs a default value or an `Option`.
- A field that you remove is ignored.
- A new event is fine. Do not remove or rename one as long as it is stored somewhere.
- `apply` may change. The next recovery then calculates the state in the new way, but only from the last whole state on.

If something does not fit, the actor fails with `Unreadable` and the number of the record. Nothing is lost by that.

## How fast

Millions of events per second on 4 virtual Xeon cores at 2.1 GHz, every one safe on the disk before its answer. The disk of this
machine is quick, a flush takes 0.11 ms. PostgreSQL 16 runs on the same machine.

| | Files | PostgreSQL | SQLite |
|---|---|---|---|
| 1,000 actors, each waits for each event | 0.47 to 0.51 | 0.16 to 0.17 | 0.12 to 0.13 |
| The same for ten times as long | 0.45 | 0.19 to 0.21 | 0.05 to 0.06 |
| 1,000 actors that do not wait | 1.5 | 0.4 to 0.6 | 0.66 |
| 1 actor that does not wait | 1.7 to 1.9 | 0.5 to 0.7 | 0.64 |
| Recovery of 1,000 actors, 1,000 events each | 4.5 | 1.1 to 1.4 | 1.0 |

One actor that waits for each event manages 8,000 to 9,000 per second with files and about 5,500 with the others, because every event needs a
flush of its own. With a slower disk that number falls a lot, and those in the table much less. SQLite gets
slower when the store grows and many actors take turns, because every event then changes another page.

The journal needs 56 bytes for each name that was in use since the start, and nothing for each event.
[`persist_bench`](../persist_bench/main.blood) is the program.

## Limits

- A name has 1 to 1,000 bytes and no zero byte. A record has 16 MiB at most.
- Two actors with the same name take it away from each other. Only the last one can store, so nothing gets mixed up.
- A state and an event cannot own anything, such as a connection.
- Two actors do not store together. If money goes from one account to another, there are two events, and your messages connect
  them.
- There is no way yet to read the events of all actors in one stream, or to move from one store to another.

## Testing

`Journal.memory(shelf)` is a journal with the data in its own state. It needs no store, and works in a
[rehearsal](../actor/README.md#by-hand) and in [every order](../actor/README.md#every-order). `j.shelf()` is what is stored, and
the next journal can start with it. That is a crash:

```rust
        // The program ends without a farewell. Only what was stored is left.
        for s in r.picture().states() { if s is .Journal(j) { shelf = j.shelf() } }
        r.close()
```

`fail_later(after, stored)` lets a write fail, and you choose whether it is stored nevertheless. Both happen in real life.

With `std.sim.SimDisk` the whole program runs on a disk that loses its power:

```rust
        for day in 1..4u64 {
            assert provide { kvasir.persist.files.Files("piggy") } { pay_in(5) } == .Some(day * 5)
            // The power fails.
            std.sim.Disk.crash(day)
        }
```

## A store of your own

Write a `layer` for `kvasir.persist.Store`, the way [`Memory`](shelf.blood) does. It has three functions: `append` stores a batch, all of it or
nothing, and returns when it is safe. `read` returns records in their order. `reopen` opens the store, or opens it again after a
failure. [`store.blood`](store.blood) says exactly what each one promises.

Then check it. `check_store` plays random courses and answers with what is wrong, or with `None`:

```rust
test "check: the store in memory is one" (seed: u64) { assert provide { Memory } { check_store(seed) } == .None }
```

`Trial` does the same in several lives, so that you can let your disk or your connection fail in between.
[The tests of SQLite](../persist_sqlite/sqlite_tests.blood) show how.
