# Design

## Context

See `proposal.md` for the motivation. Today a message is safe until it lies in a mailbox. A link repeats what a broken connection has lost, and says `Unknown` if it cannot know. A question tells the asker when something is processed, and [`Saved.when_saved`](../../../persist/README.md) lets the answer wait until an event is stored. This change puts these parts together, so that nobody has to do it by hand.

Checked with a prototype against **Blood 0.0.26** on Linux x86-64: a sender and a receiver, in memory and with files, parcels over a link, and a `verify` model of the protocol. The Blood documentation this relies on: [ownership](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/ownership.md), [effects](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/effects.md), [testing](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/testing.md) and [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify).

## The decisions that need a look

| | Recommended | Decision |
| --- | --- | --- |
| **When is a message finished?** | When the receiver has processed it, or when its event is stored | [2](#2-finished-is-what-the-receiver-says) |
| **Where are unfinished messages stored?** | In the state of the sender itself, with the same event. Not in a second store, as in Pekko | [3](#3-the-messages-are-a-part-of-the-state) |
| **How are they sent?** | Many together, as one question. The answer says how far the receiver is | [1](#1-a-parcel-is-a-question) |
| **What if a message fails every time?** | After a failure they go one at a time, so the culprit is known. The application decides when to refuse it | [5](#5-the-one-that-always-fails) |
| **What does it cost?** | In memory less than a `tell` for each, because they travel together. Stored on both sides, 0.2 ms for a single one | [7](#7-performance) |

## Goals / Non-Goals

**Goals:**

- Exactly one effect if both sides store, and a clear sentence for each other case.
- No actor and no thread besides the two that talk to each other.
- The same code for a neighbour in the same program and for another machine.
- Whoever does not use it pays nothing.

**Non-Goals:**

- To hide it behind `tell`. Keeping messages needs room, and somebody who decides what happens without it.
- Guarantees against a disk that forgets what it has confirmed.

## Decisions

### 1. A parcel is a question

The sender takes up to 64 of its messages, puts them into a **parcel**, and asks the receiver. The answer is a **receipt**: finished up to this number. Up to two parcels are on their way, so that the receiver does not run out of work.

Kvasir's questions bring everything that is needed:

- Each has exactly one outcome, also over a link and if the other program ends. Without an answer in time, the messages go out again.
- The receiver can keep the right to answer until its event is stored.
- The receiver needs no address of the sender. Over a link, the shop does not have to be offered to the bank.

After a failed attempt the sender waits, first 100 ms and then twice as long each time, up to 30 seconds. The same happens with a full mailbox.

*Different from Pekko:* there each message travels alone, and a controller, which is an actor of its own, stands [on each side](https://pekko.apache.org/docs/pekko/current/typed/reliable-delivery.html). Here both sides are values in the state of the actors, like the two ends of a stream.

*Alternative:* tell in one direction, and tell back. That needs an address for the way back, a clock for each side, and its own rules for a program that is gone. The question has all of this already.

### 2. Finished is what the receiver says

```blood
enum Msg { Payments(kvasir.delivery.Parcel<Pay, Msg>), Journal(kvasir.persist.Told<Msg>) }

.Message(.Payments(p)) => b.desk.arrived(move p)
// In the same turn:
while b.desk.next(b.saved.state().seen) is .Some(letter) {
    b.saved.save(Event.PaidIn { cents: letter.msg.cents, from: letter.ticket })
}
b.saved.when_saved(b.desk.mark())
let next = b.saved.flow(c)
while b.saved.next_saved() is .Some(mark) { b.desk.finished(c, mark) }
```

- `Inbox` is a small value in the state of the receiver, here `seen`. For each sender it says up to which number everything is finished. `apply` calls `seen.took(ticket)` for the event, so the effect and the number are stored together. This is why nothing counts twice.
- `Desk` lies beside the state and is not stored. It has the parcels that have arrived, and the open questions.
- Without persistence it is the same without the lines for `saved`: `took` directly, and `finished` at the end of the turn.

An `Inbox` has a name and two numbers for each sender. It never forgets one by itself, because then a repetition would count twice. `Inbox.forget(name)` is for a sender that will not come back.

*Different from Pekko:* there the consumer confirms each message, and it gets the next one after that. If the consumer crashes, [all unconfirmed messages come again](https://pekko.apache.org/docs/pekko/current/typed/reliable-delivery.html), and some of them were processed already. Whoever wants to recognise them has to build that. Here the receiver does it by itself.

### 3. The messages are a part of the state

```blood
@derive(std.Json) struct Shop { cents: u64, out: kvasir.delivery.Outbox<Pay> }

fn apply(mut s: Shop, move e: Event) { match e {
    .Paid { cents, to } => { s.cents -= cents; s.out.put(Pay { cents, to }) }
    .Finished { upto } => s.out.finished(upto)
} }
```

- The event `Paid` changes the balance and adds the message. A crash cannot separate them. With a second store for messages there would be a moment in which one is stored and the other is not. In other systems this is known as the [transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html).
- `Post` lies beside the state and sends. It gets the number up to which everything is stored, and never sends more than that.
- **The confirmation does not wait for the disk.** `Finished` is stored with whatever comes next. If it gets lost, some messages are sent again, and the receiver knows them.
- Without persistence, the same `Outbox` lies in the memory of the actor.
- An outbox has room for 1,000 messages unless chosen otherwise. `has_room()` is asked before the event is made, because `apply` must not refuse anything. Everything in it is also written with each whole state, so a very large one is expensive.

| Who stores | What holds if a program is killed |
| --- | --- |
| Both | Each message has its effect exactly once |
| Only the sender | None is lost. What was finished and not confirmed yet can come twice |
| Only the receiver | None comes twice. What the sender had not got rid of yet is lost with it |
| Nobody | Both can happen |

If only actors fail and pass their state on, or a connection breaks, each message has its effect exactly once in all four cases.

*Different from Pekko:* there the messages are stored by a [queue of their own](https://pekko.apache.org/docs/pekko/current/typed/reliable-delivery.html), with a persistence id of its own beside that of the actor. The documentation warns of a substantial overhead. Here there is no additional event for a message.

### 4. Names, numbers and terms

A message is known by the name of its sender, a **term**, and a number that counts from 1.

- The term tells a sender with its old messages from a new one with the same name. A stored outbox keeps its term. A new one takes the time of its creation, and the receiver takes a higher term for the newer one. If the clock was set back, the receipt says so, and a sender that has not sent anything else yet takes a higher one.
- A parcel also says which is the oldest unfinished message. A receiver that does not know the sender, or knows less, begins there. This is how a receiver without a store goes on after a restart.
- If a receipt names a number that the sender has never given, its store is older than the receiver. If it names a higher term in the middle of the work, somebody else uses the name. The sender fails with `Behind` or `Taken`, because guessing would lose messages in silence.

*Found by the model:* in the first draft, a receiver began with the first message of the parcel. If it had lost its memory and the second of two parcels came, it skipped the first one, and the sender regarded that as finished. The model showed it in 8 steps. And a receiver without a store that got a late, old parcel stayed behind forever, until every parcel said again what is finished.

### 5. The one that always fails

A receiver that fails is started again and gets the same message again. If the message is the reason, that never ends, and everything behind it waits.

- `Desk.renewed()` for a restart by supervision answers all open questions at once with "I have failed". So the sender does not have to wait for the time limit.
- After that, the sender sends **one message at a time**, and twice as many after each success. So if it fails again, it is clear with which one. Only these failures count, and not a lost connection or a time limit.
- `letter.failures` tells the application. `desk.refuse(letter, why)` finishes the message without processing it, with an event if the receiver is persistent.
- The inbox keeps the refusal until the sender has heard of it. The sender gets `Refused` with the message and the reason, and can store it, show it to a human, or drop it.

Kvasir never refuses anything by itself. A receiver can also fail for other reasons, for example because the disk is full, and then all messages are good. The guide has an example that refuses after five failures.

A defect that ends the whole program, such as an overflow, is not counted, because nobody is left to report it.

*Different from Pekko:* its documentation of reliable delivery names nothing for this.

### 6. In one program and over a link

`Post` gets a function that asks, and there is one for a `Ref` and one for a `Far`. So `kvasir.delivery` depends on `kvasir.actor` only. Whoever does not need the network does not get it, and does not have to grant it.

Over a link a parcel has to be written down. Blood's orphan rule does not allow an application to implement `Wire` for a type of another package, also with its own type inside. I have tried it. So the application puts the parcel into a struct of its own, and calls `Parcel.write` and `Parcel.read` there, which is two lines. The messages inside are written as before, for example as Protobuf.

- An ordinary lane carries up to 256 KiB. If a parcel is larger, the sender sends half as many messages. If a single one is too large, it fails with `TooLarge`, before anything is lost. For large messages there is `far_large`.
- `post.to(address)` gives it a new address, for example after the receiver has moved.
- If the other program is gone, all questions end at once, and `Post` tries again. The link connects by itself.

### 7. Performance

Measured with the prototype, 4 virtual cores at 2.1 GHz, median of three runs, release build. Files store with a real sync to the disk:

| | Workers | Million messages per second |
| --- | --- | --- |
| One pair, a `tell` for each message, for comparison | 2 | 0.93 |
| One pair in memory, one message at a time | 2 | 0.70 |
| The same, two parcels with 1 message | 2 | 0.83 |
| The same, two parcels with 16 | 2 | 10.9 |
| **The same, two parcels with 64** | 2 | **32** |
| The same, two parcels with 256 | 2 | 60 |
| Both store, one pair, one message at a time | 2 | 0.005 (0.2 ms each) |
| Both store, one pair, parcels with 64 | 2 | 0.15 |
| Both store, 1,000 pairs, each one message at a time | 4 | 0.14 |
| Both store, 100 pairs, parcels with 64 | 4 | 0.62 |
| Over a link, one sender, one parcel with 64 at a time | 2 each | 0.70 |
| Over a link, 16 senders | 2 each | 5.2 |

- The messages were two numbers. A link alone carries 1.6 million single ones per second, so parcels make reliable messages faster than ordinary ones there.
- With stores, the disk decides. Each message has an event on both sides, and each parcel one more for the confirmation.
- The prototype has no refusals and does not write its numbers over the link, so the real thing will be slower.

**Targets:** in memory 15 million per second for one pair with 2 workers, and not more than 1.5 times the time of a question and an answer for a single message. Stored on both sides, 0.1 million for one pair and 0.4 million for 100. Over a link, 3 million for 16 senders. Messages without reliable delivery stay as fast as they are, within 5 percent.

64 for a parcel, because more gains little with a store, and a restart has to repeat less.

### 8. Restarts and shutdown

| | What happens |
| --- | --- |
| The receiver fails | `Desk.renewed()` tells the senders. Without a store the `Inbox` is passed on by `renew`. With one, `Saved.renewed()` gets it back, and what was not stored comes again |
| The sender fails | `Post.renewed()` forgets what is on its way and sends it again. The outbox is passed on or read again |
| The receiver ends | The questions have no outcome before their time limit. The messages stay. Whoever watches the receiver can give a new address |
| Shutdown | Nobody waits. `Outbox.kept()` shows what is left, in `on_stop` as well. Whoever wants to finish first stops adding, and shuts down when `kept` is 0 |

`Post` uses one timer, and up to two of the open questions of an actor. The time limit of a question is 30 seconds. If the receiver needs longer for a parcel, the same messages come again. It recognises them, and the next parcels are smaller.

### 9. Verification

- **A model with `verify`**, explored completely: a sender and a receiver with and without a store, parcels and receipts that get lost or come late, crashes of both sides at any moment, and a message that always fails. `liveness` proves that every message is finished in the end. The first version exists: 57,015 states in four cases, and these mistakes are all found: confirmed before it is stored, sent before it is stored, a receiver without numbers, a parcel that does not name the oldest message, a receiver that does not learn what is finished, a new sender that is taken for the old one, and no single messages after a failure. The real one adds refusals that get lost, two senders with one name, and an old copy of a store.
- **The real code against it** with `conform`, and `every_order` for scenes with real actors and the store in memory.
- **Random courses** compared with a list, with `ReachTracker` for the rare situations and seed sweeps. Simulated crashes of the disk in all three stores that come with Kvasir.
- **Fuzzing** for parcels and receipts that come from outside, and a round trip for JSON and the wire.
- **Two real programs** that are killed again and again, `checks/kill.py` and `checks/cut.py`. In the end the sums of the shop and the bank have to be equal.
- `--asan`, `--tsan` and `--release`, budgets for the memory of an idle `Post`, and mistakes planted in the finished code.

### 10. Blood features

**Used:** ownership, so that a letter is finished or refused and not both, and a parcel is not copied on its way. Generics for the types of messages. `derive(std.Json)` for what is stored. Effects, so that the package can prove that it touches neither disk nor network. Contracts for `put` and `took`. `verify`, property tests, fuzzing, sanitizers.

**Left out:**

- `linear` for letters. The compiler would then force each one to be finished or refused, which sounds right. But a receiver that fails has to be able to drop them, and a linear value cannot lie in a `Vec` that is simply forgotten.
- Threads and a scope of its own. There is nothing to wait for beside the actors.
- `comptime`. Nothing here can be calculated earlier.

## Risks / Trade-offs

- [An application calls `finished` before its event is stored] → `Post` and `Desk` cannot see it. The guide has one pattern for each case, and the example has a test that fails with this mistake.
- [`apply` forgets `took`, so that every message comes again and counts twice] → `Desk.finished` compares the inbox with its mark, and fails with `NotTaken`.
- [The receiver of a refused message is right, but nobody looks at it] → The sender has to take `Refused` from `Post`. It stays there until then, and counts as kept.
- [An actor with very many receivers has very many outboxes in one state] → Each whole state writes them all. The guide says it. Sharding will need more, and gets a change of its own.
- [Slow messages hold up fast ones behind them] → That is what order means. Whoever does not need it uses two outboxes with two names.
- [Two stores that are restored from copies of different times] → The sender notices if it is the older one. If the receiver is older, it begins with the oldest unfinished message, and what was finished after its copy is missing there. No protocol can bring that back.

## Open Questions

None that hold up the start.
