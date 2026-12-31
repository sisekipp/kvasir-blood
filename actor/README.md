# kvasir.actor

Actors for [Blood](https://github.com/anomalyco/blood): each one owns a state, takes one message at a time, and ends before
its parent does. This is the guide. The designs of [the core](../openspec/changes/archive/2026-12-29-actor-core/design.md), of
[supervision](../openspec/changes/archive/2026-12-29-supervision/design.md) and of [asking](../openspec/changes/archive/2026-12-29-ask-pattern/design.md) and of
[timers](../openspec/changes/archive/2026-12-29-timers/design.md) explain why it is built this way.

[An actor](#an-actor) · [Several kinds](#several-kinds-of-actors) · [Sending](#sending) · [Life cycle](#life-cycle) ·
[Asking](#asking) · [Timers](#timers) · [Failures](#failures-and-traps) · [Supervision](#supervision) · [Watching](#watching) · [Beside other work](#beside-other-work) · [Limits](#limits) · [Testing](#testing)

## Add it

```rust
Package {
    name: "my.app"
    deps: [Dep { name: "kvasir.actor", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.1.0", path: "actor" }, caps: [.Clock, .Scheduler] }]
    caps: [.Scheduler, .Clock, .Stdio]
}
```

Then run `blood pkg lock`. `caps` is what the package may use at most: threads and a clock, which it gets from your `needs`. It cannot
open a file or a socket, and the compiler checks that.

## An actor

A state, its messages, a function that handles them and, if it can fail, a type for the reason:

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

`run_beside` runs it. It takes three closures for the actors and one for the calling thread, and returns when the first actor,
the root, has ended:

```rust
fn serve(orders: Vec<Msg>) -> kvasir.actor.Outcome<Overdrawn> needs { std.tasks.Tasks, std.sys.Clock } {
    kvasir.actor.run_beside<Account, Msg, Overdrawn>(Account { balance: 0 }, .{ workers: 2 },
        // What the actor does with each event.
        { (mut a: Account, move e: kvasir.actor.Event<Msg, Overdrawn>, _c: kvasir.actor.Context<Account, Msg, Overdrawn>) -> Result<kvasir.actor.Next, Overdrawn> =>
            match e { .Message(m) => try receive(mut a, m), _ => .Ok(.Continue) } },
        // What happens to its state when it has ended.
        { (move _a: Account, _why: kvasir.actor.Exit<Overdrawn>) -> Result<(), Overdrawn> => .Ok(()) },
        // What happens to messages it no longer reads.
        { move _m: Msg => () },
        // What this thread does in the meantime.
        { sys: kvasir.actor.System<Account, Msg, Overdrawn> =>
            let account: kvasir.actor.Ref<Msg> = sys.root()
            for m in orders { let _ = sys.tell(account, m.clone()) }
        })
}
```

`run` does the same without the last closure. The whole program is [`examples/account.blood`](../examples/account.blood):

```sh
$ blood run kvasir.examples.account.main
Exit.Failed { 0: Overdrawn { missing: 20 } }
```

`run` blocks. Nothing goes on in the background once it has returned, and nothing is left behind.

## Several kinds of actors

A system has one type for all states and one for all messages. With several kinds of actors, both are enums:

```rust
enum ShopMsg { Visit { customer: u64, items: Vec<u64> }, Paid(u64) }
enum CartMsg { Add(u64), Pay }

/// All messages and all states of the application. Large and rare ones belong in a `Box`, because
/// every place in the system is as large as the largest variant.
enum Msg { Shop(ShopMsg), Cart(CartMsg) }
enum Actor {
    Shop { earned: u64, open: u64, lost: u64 },
    Cart { shop: kvasir.actor.Ref<ShopMsg>, total: u64 },
}
@derive(Copy, Eq, Show) enum Failure { UnknownItem(u64) }
```

Each kind still has its own message type. `Protocol` says how it fits into `Msg`, once per kind:

```rust
impl kvasir.actor.Protocol<Msg> for ShopMsg { fn wrap(move m: Self) -> Msg { .Shop(move m) } }
impl kvasir.actor.Protocol<Msg> for CartMsg { fn wrap(move m: Self) -> Msg { .Cart(move m) } }
```

An actor starts children with `c.spawn`. The `Ref<CartMsg>` it gets back takes a `CartMsg` and nothing else:

```rust
fn visit(c: kvasir.actor.Context<Actor, Msg, Failure>, items: Vec<u64>) -> bool {
    let opened: Result<kvasir.actor.Ref<CartMsg>, kvasir.actor.SpawnRefused<Actor>> = c.spawn(Actor.Cart { shop: c.self_ref(), total: 0 })
    let .Ok(cart) = opened else { return false }
    for i in items { let _ = c.tell(cart, CartMsg.Add(i)) }
    let _ = c.tell(cart, CartMsg.Pay)
    true
}
```

A `Ref` is a small value. Copy it, put it into messages, keep it: it does not keep its actor alive, and it never reaches
another actor that took the same place later. An address for all messages can be made narrower: `r.narrow()` is the same actor, but
only for one kind of message. The whole program is [`examples/shop.blood`](../examples/shop.blood).

**Put large and rare variants into a `Box`.** Every place in the system is as large as the largest state, and every place in a
mailbox as large as the largest message.

## Sending

`tell` never waits. It answers at once, and a message that is not accepted **comes back**:

| Answer | Meaning |
|---|---|
| `.Ok` | It is in the mailbox. It will be processed once, or go to `discard` if the actor ends first |
| `.Err(.Full { msg })` | The mailbox has reached its limit |
| `.Err(.Stopped { msg })` | The actor is stopping or has ended |

```rust
fn send(sys: kvasir.actor.System<u64, Msg, u64>, to: kvasir.actor.Ref<Msg>, move m: Msg) needs { std.tasks.Tasks } {
    let next: Msg = move m
    while true {
        match move sys.tell(to, move next) {
            .Ok(_) | .Err(.Stopped { .. }) => { return }
            .Err(.Full { msg }) => next = move msg
        }
        if (try std.tasks.sleep(std.time.millis(1))).is_err() { return }
    }
}
```

Do not wait like this inside of an actor, because it holds up a worker. Keep the message in the state or drop it. For many things
from one actor to another, use a [stream](../stream/README.md): then the receiver sets the pace.

Messages from one actor to another arrive in the order in which they were sent. Between different senders there is no order.
If a message is `linear`, for example because it owns a connection, the compiler refuses a program that ignores the answer.

An actor can ask with `c.has_more()` whether more messages wait for it. So it can do expensive work once for many of them, for example
write to a disk, and still at once if nothing else waits:

```rust
            if c.has_more() { a.more += 1 } else { a.sums.push(a.sum); a.sum = 0 }
```

## Asking

`tell` says something, `ask` wants to know something. The question carries a `Reply`, the right to answer it, and has a time
limit. Here a desk asks for a price:

```rust
struct Price { cents: u64 }
enum SupplierMsg { PriceOf { item: u64, reply: kvasir.actor.Reply<Price> } }
```

```rust
        match c.ask(to, std.time.millis(100), { move reply: kvasir.actor.Reply<Price> => SupplierMsg.PriceOf { item, reply: move reply } }) {
            .Ok(id) => s.open.push(id)
            .Err(_) => s.silent += 1
        }
```

Nobody waits for the answer. The desk goes on with its next message, and later its handler is told the outcome of each question,
**exactly once**. The `AskId` says which question it was:

```rust
                // The outcome of a question, exactly once for each.
                .Answered { ask, msg: .Price(p) } => note(mut all, ask, .Some(p.cents), c)
                .Unanswered { ask } => note(mut all, ask, .None, c)
```

The supplier answers with `c.answer`. It does not need to know who has asked, and the compiler refuses an answer of another type:

```rust
            // Too late? Then the answer comes back, and here nobody needs it any more.
            let _ = c.answer(move reply, Price { cents: item * factor })
```

A `Reply` is part of a message, so it can be passed on or kept for later. Then somebody else answers, and the asker does not notice.

What you can rely on:

- **There is always an outcome.** If the other actor is busy, has failed or is gone, `.Unanswered` arrives at the time limit.
- **An answer is not refused by a full mailbox.** It waits its turn there like a message. For that, an actor can only have as many
  open questions as its mailbox has places. One more comes back as `.Err(.Busy { msg })`.
- **A refused question comes back at once**, as with `tell`, and nothing follows.
- **An answer that nobody waits for comes back as `Late`**: after the time limit, the second one, or if the asker has ended.
- **A restarted actor hears nothing of its old questions.** It can still answer those that wait in its own mailbox.
- **Open questions hold up nothing**, neither the end of an actor nor a shutdown.

> [!TIP]
> If the other actor may end, [watch](#watching) it, and you need not wait for the time limit.

### From outside

In the last closure of `run_beside`, `sys.ask` waits for the answer in the calling thread. It returns at the latest when the time is
over, the system has ended or the surrounding work is cancelled:

```rust
            match move sys.ask(desk, std.time.seconds(1), { move reply: kvasir.actor.Reply<Offer> => DeskMsg.Best { item, reply: move reply } }) {
                .Ok(.Offer(o)) => found.with { mut f => f = .Some(o) }
                _ => {}
            }
```

Never call it in a handler, because it would hold up a worker. The whole program is [`examples/offers.blood`](../examples/offers.blood):

```sh
$ blood run kvasir.examples.offers.main
best price 210, 1 without an answer
```

### Waiting for an answer

Sometimes an actor cannot go on without the answer: it needs a price before it can take the next order. Return `.Await` instead of
`.Continue`, for example as long as something is missing:

```rust
    .Ok(if s.left > 0 { .Await } else { .Continue })
```

From then on, messages stay in the mailbox and keep their order. Outcomes of questions, timers and news of other actors still
arrive, and each of them can decide anew. No thread waits. A mailbox that fills up in the meantime refuses messages as usual.

An actor that returns `.Await` without an open question or a timer stands still until it is stopped. After a restart nobody waits
any more. [Persistent actors](../persist/README.md) use this while they recover.

### A duty to answer

Whoever forgets a question lets the asker wait until the limit. If that must not happen, put the `Reply` into a `linear` struct.
Then every handler has to deal with it, or the program does not compile:

```rust
linear struct Duty { reply: kvasir.actor.Reply<Msg> }
linear enum Msg { PriceOf(Duty), Price(u64) }
```

[`checks/refused/forgotten_question.blood`](../checks/refused/forgotten_question.blood) is such a program.

## Timers

An actor can wake itself up. It chooses a number for each timer and is told this number when the time has come. Here a
session ends when nobody has said anything for a while, and reports regularly until then:

```rust
/// The numbers of its timers.
const IDLE: u64 = 1
const REPORT: u64 = 2
```

```rust
        .Started => {
            let _ = c.set_timer(IDLE, std.time.millis(s.patience))
            let _ = c.set_ticks(REPORT, std.time.millis(s.every))
        }
        .Message(.Say(_)) => {
            s.lines += 1
            // Replaces the old one, so the wait begins again.
            let _ = c.set_timer(IDLE, std.time.millis(s.patience))
        }
        .Timer { key } => {
            if key == IDLE { return .Ok(.Stop) }
            s.reports.push(s.lines)
        }
```

| | |
|---|---|
| `set_timer(key, after)` | Rings once |
| `set_ticks(key, every)` | Rings again and again |
| `cancel_timer(key)` | Ends it. False if there was nothing to end |
| `bell(key)` | A bell for a thread outside of the system, for example one that waits for the network. `sys.ring(bell)` rings it at once. If it rings again before the actor has heard it, that counts as one |

What you can rely on:

- **Replaced or cancelled is gone.** The actor hears nothing of the old timer, even if its time had already come.
- **Never too early, and never lost.** A full mailbox does not matter. If all workers are busy, it comes later.
- **Regular timers do not drift.** They stay on the times that were fixed at the start. An actor that was too busy for
  several of them is told once.
- **Messages get their turn.** After each timer one message goes first, however fast the timer is.
- **Timers end with the state.** A restarted actor hears nothing of the old ones and sets its own in `.Started`. After `.Resume`
  they go on.
- **They hold up nothing**, neither the end of an actor nor a shutdown.

An actor can have as many timers as its mailbox has places. Beyond that, setting a new one returns `TooMany`.

> [!TIP]
> Setting a timer again with every message is cheap: about 140 ns, with the look at the clock.

The numbers belong to the whole actor. If two parts of your code use the same one, they replace each other's timer. The whole
program is [`examples/session.blood`](../examples/session.blood):

```sh
$ blood run kvasir.examples.session.main
the session has ended after 5 reports
```

## Life cycle

```mermaid
stateDiagram-v2
    state Free
    state Running
    state Stopping
    state Closed
    state Restarting
    state Waiting
    [*] --> Free
    Free --> Running : spawn
    Running --> Stopping : stop, or failure and decision
    Running --> Restarting : stop, or failure and decision
    Stopping --> Closed : discard messages, stop children
    Closed --> Free : all children ended, finish
    Restarting --> Running : all children ended, renew, or stop
    Restarting --> Waiting : all children ended, renew, or stop
    Restarting --> Stopping : all children ended, renew, or stop
    Waiting --> Running : delay is over, or stop
    Waiting --> Stopping : delay is over, or stop
```

[`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify) has checked these phases in every reachable state for a
chain of three actors, and the code against them step by step.

1. `.Started` is the first event of every actor, before any message. After a restart it comes once more.
2. An actor ends when it returns `.Stop`, when it fails and is not [supervised](#supervision), when its parent calls `c.stop(child.id())`, or when the system shuts
   down. It always finishes the message it is working on. The rest of its mailbox goes to `discard`.
3. Its children end first, and theirs before them.
4. `finish` gets its last state and the reason. This happens exactly once, so it is the place to close what the actor owned.
5. Its parent gets `.ChildEnded`, even with a full mailbox.

An actor can only stop its own children. Stopping one that has already ended does nothing.

## Failures and traps

A **typed failure** ends one actor and everything below it, unless you [decide otherwise](#supervision). Its siblings go on, and its parent learns the reason from
`.ChildEnded`. If the root fails, `run` returns the reason.

A **trap** is something else. An index out of bounds, an overflow, a division by zero or a broken `requires` ends the
**whole process** with exit code 101. No actor is told, and `finish` is not called. Blood has no way to catch it, so Kvasir
cannot either.

So check data from outside before you use it, and turn the trap into a failure:

```rust
fn price(item: u64) -> u64 fails { Failure } {
    let prices = [5u64, 20, 100]
    // `prices[item]` would end the whole process for an item that does not exist.
    if item >= prices.len() { fail Failure.UnknownItem(item) }
    prices[item]
}
```

[`checks/ends`](../checks/ends) has the same mistake both ways as two small programs.

## Supervision

With `run` and `run_beside` a failed actor ends. `run_supervised` takes two more closures, so that your application decides:

```rust
        { (a: Actor, _f: Failure, past: kvasir.actor.Past) -> kvasir.actor.Directive => decide(a, past) },
        { (move a: Actor) -> Actor => renew(move a) },
```

**`decide`** looks at the state, the failure and how often the actor has failed lately, and answers with a `Directive`:

| Answer | What happens |
|---|---|
| `.Stop` | The actor ends, and its parent learns the reason |
| `.Restart { after }` | Its children end, `renew` exchanges its state, and after the delay it gets `.Started` again |
| `.Resume` | It goes on with its next message, with the state as the handler left it |

Each kind of actor can have its own rule. Here a link to a server is worth another try, and nothing else is:

```rust
fn decide(a: Actor, past: kvasir.actor.Past) -> kvasir.actor.Directive {
    match a {
        .Link { .. } => kvasir.actor.Backoff.new(std.time.millis(100), std.time.seconds(5), 5).next(past)
        .Hub { .. } => .Stop
    }
}
```

`Backoff` waits longer after every failure and gives up after a number of failures in a row. An actor that has run for
`Config.calm` without a failure starts counting from the beginning.

**`renew`** owns the old state and returns the new one. If the old one has a connection, this is the place to close it, and the
compiler refuses a program that forgets it:

```rust
fn renew(move a: Actor) -> Actor needs { Net } {
    match move a {
        .Link { conn } => { hang_up(move conn); .Link { conn: .None } }
        .Hub { link } => .Hub { link }
    }
}
```

`renew` cannot fail. Opening the next connection can, so it belongs into the handler of `.Started`. If that fails, the actor has
failed once more, and `decide` is asked again.

What you can rely on:

- **Address and mailbox stay.** Every `Ref` still works. Messages that wait are processed after the restart, in their order. Only
  the message that failed is gone.
- **The children are gone first.** All of them have ended before `renew` is called, and the new state hears nothing of them.
- **Waiting costs no thread.** The actor accepts messages meanwhile, until its mailbox is full.
- **Stopping wins.** An actor that is told to stop is not started again, and does not wait for its delay. `decide` is not asked
  if it fails while it is stopping.

> [!CAUTION]
> Use `.Resume` only if the handler checks before it changes anything. Otherwise the actor goes on with a state that is half
> changed. And prefer `Backoff` to `.Restart { after: 0 }`, which can fail forever.

### Passing a failure on

A parent that cannot go on without its child fails as well. Then `decide` is asked for the parent:

```rust
            // The link has given up, and without it the hub is useless. So it fails as well, and
            // `decide` is asked once more, now for the hub.
            .ChildEnded { exit: .Failed(_), .. } => { return .Err(.NoLink) }
```

The whole program is [`examples/link.blood`](../examples/link.blood). It loses its connection, finds the server unreachable
twice, and then sends the lines that have waited:

```sh
$ blood run kvasir.examples.link.main
1 ms: open 1
1 ms: line 0
51 ms: line 1
101 ms: lost
101 ms: close 1
202 ms: unreachable
402 ms: unreachable
802 ms: open 4
802 ms: line 3
802 ms: line 4
1252 ms: close 4
3 restarts
```

## Watching

An actor hears about its own children without asking. `c.watch(id)` asks for news about any other actor. When that one has
ended, the watcher gets `.WatchedEnded { id }`, exactly once and even with a full mailbox. If it had already ended, the news
comes at once.

It does not say why the actor has ended. Only the parent learns that. A restart is not an end, so nobody hears of it.

`c.unwatch(id)` takes it back, and afterwards no news arrives about this actor. An actor that is restarted no longer watches
anybody. If it should, let it ask again when it gets `.Started`.

## Beside other work

The last closure of `run_beside` runs in the calling thread. There you can send, wait for something else, or call
`sys.shutdown()`. An actor can ask for the same with `c.shutdown()`.

If the surrounding work is cancelled, for example by `with_timeout`, the system shuts down as well. Every actor finishes its
message, and every state reaches `finish` before the cancelled work ends.
[`examples/beside.blood`](../examples/beside.blood) shows both.

## Limits

| `Config` | Default | |
|---|---|---|
| `workers` | 4 | Threads that run actors |
| `max_actors` | 1,024 | Living at the same time. The places are reserved at the start |
| `mailbox` | 1,024 | Messages that wait for one actor, and also its open questions and its timers |
| `budget` | 16 | Messages an actor may process before it is somebody else's turn |
| `calm` | 10 s | After this time without a failure, an actor's failures are counted from the beginning |

`blood check` refuses a value that makes no sense, such as zero workers.

A handler that blocks occupies its worker. The others take over what waits behind it, but when all workers are blocked, the
system stands still. Do slow work beside the actors, and send the result.

## Testing

There are three ways, from the simplest to the strongest. All of them run your real handlers.

| | For | How |
|---|---|---|
| [By hand](#by-hand) | What an actor does with its messages | The test gives turns, and is an actor itself |
| [Every order](#every-order) | Mistakes that only some orders of events show | `verify` plays a small scene in all of them |
| [The whole program](#the-whole-program) | How the system works together with everything beside it | `run` on Blood's deterministic tasks |

### By hand

A `Rehearsal` is a system without threads. Nothing happens between two calls, so a test reads from top to bottom, and "no
message has arrived" is a fact, not a matter of waiting long enough. It needs your handlers as a trait, once for each application:

```rust
/// The actors of the application, for tests.
struct Savings {}
impl kvasir.actor.App<Actor, Msg, u64> for Savings {
    fn handle(_app: Self, _now: u64, mut a: Actor, move e: kvasir.actor.Event<Msg, u64>, c: kvasir.actor.Context<Actor, Msg, u64>) -> Result<kvasir.actor.Next, u64> { handle(mut a, e, c) }
    fn renew(_app: Self, move a: Actor) -> Actor { a }
    fn finish(_app: Self, move _a: Actor, _x: kvasir.actor.Exit<u64>) -> Result<(), u64> { .Ok(()) }
    fn discard(_app: Self, move _m: Msg) {}
}

test "an account adds up what it gets" {
    let r = kvasir.actor.Rehearsal.open<Savings, Actor, Msg, u64>(Savings {}, .{ max_actors: 4 })
    let account: kvasir.actor.Ref<Msg> = r.start(Actor.Account { balance: 5 })
    let _ = r.me().tell(account, Msg.Add(100))
    let _ = r.me().tell(account, Msg.Read(r.me().self_ref()))
    // Nothing has happened yet. Now everything does.
    r.settle()
    assert r.next() is .Some(.Message(.Balance(105)))
    assert r.next() is .None
    r.close()
}
```

`me` is the `Context` of the test, which is the root of the system. It can do what a handler can, and `next` is what its handler
would be told: messages, answers, the end of a child and why.

| | |
|---|---|
| `settle` | Gives turns until nobody has anything to do |
| `turn`, `ready` | One event for one actor, and who has something to do |
| `advance` | Lets time pass, and stops at each deadline on the way. An hour costs nothing |
| `ask` | Asks as the test. `next` tells the outcome |
| `part`, `next_of`, `leave` | Further actors that the test plays, each with its own address |
| `settle_by` | Draws from a `std.Tape` who is next, so that each seed is another order |
| `close` | Shuts the system down. A test that forgets it does not compile |

Traits are pure in Blood, so `handle` provides the services by itself. A handler that asks questions or reads the time gets
the clock of the rehearsal:
`provide { kvasir.actor.RehearsalClock(now) } { handle(mut a, move e, c) }`.

### Every order

Two tellers pay 100 each into an account. They read the balance, add 100 and write it back. That works in every test you would
write by hand, until both read before one of them writes. The package `kvasir.testkit` plays a small scene in every order that
is possible. You say how it begins and what has to hold:

```rust
/// Two tellers pay 100 each.
@derive(Copy) struct TwoTellers { careful: bool }
impl kvasir.testkit.Scene<Savings, Actor, Msg, u64> for TwoTellers {
    fn app(_s: Self) -> Savings { Savings {} }
    fn config(_s: Self) -> kvasir.actor.Config { .{ max_actors: 4, mailbox: 4 } }
    fn begin(s: Self, r: kvasir.actor.Rehearsal<Savings, Actor, Msg, u64>) {
        let account: kvasir.actor.Ref<Msg> = r.start(Actor.Account { balance: 0 })
        for _ in 0..2 { let _teller: kvasir.actor.Ref<Msg> = r.start(Actor.Teller { account, cents: 100, careful: s.careful }) }
    }
    fn check(_s: Self, now: kvasir.actor.Picture<Actor, Msg, u64>, mut broken: Vec<str>) {
        if now.settled() && now.states()[0] != (Actor.Account { balance: 200 }) { broken.push("a payment is lost") }
    }
}

test "no payment is lost, whatever the order" {
    kvasir.testkit.every_order<TwoTellers, Savings, Actor, Msg, u64>(TwoTellers { careful: true }, .{ name: "careful" }).assert_proved()
}
```

The careful tellers leave the adding to the account, and the test passes: it is proved for every order. With the others it
fails, and shows a shortest way to the mistake:

```
careless scene custom:a payment is lost
  1. actor 1, Actor.Account { balance: 0 }, handles Started
  2. actor 2, Actor.Teller { account: actor 1, cents: 100, careful: false }, handles Started
  3. actor 1, Actor.Account { balance: 0 }, handles Msg.Read { 0: actor 2 }
  4. actor 3, Actor.Teller { account: actor 1, cents: 100, careful: false }, handles Started
  5. actor 1, Actor.Account { balance: 0 }, handles Msg.Read { 0: actor 3 }
  6. actor 2, Actor.Teller { account: actor 1, cents: 100, careful: false }, handles Msg.Balance { 0: 0 }
  7. actor 1, Actor.Account { balance: 0 }, handles Msg.Write { 0: 100 }
  8. actor 3, Actor.Teller { account: actor 1, cents: 100, careful: false }, handles Msg.Balance { 0: 0 }
  9. actor 1, Actor.Account { balance: 100 }, handles Msg.Write { 0: 100 }
```

Deadlines pass at any point as well, so a question gets its answer in some orders and none in others, and a timer rings before
or after a message. Regular timers are no problem, as long as the state does not grow with each of them. `reaches` tells whether
a situation occurs at all, and `replay` plays the steps in a rehearsal, to look around at their end.

Keep the scenes small. Eight tellers with one message each lead to 48,114 different situations and take 20 seconds, and each
further one makes it about three times as many. After 100,000 it stops and says that it has proved nothing. Two things to know:

- States, messages and failures need `Eq`, `Hash` and `Show`. `linear` ones can be rehearsed, but not explored.
- Two situations count as the same if the actors, their messages and everything Kvasir knows about them are the same. What actors
  share beside their messages, such as a counter, is not compared, so a scene must not depend on it.

Add it for your tests only:

```rust
Package {
    name: "my.app"
    deps: [Dep { name: "kvasir.actor", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.1.0", path: "actor" }, caps: [.Clock, .Scheduler] }]
    test_deps: [Dep { name: "kvasir.testkit", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.1.0", path: "testkit" }, caps: [.Clock, .Scheduler] }]
    caps: [.Scheduler, .Clock, .Stdio]
}
```

### The whole program

The closures have only the effects that you give them, so a test can replace every service. It has to be a
`shareable service`, because handlers run on several threads. With `Tasks.Deterministic`, each seed is another order of
events, and a failure can be repeated exactly. `SimClock` is a clock that only moves when everybody waits:

```rust
test "closing it is a normal end" (seed: u64) {
    let _ = seed
    let out = provide { std.tasks.Tasks.Deterministic, std.tasks.SimClock } { serve([.Deposit(1), .Close]) }
    assert out.exit == kvasir.actor.Exit.Stopped
}
```

So delays and time limits cost no time in a test. A pause of an hour is over at once, at exactly the right moment.
[`examples/examples_tests.blood`](../examples/examples_tests.blood) checks every line of the output above that way.

> [!NOTE]
> Do not call `dbg` in such a test. It moves the test out of Blood's virtual machine, where tasks do not take turns, and
> the system never ends.
