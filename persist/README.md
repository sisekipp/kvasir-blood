# kvasir.persist

Actors whose state survives the end of the program. This is the guide. The
[design](../openspec/changes/archive/2026-12-30-persistence/design.md) explains why it is built this way. You should know
[actors](../actor/README.md) first.

[State and events](#state-and-events) · [Messages](#messages) · [The handler](#the-handler) · [The journal](#the-journal) ·
[Choosing a store](#choosing-a-store) · [Failures](#failures) · [Whole states](#whole-states) · [The events of all actors](#the-events-of-all-actors) · [Changing your types](#changing-your-types) ·
[How fast](#how-fast) · [Limits](#limits) · [Testing](#testing) · [A store of your own](#a-store-of-your-own)

An actor does not store what it is, but what has happened to it. At the next start the events happen again, and the actor is
where it was.

- **What was confirmed is there.** An answer goes out when everything before it is safe on the disk, and never earlier.
- **You decide where it is stored:** in files, in SQLite, in PostgreSQL or in memory. That is one line in `main`.
- **What concerns all of them has a place, too.** A view adds up the events of all actors, and counts each one exactly once.
- **Many actors share one trip to the disk.** So a thousand waiting actors store about 470,000 events per second, although a
  single one that waits every time manages 8,000.
- **An actor never sees half of its past.** Its messages wait until it knows everything, and a gap is an error.
- **Nothing pretends.** If a write fails, nobody knows whether it is stored. Then the actor begins again and looks.

## Add it

```rust
Package {
    name: "my.app"
    deps: [
        Dep { name: "kvasir.actor", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "actor" }, caps: [.Clock, .Scheduler] },
        Dep { name: "kvasir.persist", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "persist" }, caps: [.Clock, .Scheduler] },
        Dep { name: "kvasir.persist.files", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "persist_files" }, caps: [.Clock, .Fs, .Scheduler] },
    ]
    caps: [.Scheduler, .Clock, .Fs, .Stdio]
    grants: [Grant { via: ["kvasir.persist.files", "kv"], source: .Blood, caps: [.Fs] }]
}
```

Each store is a package of its own. A program that stores in files does not get the network, and the compiler checks that. A store
uses a package from Blood that opens the files, and Blood wants you to agree to that in `grants`. In a workspace they are in
`workspace.blood`.

With SQLite it looks like this:

```rust
Package {
    name: "my.app"
    deps: [
        Dep { name: "kvasir.actor", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "actor" }, caps: [.Clock, .Scheduler] },
        Dep { name: "kvasir.persist", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "persist" }, caps: [.Clock, .Scheduler] },
        Dep { name: "kvasir.persist.sqlite", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "persist_sqlite" }, caps: [.Clock, .Fs, .Random, .Scheduler, .Stdio] },
    ]
    caps: [.Scheduler, .Clock, .Fs, .Random, .Stdio]
    grants: [Grant { via: ["kvasir.persist.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }]
}
```

And with PostgreSQL:

```rust
Package {
    name: "my.app"
    deps: [
        Dep { name: "kvasir.actor", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "actor" }, caps: [.Clock, .Scheduler] },
        Dep { name: "kvasir.persist", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "persist" }, caps: [.Clock, .Scheduler] },
        Dep { name: "kvasir.persist.postgres", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "persist_postgres" }, caps: [.Clock, .Fs, .Net, .Random, .Scheduler] },
        Dep { name: "crypto", source: .Blood, caps: [] },
        Dep { name: "tls", source: .Blood, caps: [.Fs] },
    ]
    caps: [.Scheduler, .Clock, .Fs, .Net, .Random, .Stdio]
    grants: [
        Grant { via: ["kvasir.persist.postgres", "pg"], source: .Blood, caps: [.Clock, .Fs, .Net, .Random] },
        Grant { via: ["kvasir.persist.postgres", "pg", "tls.io"], source: .Blood, caps: [.Fs, .Net] },
    ]
}
```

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
| `kvasir.persist.postgres.Shared("postgres://…")` | `persist_postgres` | [Several programs](#several-programs-in-one-store) that store in the same database at the same time. |
| `kvasir.persist.Memory` | `persist` | Tests. At the end everything is gone. |

All of them keep the same promises and pass the same tests. Some things differ:

- **Files.** The format belongs to Blood's [`kv`](https://github.com/anomalyco/blood/tree/HEAD/pkg/kv). It relies on a file system
  that does not leave holes at the end of a file when the power fails. The usual settings of ext4 and XFS are fine. If there is a hole
  nevertheless, the store refuses to open with `Damaged`, and never shows wrong data.
- **SQLite.** Every record has a checksum. All of them are compared at the start, which takes about 0.4 seconds for a million
  records. The log beside the database grows to about 4 MB.
- **PostgreSQL.** The table is `kvasir_record`, in the first schema of the search path. Each program needs a schema of its own. A
  server that does not answer for 30 seconds counts as a failure.
  Your `main` provides the encryption as well: `provide { crypto.Unaudited, tls.Unaudited }`, with `crypto` and `tls` from Blood.

> [!WARNING]
> Blood calls its [encryption](https://github.com/anomalyco/blood/blob/HEAD/pkg/README.md) unaudited and not ready for production.
> Use PostgreSQL on the same machine or in a network that you trust.

Only one program can use a store at a time. A second one gets `Locked`. The exception is `Shared`.

### Several programs in one store

With `kvasir.persist.postgres.Shared` in every program, all of them store in the same database. Two programs must never believe that
they own the same actor, not even one that was frozen for a minute and has not heard that it was replaced. So each actor belongs to a group,
and each group has a **term**, a number that grows whenever somebody else takes over. Both are in its `Title`, the last argument:

```rust
        "account" => .Some(.Account(Account { saved: kvasir.persist.Saved.new(STORE, name, crew.journal.narrow(), Book { seen: kvasir.delivery.Inbox.new() }, kvasir.persist.Saving {}, .Some(who.title.clone())), desk: kvasir.delivery.Desk.new(), ticks: if crew.plan.ticks { .Some(ticks_of(who.town)) } else { .None }, number: (try std.num.parse_u64(who.name)).ok() ?? 0, node: crew.name.clone() }))
```

- The journal claims the group before it reads. From then on the database refuses everything from an older term, whatever clocks say.
- Whoever was replaced fails with `Lost`, which has the newer term. Do not start this actor again there. Other groups are not touched.
- `NoTitle` means that an actor without a title wanted to use a shared store.
- A view or a reader with a name that stores in a shared store needs a title as well, the last argument of `View.new` and `Reader.named`.
- `Postgres` and `Shared` exclude each other for the same schema. The data is the same, so you can change from one to the other.

You rarely write a title yourself. [`kvasir.cluster`](../cluster/README.md) decides which program owns what, and hands out the titles.

Each batch asks the database whether the terms still hold. 100 actors that wait for each event store about 60,000 events per second
instead of 100,000.

### A log of several programs

Ask for [the log](#the-events-of-all-actors) in every program. They write it together, and every view and reader gets the events of all
programs in the same order, each once.

- **The log belongs to the store.** As soon as one program has asked for it, all others write it, too, also those that were started without it.
- **Events of the own program arrive at once**, and those of others after a tenth of a second at most, because a journal with a waiting reader
  looks for them so often. `Logging { look_every: … }` changes that.
- **The names in `until` belong to the store as well.** Each program adds its own ones. So while you replace programs, an old one does not
  remove what a new view has not read yet. If a view is gone for good, say so with `Logging { without: ["its name"] }`. Otherwise its events stay for ever.
- **A frozen program holds up nobody**, neither those who store nor those who read.

> [!IMPORTANT]
> Kvasir 0.4 and before cannot do that. If you ask for a log while one of these is running, the journal says `Older`, and nothing changes. Once there is
> a log, PostgreSQL refuses everything that such a program wants to store. So first replace all programs, and then turn on the log, again one after the other.
> You cannot go back to 0.4 after that.

If the store was in use before, the log begins in the middle, and needs [`may_begin_now`](#what-a-log-costs-and-how-long-it-lasts).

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
| `Lost` | Another program has taken over the group of this actor | No, it lives there now |
| `Store(Older)` | A program with Kvasir 0.4 or before uses the store, see [a log of several programs](#a-log-of-several-programs) | When it ends |
| `NoTitle` | See [several programs](#several-programs-in-one-store) | No |
| `Taken` | A second actor has recovered under this name | It would take the name back |
| `Unreadable`, `Gap` | A record does not fit your types, or one is missing | No |
| `Store(Incomplete)`, `NoLog`, `Missing` | See [the log](#what-a-log-costs-and-how-long-it-lasts) | No |
| `Unfit` | `follow` could not use the entry in front of this position | No |
| `TooLarge`, `BadName` | A record has more than 16 MiB, or the name is not allowed | No |

## Whole states

After 1,000 events the whole state is stored and the events before it are removed, in one step. So a recovery reads 1,000 events at
most, and the store does not grow for ever. `Saving { whole_after: 100 }` as the last argument of `Saved.new` changes that. A small number suits small
states, a large one suits large states.

`forget` removes everything that is stored under the name, for example when a customer leaves. The actor starts from the
beginning, and may go on under the same name.

## The events of all actors

How much money is in all piggy banks together? No single actor knows. If the journal keeps a **log**, it stores all events of all
actors once more, in the order in which they became safe. From that, an actor can have a **view**: a state that follows from the
events of all others. [`examples/family.blood`](../examples/family.blood) is a family with three piggy banks, whose parents always
know the sum:

```rust
/// What the parents know: how much each child has.
@derive(Eq, Hash, Show, std.Json) struct Child { name: str, cents: u64 }
@derive(Eq, Hash, Show, std.Json) struct Savings { children: Vec<Child> = [] }

/// The only place where it changes. Every event of every child comes by here once.
impl kvasir.persist.Follows for Savings {
    fn follow(mut s: Self, e: kvasir.persist.Entry) fails { kvasir.persist.Unfit } {
        let i = s.place_of(e.name)
        if e.body is .None {
            // The child has forgotten everything.
            s.children[i].cents = 0
            return
        }
        match e.read<Event>()? {
            .PaidIn { cents } => s.children[i].cents += cents
            .Emptied => s.children[i].cents = 0
        }
    }
}
```

`follow` only calculates, like `apply`. It gets every event as an `Entry` with the name of the actor and the number of the event, and
`read` turns it into your type. Look at the name first if your actors have different kinds of events. Skip what you do not need.

The view is a part of the state of its actor:

```rust
/// Tells the family how much there is, whenever that has changed.
@derive(Eq, Hash, Show)
struct Parents { view: kvasir.persist.View<Savings, Msg>, family: kvasir.actor.Ref<Msg>, told: u64 }

fn Parents.handle(mut p: Parents, move e: kvasir.actor.Event<Msg, kvasir.persist.SaveError>, c: kvasir.actor.Context<Actor, Msg, kvasir.persist.SaveError>) -> Result<kvasir.actor.Next, kvasir.persist.SaveError> needs { std.sys.Clock } {
    match move e {
        .Answered { ask, msg: .Saved(t) } => { let _ = p.view.heard(ask, move t) }
        .Unanswered { ask } => { let _ = p.view.missed(ask) }
        _ => {}
    }
    let now = p.view.state().total()
    if p.view.is_current() && now != p.told { p.told = now; let _ = c.tell(p.family, Msg.Together(now)) }
    p.view.flow(c)
}
```

Ask the journal for a log, and give the view a name that no other actor has:

```rust
    let journal: Result<kvasir.actor.Ref<kvasir.persist.Call<Msg>>, kvasir.actor.SpawnRefused<Actor>> = c.spawn(Actor.Journal(kvasir.persist.Journal.new<Msg>().logged()))
    let .Ok(j) = journal else { return .None }
    let view = kvasir.persist.View.new(1, "savings", j, Savings {})
```

- **Every event counts exactly once**, whatever fails. The state is stored together with its position after every 10,000 entries,
  and after a restart the view reads on from there.
- **It is up to date right after the confirmation**, not after a pause. The journal tells it at once, and nobody asks again and
  again. `is_current` says whether the view has everything that was stored when it last heard from the journal.
- **A new view begins with the first event** of the log, so you can add one years later.
  `Viewing { from: kvasir.persist.Position.now() }` begins with what comes next.
- **A slow view holds up nobody.** It gets the next events when it has finished with the last ones.

### Doing something for each event

If each event should have an effect outside, such as an e-mail, use a `Reader` instead of a `View`. `next` gives you one entry after
the other, and `flow` asks for more:

```rust
    while goes && move p.reader.next() is .Some(x) {
        p.sent.push((x.position.number, x.name.clone(), x.number))
        if p.marks { p.reader.done(x.position) }
```

`Reader.named(key, name, journal)` goes on after the last `done` when it starts again.

> [!IMPORTANT]
> After a crash, the last effects can happen a second time, because nobody knows whether the e-mail was sent. None is left out.
> `position.number` is the same each time, so the receiver can recognise it. If the receiver is a database, store the position
> there in the same transaction, and begin with `Reader.new(key, journal, position)`. Then it happens exactly once.

### What a log costs, and how long it lasts

Every event is stored twice, so the store grows about twice as fast, and storing is 5 to 10% slower. Without a log, nothing changes.

The log is kept for ever, unless you name everybody who needs it. Then the journal removes what all of them have read:

```rust
    let rules = Logging { until: ["fast", "slow"] }
```

A name in this list that never reads keeps everything. `journal.behind()` says how far each one is. A reader that comes too late
gets `Missing`, and never goes on with a gap.

> [!CAUTION]
> When an actor calls `forget`, the log says so, and views get an `Entry` without a `body`. **Its old events stay in the log** until
> they are removed. If you have to delete personal data, name your readers in `until`, or do not keep a log. The last record
> always stays until the next event comes.

If you turn on the log for a store that is in use already, the older events are not in it. The journal then fails with `Incomplete`,
and does the same if the log was turned off for a while. `Logging { may_begin_now: true }` says that this is fine. Views that
existed before get `Missing`, because they have missed something. Give them a new name.

## Changing your types

What is stored outlives your program, also its next version. The JSON of the older one has to fit:

- A new field needs a default value or an `Option`.
- A field that you remove is ignored.
- A new event is fine. Do not remove or rename one as long as it is stored somewhere.
- `apply` may change. The next recovery then calculates the state in the new way, but only from the last whole state on.

If something does not fit, the actor fails with `Unreadable` and the number of the record. Nothing is lost by that.

**An older program loses what it does not know.** It reads a state with a new field without complaining, and stores it again without the field. That matters if you go back to the version before, and while
several versions work [in one cluster](../cluster/README.md#updating).

`Samples` finds out both in a test, without the old types. They are lines of JSON that the version before has stored, and belong into your repository:

```rust
    let paid = kvasir.persist.Samples.read(PAID_THEN)
    let got = kvasir.persist.Samples.read(GOT_THEN)
    assert paid.misfits<PurseEvent>() == [] && got.misfits<PaidIn>() == []
    assert paid.loses(PurseEvent.Paid(Pay { cents: 7 })) == [] && paid.loses(PurseEvent.Paid(Pay { cents: 7, fee: 1 })) == ["Paid.0.fee"]
```

- `misfits` names every sample that the type of today cannot read, and every field that it forgets.
- `loses` names what the earlier version would lose if it read this value. It knows only the samples, so they should have every field and every kind of event once. If one is missing, it complains too often, and never too rarely.
- `Samples.add` collects them: it takes a value only if it has something new, and `Samples.text` is for the file.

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

With a log, on a day on which the same machine was slower:

| | Files | PostgreSQL | SQLite |
|---|---|---|---|
| 1,000 actors that wait, without a log | 0.33 | 0.12 | 0.099 |
| With a log | 0.32 | 0.12 | 0.090 |
| With a log and a view | 0.31 | 0.11 | 0.086 |
| A view reads history | 5.1 to 5.3 | 3.4 to 3.6 | 3.9 to 4.0 |

With `Shared`, where every batch checks its terms, on the same kind of machine. The programs and PostgreSQL share its 4 cores:

| | 1 program | 3 programs together |
|---|---|---|
| 1,000 actors in each that wait, without a log | 0.16 | 0.36 to 0.41 |
| With a log | 0.14 to 0.15 | 0.34 to 0.37 |
| With a log and a view in one of them | 0.11 to 0.13 | 0.27 to 0.33 |

An event of another program is in the view after 51 ms on average. One actor alone that waits for each event notices the log more: 0.7 to 0.8 ms instead
of 0.45 ms for each, because a batch with a log needs two commits, and only the second one waits for the disk.

In one program, a view knows an event 3 to 7 microseconds after the actor that has stored it. While a view reads a long history, the others store at
60 to 90% of their usual speed, because one actor does both.

The journal needs 56 bytes for each name that was in use since the start, and nothing for each event.
[`persist_bench`](../persist_bench/main.blood) is the program.

## Limits

- A name has 1 to 1,000 bytes, no zero byte, and does not begin with the byte 1. A record has 16 MiB at most.
- Two actors with the same name take it away from each other. Only the last one can store, so nothing gets mixed up.
- A state and an event cannot own anything, such as a connection.
- Two actors do not store together. If money goes from one account to another, there are two events, and a message connects them.
  With [reliable delivery](../delivery/README.md) it arrives exactly once, also if everything is killed in between.
- An event may be 8 KiB smaller if there is a log. There is one log for each store, and it has only one order, also for several programs.
- The log of several programs can only be turned on, and not off again.
- A view can be a moment behind. If you ask it right after a confirmation, it may not have heard of it yet.
- There is no way yet to move from one store to another.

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

Write a `layer` for `kvasir.persist.Store`, the way [`Memory`](shelf.blood) does. It has four functions: `append` stores a batch, all of it or
nothing, and returns when it is safe. `read` returns records in their order. `reopen` opens the store, or opens it again after a
failure. `shares` says whether several programs can have it open. Such a store also gives out the next number of a
name, for `Next` in a batch, and that has to become visible in order. [`store.blood`](store.blood) says exactly what each one promises.

A batch can also claim a term or rely on one. `groups_in(changes)` lists the records that your store has to look up for that, and
`claims(changes, latest)` turns the batch into ordinary changes, or says that it has to fail with `Outdated`.

Then check it. `check_store` plays random courses and answers with what is wrong, or with `None`:

```rust
test "check: the store in memory is one" (seed: u64) { assert provide { Memory } { check_store(seed) } == .None }
```

`Trial` does the same in several lives, so that you can let your disk or your connection fail in between.
[The tests of SQLite](../persist_sqlite/sqlite_tests.blood) show how.
