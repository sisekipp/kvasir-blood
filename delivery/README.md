# kvasir.delivery

Messages that are kept until the receiver is finished with them. This is the guide. The
[design](../openspec/changes/archive/2026-12-30-reliable-delivery/design.md) explains why it is built this way. You should know [actors](../actor/README.md) first,
and [persistence](../persist/README.md) if programs can end in the middle of the work.

[What holds](#what-holds) · [Do you need it?](#do-you-need-it) · [Add it](#add-it) · [In memory](#in-memory) · [Failures](#failures) ·
[Both store](#both-store) · [Only one stores](#only-one-stores) · [Between two programs](#between-two-programs) · [Names](#names) ·
[How fast](#how-fast) · [Settings](#settings) · [Testing](#testing) · [Limits](#limits)

A mailbox lies in memory. If its actor ends or the program crashes, what waits in it is gone. With this package, the sender keeps each
message until the receiver says that it is **finished**, and sends it again if necessary.

- **Finished is what the receiver says.** Arriving in a mailbox does not count.
- **Exactly once, if both store.** Kill either program whenever you like: in the end the bank has what the shop has paid, to the cent.
- **In order, without a gap.** The receiver recognises what comes twice.
- **The slower one sets the pace.** Two parcels are on their way at most, and the outbox tells you when it is full.
- **One bad message does not stop the others.** You see how often it has failed, and can send it back with a reason.
- **Faster than single messages.** Up to 64 travel together, so 6 million per second go through a link.

## What holds

| Who stores | If a program is killed |
| --- | --- |
| Both | Each message has its effect exactly once |
| Only the sender | None is lost. What was finished and not confirmed yet can come twice |
| Only the receiver | None comes twice. What the sender had not got rid of yet is lost with it |
| Nobody | Both can happen |

As long as only actors fail and are [started again](../actor/README.md#supervision), or a connection breaks, each message has its effect exactly
once in all four cases.

## Do you need it?

Often not. `tell` returns a message that was not accepted, and `ask` tells you whether something was done. If one question after the
other is enough, ask. Take this package if messages must not get lost, their order matters, and there are too many to wait for each one.

## Add it

```rust
Package {
    name: "my.app"
    deps: [
        Dep { name: "kvasir.actor", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.3.0", path: "actor" }, caps: [.Clock, .Scheduler] },
        Dep { name: "kvasir.delivery", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.3.0", path: "delivery" }, caps: [.Clock, .Scheduler] },
    ]
    caps: [.Scheduler, .Clock, .Stdio]
}
```

It needs neither a disk nor a network. Four values belong together:

| | At the sender | At the receiver |
| --- | --- | --- |
| Part of the state, and stored with it | `Outbox`: the messages that are not finished | `Inbox`: what is finished |
| Beside the state, and never stored | `Post`: sends them | `Desk`: hands them out |

## In memory

[`examples/orders.blood`](../examples/orders.blood) has a waiter and a cook in one program. The waiter keeps the orders:

```rust
struct Waiter { cook: kvasir.actor.Ref<Msg>, out: kvasir.delivery.Outbox<str>, post: kvasir.delivery.Post<str>, back: Vec<str> = [] }
fn Waiter.handle(mut w: Waiter, move e: kvasir.actor.Event<Msg, Wrong>, c: kvasir.actor.Context<Actor, Msg, Wrong>) -> Result<kvasir.actor.Next, Wrong> needs { std.sys.Clock } {
    match move e {
        .Answered { ask, msg: .Receipt(r) } => { let _ = w.post.heard(ask, move r) }
        .Unanswered { ask } => { let _ = w.post.missed(ask) }
        _ => {}
    }
    // What the receipt means for the outbox. After that, new messages can be put into it.
    while move w.post.step(w.out) is .Some(step) { w.out.note(move step) }
    while move w.out.take_returned() is .Some(r) { w.back.push("${r.msg}: ${r.why}") }
    // Nothing is stored here, so everything may leave at once.
    w.post.safe(w.out.mark())
    let cook = w.cook
    let sent = w.post.flow(c, w.out, { (move p: kvasir.delivery.Parcel<str>, within: std.time.Duration) -> Result<kvasir.actor.AskId, kvasir.delivery.Unsent> =>
        match c.ask(cook, within, { move reply: kvasir.actor.Reply<Msg> => Msg.Orders { parcel: p.clone(), reply: move reply } }) { .Ok(id) => .Ok(id), .Err(_) => .Err(.Later) }
    })
    if sent is .Err(f) { return .Err(.Post(f)) }
    .Ok(if w.out.kept() == 0 { .Stop } else { .Continue })
}
```

**Keep this order**: first `heard` and `missed`, then `step`, then your own messages with `put`, then `safe`, and `flow` at the end of every event.
Before you put something in, ask `out.has_room()`. An outbox has room for 1,000 messages, unless you say otherwise.

The cook takes one letter after the other:

```rust
struct Cook { cooked: Vec<str> = [], seen: kvasir.delivery.Inbox, desk: kvasir.delivery.Desk<str, kvasir.actor.Reply<Msg>> }
fn Cook.handle(mut k: Cook, move e: kvasir.actor.Event<Msg, Wrong>, c: kvasir.actor.Context<Actor, Msg, Wrong>) -> Result<kvasir.actor.Next, Wrong> {
    if move e is .Message(.Orders { parcel, reply }) { k.desk.arrived(move parcel, move reply) }
    while move k.desk.next(k.seen) is .Some(letter) {
        if letter.failures >= 3 { k.seen.refused(letter.ticket, "dropped three times"); continue }
        // The soup works the second time, and the soufflé never does.
        if letter.msg == "soup" && letter.failures == 0 || letter.msg == "soufflé" { return .Err(.Dropped) }
        k.cooked.push(letter.msg.clone())
        k.seen.took(letter.ticket)
    }
    match k.desk.mark(k.seen) { .Ok(.Some(done)) => k.desk.finished(done), .Ok(.None) => {}, .Err(x) => { return .Err(.NotTaken(x.number)) } }
    while move k.desk.next_receipt() is .Some(r) { let _ = c.answer(r.to, Msg.Receipt(r.receipt)) }
    .Ok(.Continue)
}
```

Each letter has to be taken or refused before the next one. If you forget that, `mark` answers `NotTaken`, because otherwise the same message
would come for ever. If you can only go on later, for example after an answer from somebody else, call `desk.hold()` and stop asking for letters. Take
it when the answer is there.

## Failures

After a restart by supervision, `Outbox` and `Inbox` stay, and the two ends begin again:

```rust
/// `Outbox` and `Inbox` stay as they are. Only the two ends begin again.
fn renew(move a: Actor) -> Actor {
    match move a {
        .Cook(x) => { let Cook { cooked, seen, desk } = move x; .Cook(Cook { cooked: move cooked, seen: move seen, desk: desk.renewed() }) }
        .Waiter(x) => { let w = move x; let post = w.post.renewed(); .Waiter(Waiter { post: move post, ..w }) }
        other => move other
    }
}
```

`desk.renewed()` tells the senders at once that the receiver has failed, and they send again what is not finished. So nobody waits for a time limit.

`letter.failures` says how often this receiver has failed with this message. Lost connections and failures with other messages do not
count. Kvasir never gives up a message by itself, since the reason can be a full disk as well. You decide, as the cook does after three times:
`seen.refused(ticket, why)` finishes the message, and the sender gets it back with the reason from `out.take_returned()`. Until it does, the message
counts as kept.

> [!NOTE]
> An overflow or an index out of bounds ends the whole program. Nobody is left to count that, so a message that causes it comes again
> after each start.

## Both store

[`examples/trade.blood`](../examples/trade.blood) has a shop and a bank in two programs. Start them in any order, and kill them when you like:

```sh
blood run kvasir.examples.trade.main -- bank
blood run kvasir.examples.trade.main -- shop 25 baker
```

**The money and the message are stored in one event.** So there is no moment in which one of them is on the disk and the other is not. Elsewhere
this is called a [transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html).

```rust
/// The shop: the money and what has to be paid with it belong together, so they are stored together.
@derive(Eq, Hash, Show, std.Json) struct Purse { cents: u64, out: kvasir.delivery.Outbox<Pay> }
@derive(Eq, Hash, Show, std.Json) enum PurseEvent { Paid(Pay), Post(kvasir.delivery.Step), GotBack }
impl kvasir.persist.Remembers<PurseEvent> for Purse {
    fn apply(mut p: Self, move e: PurseEvent) {
        match move e {
            .Paid(pay) => { p.cents -= pay.cents; p.out.put(move pay) }
            .Post(step) => p.out.note(move step)
            // The bank has refused a payment, so the shop has its money again.
            .GotBack => if move p.out.take_returned() is .Some(r) { p.cents += r.msg.cents }
        }
    }
}
```

At the bank, the effect and the ticket belong into one event:

```rust
/// The bank: an account, and which payments it has got.
@derive(Eq, Hash, Show, std.Json) struct Book { baker: u64 = 0, seen: kvasir.delivery.Inbox }
@derive(Eq, Hash, Show, std.Json) enum BookEvent { PaidIn { cents: u64, ticket: kvasir.delivery.Ticket }, Refused { ticket: kvasir.delivery.Ticket, why: str } }
impl kvasir.persist.Remembers<BookEvent> for Book {
    fn apply(mut b: Self, move e: BookEvent) {
        match move e {
            .PaidIn { cents, ticket } => { b.baker += cents; b.seen.took(ticket) }
            .Refused { ticket, why } => b.seen.refused(ticket, why)
        }
    }
}
```

A payment leaves when it is stored. In the handler of the shop:

```rust
    if s.saved.is_ready() {
        while move s.post.step(s.saved.state().out) is .Some(step) { s.saved.save(.Post(move step)) }
        while s.saved.state().out.returned() is .Some(_) { s.saved.save(.GotBack) }
        while s.bills.len() > 0 && s.bills[0].cents <= s.saved.state().cents && s.saved.state().out.has_room() {
            if move (try s.bills.remove(0)).ok() is .Some(p) { s.saved.save(.Paid(move p)) }
        }
        // Everything up to here may leave as soon as it is stored.
        s.saved.when_saved(s.saved.state().out.mark())
    }
    let next = match s.saved.flow(c) { .Ok(n) => n, .Err(f) => { return .Err(.Save(f)) } }
    while s.saved.next_saved() is .Some(mark) { s.post.safe(mark) }
```

And the bank says that it is finished when that is stored:

```rust
    if b.saved.is_ready() {
        while move b.desk.next(b.saved.state().seen) is .Some(letter) {
            let kvasir.delivery.Letter { msg, ticket, failures } = move letter
            if msg.to != "baker" { b.saved.save(.Refused { ticket: move ticket, why: "nobody has the name ${msg.to}" }) }
            // Something is wrong with this payment, and all others wait behind it.
            else if failures >= 5 { b.saved.save(.Refused { ticket: move ticket, why: "this has failed 5 times" }) }
            else { b.saved.save(.PaidIn { cents: msg.cents, ticket: move ticket }) }
        }
        match b.desk.mark(b.saved.state().seen) { .Ok(.Some(done)) => b.saved.when_saved(done), .Ok(.None) => {}, .Err(x) => { return .Err(.NotTaken(x.number)) } }
    }
    let next = match b.saved.flow(c) { .Ok(n) => n, .Err(f) => { return .Err(.Save(f)) } }
    while b.saved.next_saved() is .Some(done) { b.desk.finished(done) }
    while move b.desk.next_receipt() is .Some(r) { let _ = r.to.give(c, Slip { receipt: r.receipt }) }
```

> [!CAUTION]
> Call `post.safe` and `desk.finished` only with what comes from `next_saved`. Without that everything seems to work, until the power fails
> at the wrong moment and money is gone. [A test](../examples/trade_tests.blood) has a bank with this mistake.

## Only one stores

Each side has its own pattern, and they do not depend on each other. A sender that stores looks like the shop, and one that does not like the
waiter. The same is true for the bank and the cook. The [table](#what-holds) says what you get.

A sender without a store that is started again with its program is a new one for the receiver. What still arrives from before is not
handed out any more.

## Between two programs

`Post.flow` gets a function that asks, so it does not matter where the receiver is. With a [link](../remote/README.md) it is `far.ask`:

```rust
        let sent = s.post.flow(c, s.saved.state().out, { (move p: kvasir.delivery.Parcel<Pay>, within: std.time.Duration) -> Result<kvasir.actor.AskId, kvasir.delivery.Unsent> =>
            match bank.ask(c, within, Bundle { parcel: move p }) { .Ok(id) => .Ok(id), .Err(.TooLong { .. }) => .Err(.TooLarge), .Err(_) => .Err(.Later) }
        })
```

A parcel has to be written down on the way. Blood does not let you do that for a type of another package, so put it into one of your
own. The messages inside are written as you like, here with [Protobuf](../examples/trade.proto):

```rust
/// What goes over the wire. The package writes the parcel, and Protobuf the payments in it.
struct Bundle { parcel: kvasir.delivery.Parcel<Pay> }
struct Slip { receipt: kvasir.delivery.Receipt }
impl kvasir.remote.Wire for Bundle {
    fn write(b: Self, mut out: std.bytes.Bytes) {
        b.parcel.write(mut out, { (p: Pay, mut o: std.bytes.Bytes) -> () => o.push_bytes(Payment { cents: p.cents, to: p.to.clone() }.encode().view_of()) })
    }
    fn read(b: [u8]) -> Option<Self> {
        let parcel = kvasir.delivery.Parcel.read<Pay>(b, { x: [u8] => match try Payment.decode(x, proto.Options.standard()) { .Ok(p) => .Some(Pay { cents: p.cents, to: p.to.clone() }), .Err(_) => .None } })?
        .Some(Bundle { parcel: move parcel })
    }
}
impl kvasir.remote.Wire for Slip {
    fn write(s: Self, mut out: std.bytes.Bytes) { s.receipt.write(mut out) }
    fn read(b: [u8]) -> Option<Self> { .Some(Slip { receipt: kvasir.delivery.Receipt.read(b)? }) }
}
```

If the other program is away, for a second or for a day, the shop keeps its payments up to the limit of its outbox, and you do not have to do anything. If
the receiver has moved, ask at the new address from then on. It has to bring its stored state along. In a [cluster](../cluster/README.md) all of
that happens by itself: `bank` is a `Someone` there, and finds the bank wherever it lives.

The bank does not have to know where the shop is. It answers a question.

## Names

A receiver knows its senders by the name in `Post.new`. No two may use the same one at the same time. If that happens, or if something is wrong with
a store, `flow` fails, because guessing would lose messages in silence:

| | |
| --- | --- |
| `Taken` | Somebody else sends under this name |
| `Behind` | The receiver knows more than this sender has ever sent. Its store is an old copy, for example from a backup |
| `TooLarge` | A single message is longer than the link allows. Take `far_large` |
| `TooManyTimers` | This actor has too many timers |

Do not start the sender again after one of these. It would only fail again.

An inbox takes about 130 bytes for each sender and never forgets one by itself, because then its messages could count twice. If a sender will never
come back, call `seen.forget(name)`.

## How fast

On 4 virtual Xeon cores at 2.1 GHz, with [`delivery_bench`](../delivery_bench/main.blood):

| | Workers | Messages per second |
| --- | --- | --- |
| In memory, one pair | 2 | 11 million |
| In memory, 4 pairs | 4 | 45 million |
| In memory, one message at a time | 2 | 0.55 million |
| Between two programs, one pair | 2 each | 1.2 million |
| Between two programs, 16 pairs | 2 each | 6.6 million |
| Both store in files, one pair | 2 | 0.15 million |
| Both store in files, 100 pairs | 4 | 0.4 million |
| Both store in files, one message at a time | 2 | 4,600 |

With a store, the disk decides. Put everything into the outbox that is there, instead of waiting for each message.

## Settings

`Posting` has them.

| | | Unless you say otherwise |
| --- | --- | --- |
| `parcel` | So many messages travel together at most | 64 |
| `within` | How long to wait for the receiver to be finished with a parcel | 30 s |

If there is no answer in time, the next parcel has one message, and then twice as many each time. After an attempt without success the sender waits, first 0.1
seconds and then longer each time, up to 30 seconds.

## Testing

Both ends are values without threads, so they work in a [rehearsal](../actor/README.md#testing) and in
[every order](../actor/README.md#every-order). To kill a program in a test, close the rehearsal and open another one with the same
`Shelf`. [`examples/trade_tests.blood`](../examples/trade_tests.blood) does that at random moments and counts the money.

## Limits

- An outbox is written with each whole state of a persistent actor. Keep it small.
- An actor with several receivers needs an outbox, a `Post` and a timer number for each of them.
- A slow message holds up those behind it. If their order does not matter, use two outboxes with two names.
- `Post` takes up to two of the open questions of its actor.
- Shutting down does not wait. `out.unfinished()` has what is left.
- If both stores are replaced by copies of different times, nobody can bring back what is missing.
- If a bank that does not store is killed together with the shop, the shop may never hear of a refusal it had not stored.
