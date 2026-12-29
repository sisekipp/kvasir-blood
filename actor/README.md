# kvasir.actor

Actors for [Blood](https://github.com/anomalyco/blood): each one owns a state, takes one message at a time, and ends before
its parent does. This is the guide. The designs of [the core](../openspec/changes/archive/2026-12-29-actor-core/design.md), of
[supervision](../openspec/changes/archive/2026-12-29-supervision/design.md) and of [asking](../openspec/changes/archive/2026-12-29-ask-pattern/design.md) explain why it is built this way.

[An actor](#an-actor) · [Several kinds](#several-kinds-of-actors) · [Sending](#sending) · [Life cycle](#life-cycle) ·
[Asking](#asking) · [Failures](#failures-and-traps) · [Supervision](#supervision) · [Watching](#watching) · [Beside other work](#beside-other-work) · [Limits](#limits) · [Testing](#testing)

## Add it

```rust
Package {
    name: "my.app"
    deps: [Dep { name: "kvasir.actor", source: .Path { path: "../kvasir-blood/actor" }, caps: [] }]
    caps: [.Scheduler, .Clock]
}
```

`kvasir.actor` has no capabilities of its own. It cannot open a file or a socket, and gets its threads and its clock
from your `needs`.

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
another actor that took the same place later. The whole program is [`examples/shop.blood`](../examples/shop.blood).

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

Do not wait like this inside of an actor, because it holds up a worker. Keep the message in the state or drop it.

Messages from one actor to another arrive in the order in which they were sent. Between different senders there is no order.
If a message is `linear`, for example because it owns a connection, the compiler refuses a program that ignores the answer.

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

### A duty to answer

Whoever forgets a question lets the asker wait until the limit. If that must not happen, put the `Reply` into a `linear` struct.
Then every handler has to deal with it, or the program does not compile:

```rust
linear struct Duty { reply: kvasir.actor.Reply<Msg> }
linear enum Msg { PriceOf(Duty), Price(u64) }
```

[`checks/refused/forgotten_question.blood`](../checks/refused/forgotten_question.blood) is such a program.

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
| `mailbox` | 1,024 | Messages that wait for one actor, and also its open questions |
| `budget` | 16 | Messages an actor may process before it is somebody else's turn |
| `calm` | 10 s | After this time without a failure, an actor's failures are counted from the beginning |

`blood check` refuses a value that makes no sense, such as zero workers.

A handler that blocks occupies its worker. The others take over what waits behind it, but when all workers are blocked, the
system stands still. Do slow work beside the actors, and send the result.

## Testing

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
