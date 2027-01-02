# kvasir.cluster

Several programs that work as one, also on different machines. This is the guide. The [design](../openspec/changes/archive/2026-12-31-cluster/design.md)
explains why it is built this way. You should know [actors](../actor/README.md) and [messages between programs](../remote/README.md#messages) first.

[What holds](#what-holds) · [Try it](#try-it) · [Add it](#add-it) · [Messages](#messages) · [Joining](#joining) · [Starting actors](#starting-actors) ·
[Telling and asking](#telling-and-asking) · [Topics](#topics) · [Rest](#rest) · [Always there](#always-there) · [Actors that store](#actors-that-store) · [Leaving](#leaving) · [News](#news) ·
[How many programs](#how-many-programs) · [When something fails](#when-something-fails) · [Founding anew](#founding-anew) · [How fast](#how-fast) · [Settings](#settings) ·
[Testing](#testing) · [Limits](#limits) · [Licenses](#licenses)

An actor of the cluster has a kind and a name, such as account 4711. You send it a message, and do not know where it lives. If it does
not run yet, it is started. If its program is killed, another program starts it again.

- **One actor of each name.** Two programs never let the same account work at the same time, as long as none of them stands still for longer than its lease.
  Even then, the database refuses the one that was replaced.
- **Nobody has to be asked.** The programs agree among themselves with [Raft](https://raft.github.io). There is no server beside them. A common
  database is only needed if actors store.
- **More than half is enough.** With three programs, one can fail, and the others go on.
- **The same code with one program and with ten.** On your own machine it runs without a network and without a database.
- **What nobody needs takes no memory.** An actor that hears nothing for two minutes is put to rest. The next message starts it again.
- **Replacing a program costs a moment.** One that leaves hands its actors over at once. A crash takes 17 seconds until the others are sure.

## What holds

| | In one program | In a cluster |
| --- | --- | --- |
| Order of messages from one actor to another one | Yes | Yes, as long as the receiver does not move |
| A message arrives twice | Never | Never |
| A message is lost in silence | Never | Only if a program crashes, with everything in its mailboxes. What was on its way comes back as `Unknown` |
| A question has exactly one outcome | Yes | Yes |
| What was stored is there after a crash | Yes | Yes, in whichever program the actor goes on |
| Every message counts exactly once | With [reliable delivery](../delivery/README.md) | With reliable delivery, through any number of crashes and moves |
| A message in a [topic](#topics) | Once for every subscriber that has room | At most once, and in order from each publisher. Lost in silence if a program or a connection fails |
| Two actors with one name | Never | Never, unless a program stood still for longer than its lease. When it wakes up it can answer from memory for a moment, but it cannot store anything |

> [!IMPORTANT]
> `tell` is for things that may get lost, as always between programs. A payment belongs into [reliable delivery](../delivery/README.md). Its
> outbox finds an account by itself wherever that lives.

## Try it

[`examples/market.blood`](../examples/market.blood) has shops that pay into accounts all the time. All code of this guide comes from there. With a PostgreSQL server, start
these in three terminals, in any order:

```sh
export MARKET_STORE='postgres://postgres:secret@localhost/market'
blood run kvasir.examples.market.main -- n1
blood run kvasir.examples.market.main -- n2
blood run kvasir.examples.market.main -- n3
```

Kill one, wait, and start it again. This one joins, asks all accounts what they have, and leaves:

```sh
blood run kvasir.examples.market.main -- look
```

And this is the same program alone, with files instead of a database:

```sh
blood run kvasir.examples.market.main -- alone
```

## Add it

```rust
Package {
    name: "my.app"
    deps: [
        Dep { name: "kvasir.actor", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "actor" }, caps: [.Clock, .Scheduler] },
        Dep { name: "kvasir.remote", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "remote" }, caps: [.Clock, .Net, .Random, .Scheduler] },
        Dep { name: "kvasir.persist", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "persist" }, caps: [.Clock, .Scheduler] },
        Dep { name: "kvasir.cluster", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "cluster" }, caps: [.Clock, .Net, .Random, .Scheduler] },
        Dep { name: "kvasir.cluster.files", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "cluster_files" }, caps: [.Clock, .Fs, .Net, .Random, .Scheduler] },
        Dep { name: "proto", source: .Blood },
    ]
    caps: [.Scheduler, .Clock, .Fs, .Net, .Random, .Stdio]
}
```

## Messages

What an actor of the cluster is told and what it answers must be able to travel, so both need [`Wire`](../remote/README.md#messages), also if the actor
lives in the same program today. The messages of your application get a variant for the parts of the cluster, one for links, one that
asks an actor to end, and one for each kind of actor:

```rust
enum Msg {
    /// For an account, from anywhere in the cluster, and what it answers.
    Told(kvasir.remote.Mail<ToBook, FromBook>), Heard(FromBook),
    /// From the topic.
    Ticks(Tick),
    /// For shops and accounts: nobody needs you, or you have to move.
    Rest,
    /// The cluster has a higher level now.
    Level(u64),
    /// For the first actor.
    News(kvasir.cluster.News), Leave,
    Town(kvasir.cluster.Say<Msg>), Link(kvasir.remote.Word<Msg>),
    Store(kvasir.persist.Call<Msg>), Stored(kvasir.persist.Told<Msg>),
}
```

`Settles` says which is which. `mail` has one line for each kind of actor in the cluster:

```rust
impl kvasir.cluster.Settles for Msg {
    fn settle(move s: kvasir.cluster.Say<Self>) -> Self { .Town(move s) }
    fn unsettle(move m: Self) -> Option<kvasir.cluster.Say<Self>> { match move m { .Town(s) => .Some(move s), _ => .None } }
    fn rest() -> Self { .Rest }
    fn level(level: u64) -> Option<Self> { .Some(.Level(level)) }
    fn mail(m: Self, mut docket: kvasir.remote.Docket) { if m is .Told(x) { x.fill(mut docket) } }
}
```

`Takes` makes a message of your application from one for this kind:

```rust
impl kvasir.cluster.Takes<ToBook, FromBook> for Msg { fn take(move m: kvasir.remote.Mail<ToBook, FromBook>) -> Self { .Told(move m) } }
```

`Carries` is the one of links. What belongs to the cluster itself comes first, and everything else has the kind of the actor as its name:

```rust
impl kvasir.remote.Carries for Msg {
    fn carry(move w: kvasir.remote.Word<Self>) -> Self { .Link(move w) }
    fn open(move m: Self) -> Option<kvasir.remote.Word<Self>> { match move m { .Link(w) => .Some(move w), _ => .None } }
    fn read(name: str, body: [u8], reply: Option<kvasir.actor.Reply<kvasir.remote.Raw>>) -> Option<Self> {
        let ours: Option<kvasir.cluster.Say<Msg>> = kvasir.cluster.mail(name, body, if reply is .Some(r) { .Some(r.clone()) } else { .None })
        if move ours is .Some(s) { return .Some(.Town(move s)) }
        if name == "tick" { let t: Option<Tick> = kvasir.remote.Wire.read(body); return match move t { .Some(x) => .Some(.Ticks(move x)), .None => .None } }
        if name != "account" && name != TURNOVER.0 { return .None }
        let m: Option<kvasir.remote.Mail<ToBook, FromBook>> = kvasir.remote.mail(body, reply)
        match move m { .Some(x) => .Some(.Told(move x)), .None => .None }
    }
}
```

The message type must stay small, because it is copied for every message. Put large things into a `Box`. The same is true for the type of your actors:
its largest variant counts. Derive only `Show` for a type that has a `Part` in it, because `Eq` and `Hash` are too much for the compiler there.

## Joining

`join` starts everything that belongs to the cluster, as children of the actor that calls it. It answers a `Town`, with which you find others:

```rust
            let town = kvasir.cluster.join(c, n.settings, n.way, { move p: kvasir.cluster.Part<Msg> => part_of(move p, crew) })
```

`Settings` says who this node is, and names the first voters, the **founders**. These are the same on every node, also on one that joins later:

```rust
        kvasir.cluster.Settings { node: name.clone(), at: if name == "look" { "" } else { at.clone() }, key: kvasir.remote.Key.new(key), founders, owns: name != "look", lease, always, levels }
```

`at` is the address that the others call, and `founders` has one for each of them. An address can be a name, such as `market-0.market:7700`. Then a node can come back at
another place, and the others find it. Without an `at`, nobody can call this node, and it calls the others.

A cluster is founded once, when **all** founders are there. After that more than half of them are enough. As long as somebody is missing, the news
says who. A node that is its own only founder begins at once: `Settings.alone("n1")`.

You give each part a state of its own, and hand over its events:

```rust
        .Part { part, crew } => {
            let p = move part
            let next = p.handle(move e, c, { move q: kvasir.cluster.Part<Msg> => part_of(move q, crew) }, { who: kvasir.cluster.Called<Msg> => hire(who, crew) }, { w: Wrong => if w is .Save(.Lost { term }) { .Some(term) } else { .None } })
            while p.next() is .Some(news) { let _ = c.tell(crew.node, Msg.News(news)) }
            a = .Part { part: move p, crew }
            match next { .Ok(n) => .Ok(n), .Err(t) => .Err(.Town(t)) }
        }
```

The network belongs around everything, as for [links](../remote/README.md#opening-a-link), and in addition the **notebook** of this node, a folder in
which it keeps what it must not forget. Each node needs its own:

```rust
    let end = provide { std.tasks.PoolTasks, kvasir.remote.Switch, kvasir.remote.Sockets, kvasir.cluster.files.Folder(std.sys.Env.var("MARKET_NOTES") ?? "market_$name") } {
```

A node that is no founder and may forget everything can use `kvasir.cluster.NoNotebook`. It never votes.

Each node needs `kvasir.cluster.actors_for(slots, nodes)` actors for the cluster itself, in addition to yours:

```rust
    let actors = kvasir.cluster.actors_for(first.settings.slots, 8) + 2 * first.plan.shops + 8
```

## Starting actors

The second closure of `Part.handle` is asked for the state of a new actor, and answers `None` if there is nobody of this name. Then the message
comes back with `NoSuchName`. `who.town` finds others, and `who.title` is for actors that store:

```rust
fn hire(who: kvasir.cluster.Called<Msg>, crew: Crew) -> Option<Actor> {
    let name = "${who.kind}/${who.name}"
    match who.kind {
        "shop" => .Some(.Shop(Shop { saved: kvasir.persist.Saved.new(STORE, name, crew.journal.narrow(), Purse { out: kvasir.delivery.Outbox.new() }, kvasir.persist.Saving {}, .Some(who.title.clone())), post: kvasir.delivery.Post.new(POST, name), account: who.town.find("account", who.name), plan: crew.plan, level: who.level }))
        "account" => .Some(.Account(Account { saved: kvasir.persist.Saved.new(STORE, name, crew.journal.narrow(), Book { seen: kvasir.delivery.Inbox.new() }, kvasir.persist.Saving {}, .Some(who.title.clone())), desk: kvasir.delivery.Desk.new(), ticks: if crew.plan.ticks { .Some(ticks_of(who.town)) } else { .None }, number: (try std.num.parse_u64(who.name)).ok() ?? 0, node: crew.name.clone() }))
        "turnover" => .Some(.Turnover(Turnover { view: kvasir.persist.View.new(STORE, name, crew.journal.narrow(), Sum {}, kvasir.persist.Viewing { store_after: 1000 }, .Some(who.title.clone())) }))
        _ => .None
    }
}
```

**If an actor fails**, your `decide` says what follows, as always, and its neighbours do not notice it. If it ends, the next message starts it again. The parts
of the cluster should always be started again:

```rust
/// A shop or an account that has lost its slot must not begin again here. The cluster starts it where it belongs.
fn decide(a: Actor, f: Wrong, past: kvasir.actor.Past) -> kvasir.actor.Directive {
    if f is .Post(_) | .Save(.Lost { .. }) { return .Stop }
    kvasir.actor.Backoff.new(std.time.millis(10), std.time.seconds(1), if a is .Part { .. } | .Journal(_) { kvasir.actor.Tries(1000) } else { kvasir.actor.Tries(8) }).next(past)
}
```

`renew` calls `part.renewed()`, and `finish` calls `part.finish()`. The other nodes do not notice that a part has failed.

## Telling and asking

`find` answers a `Someone`. It can be copied and put into messages, and stays right when the actor moves:

```rust
        let account: kvasir.cluster.Someone<ToBook, FromBook, Msg> = t.find("account", "$i")
        if account.ask(c, std.time.seconds(5), ToBook.HowMuch) is .Ok(ask) { n.asked.push((ask, i)) }
```

`tell` and `ask` do what they do for a [`Far`](../remote/README.md#telling-and-asking): the answer comes as `.Answered`, and `Word.answer` reads it. If that has nothing,
`Word.returned` says why, and then the question was certainly not processed. `.Unanswered` means that nobody knows.

- If nobody owns the actor at the moment, messages wait for up to a minute, and at most 1,000 for each part of the names. More of them come back with `Full`, and those that
  have waited too long with `Moved`. Neither was processed, so you can send them again.
- A message that was told and did not arrive is the news `Back`, with its reason and its kind and name. `Unknown` means that it may have arrived all the same.
- With `kvasir.delivery`, hand `ask` to the outbox, as the [shop](../examples/market.blood) does.

## Topics

Sometimes the sender does not know who wants to hear something: prices, a balance on a screen, a setting that has changed. Then somebody **publishes** it in a topic,
and everybody who has **subscribed** gets it, in all programs. This is publish/subscribe.

> [!IMPORTANT]
> A topic has no memory. Whoever subscribes later, is moving at the moment or is cut off has missed it, and nobody is told. That is right for news that the next one replaces. Payments belong into
> [reliable delivery](../delivery/README.md), and if somebody has to see everything that has ever happened, that is a [view](#views-over-everybody).

A topic has a kind and a name, like an actor, and need not be created. In the market every account says there what it has, with a message that has [`Wire`](../remote/README.md#messages):

```rust
fn ticks_of(town: kvasir.cluster.Town<Msg>) -> kvasir.cluster.Topic<Tick, Msg> { town.topic("tick", "all") }
```

```rust
        if b.shown is .Some(x) { if x != cents { let _ = t.publish(c, Tick { account: b.number, cents, from: b.node.clone() }) } }
```

Somebody who wants to hear it subscribes when it starts. It stays subscribed until it ends, also if it fails and is started again, or if the connection to others breaks. `unsubscribe` ends that earlier:

```rust
        .Started => if !t.ticks.subscribe(c) { return .Err(.Full) }
```

The messages come as what `Carries.read` makes of them. It gets the kind of the topic as the name, so a topic and an actor cannot have the same kind:

```rust
        if name == "tick" { let t: Option<Tick> = kvasir.remote.Wire.read(body); return match move t { .Some(x) => .Some(.Ticks(move x)), .None => .None } }
```

```rust
        .Message(.Ticks(x)) => std.sys.Stdio.eprintln("${t.node}: tick, account ${x.account} has ${x.cents} cents on ${x.from}")
```

To see it, start the programs of [Try it](#try-it) with `MARKET_TICKER=1`.

- **At most once, and in order.** What one actor publishes in one topic arrives in that order at each subscriber. Two subscribers can see the messages of two publishers in a different order.
- **Nobody waits for a slow one.** If the mailbox of a subscriber is full, it misses the message, and the others get it. The news `Missed` says how many, at most once in a second for each topic. If too much is going on,
  `publish` gives the message back, as `tell` does.
- **One message for each program.** A thousand subscribers in another program cost one message over the network. Programs in which nobody listens get nothing.
- **A moment until all know.** What is published in the same program right after `subscribe` arrives. Another program hears of the first subscriber of a topic with the next message, usually in less than a millisecond, and
  until then sends nothing.
- A message can have 99,000 bytes together with its topic.

Programs with Kvasir 0.4 know no topics. They can stay in the cluster while you [replace one after the other](#updating), and the new ones hear each other meanwhile.

## Rest

If an actor hears nothing for `rest_after`, or if it has to move, it gets the message that `Settles.rest` answers. **Nothing follows behind it.** The actor
finishes what it has begun, waits until everything is stored, and ends. What arrives meanwhile is kept, and starts it again:

```rust
    .Ok(if b.rests && !b.saved.is_busy() { .Stop } else { next })
```

Messages count here, but timers and answers do not. If an actor works by itself, let it ignore the message until it has finished, or name it in `always`. After 30 seconds
an actor that has to move is ended all the same.

## Always there

Actors in `Settings.always` run without a message, each exactly once in the cluster. If their program fails, they start in another one. That is right for somebody who writes the invoices, or
who wakes others up at a certain time:

```rust
    for i in 0..plan.shops { always.push(("shop", "$i")) }
```

## Actors that store

All programs need the same database, with [`kvasir.persist.postgres.Shared`](../persist/README.md#several-programs-in-one-store) instead of `Postgres`. A single one can use
any store. Give the title of `who` to `Saved.new`, and that is all. Then the database knows who the latest owner is, and refuses everybody else.

Two things are for an actor that was replaced. The third closure of `Part.handle` tells the cluster the newer term, and `decide` stops the actor instead of starting it again. Both
are in the code above, with `SaveError.Lost`.

> [!WARNING]
> If your PostgreSQL has a [standby](https://www.postgresql.org/docs/16/high-availability.html) that takes over when the first one fails, it has to replicate synchronously. One that has
> missed the last seconds has also missed who was replaced, and would let an old owner store again.

## Leaving

Ask for it before the program ends. Then others go on at once, and not only after the lease:

```rust
        .Message(.Leave) => if n.town is .Some(t) { let _ = t.leave(c) }
```

The actors finish, their part of the names goes to others, and the news `Left` says when the program can end. That takes half a second at least, and usually one or two. The last node of a cluster needs
10 seconds, because nobody can take anything over.

For Ctrl-C and for `SIGTERM`, open the signals **at the very beginning** of `main`. A thread that exists before that would be ended by the signal:

```rust
    // Before anything else, because a thread that is there already would be ended by the signal.
    let signals = match try std.sys.Signals.open([.Int, .Term]) { .Ok(w) => move w, .Err(e) => { std.sys.Stdio.eprintln("cannot wait for signals: $e"); return 1 } }
```

## Updating

To put a new version in place, end one node in an orderly way, start the new one, and go on with the next one **when it has said `Calm`**. Then every voter is there again and knows everything, every slot has
its owner, and nothing is about to move. In our check with a lease of 3 seconds that took about 3 seconds for each node. `Joined` alone is too early: if you end the next founder then, two of three can be missing for a moment.

Meanwhile old and new programs work side by side. Most versions need nothing else. But if the new one stores or sends something that the old one does not know, somebody has to say from when on that is allowed. An old
program does not complain about a field that it does not know. It drops it, and the field is gone as soon as it stores the actor again.

For that, the cluster has a **level**. Raise `newest` when your program begins to write something in a new way:

```rust
    let levels = kvasir.cluster.Levels { oldest: 1, newest: 2, hold: number("MARKET_HOLD", 0) }
```

The level is the smallest `newest` of all members and all voters. So it stays at 1 until the last old program is gone, and then rises by itself. It never falls. An actor knows it from `Called.level` when it starts, and gets the message that
`Settles.level` names when it rises. The rule is: **read everything you can, and write in the way of the level.**

```rust
        if s.due && !s.rests && s.saved.state().made < s.plan.payments && s.saved.state().out.has_room() { s.saved.save(.Paid(Pay { cents: 1, fee: if s.level >= 2 { 1 } else { 0 } })) }
```

- An actor never finds something stored that is above its own level, also if its node crashes in the middle of it.
- A program that is too old for the level is refused, and the news says `TooOld`. It starts no actors and does not vote.
- A program that has dropped an old way of writing raises `oldest`. It joins when the level is high enough, and says `TooNew` until then.
- If the level does not rise, `LevelWaitsFor` names those it waits for. A voter that has crashed is one of them. Start it with the new program, or let another node with a notebook take its place.
- A message that does not wait for the level is safe if the receiver may miss the field. Protobuf keeps old and new ones [readable](../remote/README.md#messages).

**A way back.** With `hold: 1` the program counts as level 1, although it can do more. So you can go back to the old version, one node after the other. When you are content, call `Town.release` on each node, or start them without `hold`.
After that there is no way back.

**Test it** with [samples](../persist/README.md#changing-your-types) of what the old version has stored. [`checks/roll.py`](../checks/roll.py) replaces real programs of the last release by those of today, back again and forward for good, and kills some of them. In the
end no payment and no fee is missing. When the shops paid the fee without waiting for the level, 262 of 3,239 fees were lost.

**Kvasir itself** may be updated in the same way from one released version to the next one. Nodes with 0.1 or 0.2 count as level 1. While one of them leads, nobody knows whether a voter is silent, so `Calm` only means that everything has its place. Wait a few seconds more then.

How to do all this with Kubernetes is under [Running it](../docs/guide/running.md#with-kubernetes).

## News

`Part.next` answers what has happened. These are the most important ones:

| | |
| --- | --- |
| `WaitsFor`, `Differs` | The cluster is not founded yet, because these founders are missing or have other settings |
| `Joined` | This node belongs to the cluster now |
| `Refused` | It cannot join. `NameTaken` can mean that its last run crashed a moment ago, and then it goes away by itself. `OtherSlots` does not |
| `Calm` | Everybody is there, and nothing is about to move. The [next node can be replaced](#updating). It comes again whenever that was not so in between |
| `Level`, `LevelWaitsFor` | The cluster has this [level](#updating) now, or it cannot rise because of these |
| `TooOld`, `TooNew`, `Refuses` | This program does not fit the level of the cluster, or this node has refused such a one |
| `Lost` | It was cut off for too long, and all of its actors have been ended. It joins again by itself |
| `In`, `Out`, `Leads` | Somebody else has joined, has left or failed, or leads now |
| `CannotReach`, `Reaches` | There is no connection to another member, although both belong to the cluster |
| `Mute` | This node does not vote any more, because its notebook is damaged or cannot be written |
| `OldStore` | The store knows newer owners than this cluster. See [founding anew](#founding-anew) |
| `Back` | A message did not reach its actor |
| `Missed` | Subscribers of a [topic](#topics) had no room, or too much waits for another program |

`Town.look` asks for the whole picture, and `kvasir.cluster.map_of` reads the answer: who belongs to the cluster, who votes, who leads, who owns which part, which level holds and whether everything is calm.

## How many programs

| Founders | Can fail | |
| --- | --- | --- |
| 1 | None | Your own machine. Others can join, but depend on this one |
| **3** | 1 | The right choice nearly always |
| 5 | 2 | If one may fail while you are replacing another one |

- Put each founder on a machine of its own. If all are on one, they fail together.
- **With two machines**, start a third program somewhere that only votes, with `owns: false`. It needs a network and a folder, and hardly any work.
- More nodes can join at any time, and take their share. They do not make agreeing slower, because only the voters vote.
- If a voter fails for good, a member with a notebook takes its place. So with a fourth node, a second failure later is no problem either.

## When something fails

| | What happens |
| --- | --- |
| A program is killed | After its lease of 15 seconds others take over its actors. All in all about 17 seconds, or 20 if it was the leader. Its messages wait meanwhile |
| It comes back at once | Its actors start again, with new terms |
| It is cut off | After 10 seconds without an answer it ends its actors by itself, 5 seconds before others start them |
| It stands still, and wakes up | It ends its actors as soon as it looks at the clock. Until then it can answer from memory, but the database refuses what it stores |
| Half of the voters or more are gone | After 10 seconds all actors of the cluster end. They can be reached again when enough voters are back |
| The network is away for less than 5 seconds | Nothing ends |
| Two nodes cannot see each other, but the others can | Both go on, and the news says `CannotReach`. Messages between these two come back |
| The database is away | The actors that store wait. The cluster itself does not need it |
| A voter has lost its folder | It joins as a new one, and gets everything from the others |
| The folder is full or broken | The voter falls silent and says `Mute`, and the others go on |

A shorter `lease` finds a failure earlier. But a program that only stands still for a moment is then taken for dead more often.

An answer that has to be right must not come from memory only. Let it wait [until everything before it is stored](../persist/README.md), and then an actor that was
replaced cannot give a wrong one.

## Founding anew

If more than half of the voters have lost their folders, nobody knows any more what was agreed on, and the cluster stands still. No program may decide what to do then, but you can:

1. End **all** programs of the cluster, and make sure that none is left.
2. Delete the folders of all of them.
3. Start all founders, and then the others.

Actors that store lose nothing. The new cluster begins with small terms and the database knows greater ones, so the news says `OldStore` for a while, and the cluster takes greater terms by itself.

> [!CAUTION]
> If you see `OldStore` and have not founded anything anew, then a second cluster uses the same database. End it, or give it a schema of its own.

The same steps change the number of `slots` or the names of the founders. There, end the programs in an orderly way.

## How fast

On one machine with 4 virtual Xeon cores at 2.1 GHz, with programs that share these cores:

| | |
| --- | --- |
| Messages by name in one program, 4 workers | 7.4 million per second. With a `Ref` it is 17 to 21 million |
| Messages to another program, 2 workers each | 2.3 to 3.0 million per second if many are on their way. They travel together then, and one that is alone leaves at once |
| A question to another program | 0.1 ms |
| A topic with one subscriber, in one program | 0.8 million messages per second |
| With 1,000 subscribers, in one program or in another one | 3.0 to 4.6 million deliveries per second, and 5 to 6 million |
| Starting an actor with its first message | 1.4 µs |
| Three voters agree on something, and an actor begins with it | 0.7 ms, and 5.3 ms at worst |
| A second program joins and takes 500 of 1,000 actors | No question waited longer than 37 ms |
| 100 actors that store in `Shared` | About 60,000 events per second. With `Postgres` it is 100,000 |
| A cluster without work | 0.4% of a core for each program, and nothing is written to a disk |
| Memory of a subscriber | 3.3 KB, nearly all of it because it is [watched](../actor/README.md#watching). Each topic takes 80 bytes in every other program |
| Memory | About 120 bytes for each actor in addition to its own, and half a megabyte for each other program |

[`cluster_bench`](../cluster_bench/main.blood) is the program, and `checks/pace.py` runs it. If two actors in one program exchange very many messages, let one send the other its `Ref`. That is faster, but holds only until
the actor ends. Why messages to other programs
travel together is in the [design](../openspec/changes/archive/2026-12-31-cluster-parcels/design.md).

## Settings

| | | Unless you say otherwise |
| --- | --- | --- |
| `slots` | Into how many parts the names are divided. Only whole parts move. The same everywhere | 256 |
| `lease` | How long the others wait before they take over. The one of the founders counts | 15 s |
| `owns` | Whether actors live on this node | Yes |
| `rest_after` | Without a message for so long, an actor is put to rest. 0 for never | 2 minutes |
| `end_within` | How long an actor can take to end if it has to move | 30 s |
| `wait_for`, `most_waiting` | How long messages wait for an owner, and how many for each slot | 1 minute, 1,000 |
| `lanes` | Connections between two nodes. The same everywhere | 2 |
| `levels` | Which [levels](#updating) this program understands | 1 |

## Views over everybody

What do all accounts have together, in whatever program they live? A [view](../persist/README.md#the-events-of-all-actors) follows their events. In a cluster
it is an actor like any other: name it in `always`, give it the title that it is hired with, as `turnover` above, and ask for a log in every program:

```rust
fn log_of_all() -> kvasir.persist.Logging { kvasir.persist.Logging { until: ["${TURNOVER.0}/${TURNOVER.1}"], may_begin_now: true } }
```

If its program is killed, the view goes on in another one, and every event still counts once. It is there as soon as the slot of the view has a new
owner, and then it reads on from the state that was stored last. The others do not wait for it meanwhile.

If you update a cluster from Kvasir 0.4, [replace all programs first](../persist/README.md#a-log-of-several-programs), and then turn on the log, again one program after the other.

## Testing

A whole cluster fits into one [rehearsal](../actor/README.md#testing), without threads, network, disk or database, and the time is yours. An actor called `Hub` connects the nodes, with
`Way.Hub` instead of `Way.Net`, and `note: .Some([])` keeps the notebook in memory:

```rust
    let settings = kvasir.cluster.Settings { node: "n${i + 1}", key: kvasir.remote.Key.new("only for this test"), founders: [("n1", ""), ("n2", ""), ("n3", "")], slots: 8, always, note: .Some([]), levels }
    f.nodes[i] = .Some(f.r.start(Actor.Node(Node { settings: move settings, way: .Hub { hub: f.hub }, plan: f.plan, logs: f.logs })))
```

To kill a program, stop its first actor. [`examples/market_tests.blood`](../examples/market_tests.blood) kills three programs one after the other, and in the end each account has every payment once, and so has the view.
[`checks/town.py`](../checks/town.py) does the same to four real programs with a real PostgreSQL.

## Limits

- **The encryption is unaudited**, as with [links](../remote/README.md#which-networks-are-safe-enough). Everybody who has the key belongs to the cluster, and changing it needs a full stop.
- The list of the founders stays the same, and so does the name or the address of each of them. Behind a name, a founder can [move](#joining).
- **A cluster needs a majority.** Two halves that both go on would be the mistake that this package is there to prevent.
- All topics of one program go through one actor there. More than 0.8 million messages per second need more programs.
- One very busy actor is as fast as one actor. Nothing divides it.
- An actor stays where it is if it has much to do. Each node gets the same number of slots, and not the same amount of work.
- One view is one actor, and the whole cluster has one log. About how many events that is, is in the guide of [`kvasir.persist`](../persist/README.md#a-log-of-several-programs).
- An actor that was running is not started again by itself after a crash, but by its next message. Name it in `always` if it has to.
- Every node has a link to every other one. This was tested with up to nine programs on one machine.
- An index out of bounds or an overflow [ends the whole program](../README.md#what-it-will-not-do). For the others that is a crash like any other.

## Licenses

The part that votes is [Blood Pact](https://github.com/thevilledev/blood-pact) 0.2.0, a port of the [Raft of etcd](https://github.com/etcd-io/raft). It gets neither files nor network, and
the compiler checks that. Its [license](https://github.com/thevilledev/blood-pact/blob/v0.2.0/LICENSE), Apache 2.0, wants you to pass on its notice with your program:

```text
Blood Pact
Copyright 2026 The Blood Pact Authors

This product is a port of, and includes test data from, etcd-io/raft
(https://github.com/etcd-io/raft), Copyright The etcd Authors, licensed
under the Apache License, Version 2.0.
```
