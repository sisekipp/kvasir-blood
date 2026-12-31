---
title: Several actors
description: Actors that start each other, ask each other, and lose patience.
section: Start here
order: 4
---

In a real theatre you choose a seat, and it is kept for you while you look for your card. If that takes too long, somebody else can have it.
[`examples/tickets.blood`](../../examples/tickets.blood) does that:

```sh
$ blood run kvasir.examples.tickets.main
1 sold, 1 happy, 2 unlucky
```

Three customers came. Two wanted the same seat, and one of them got it. The third had a seat to themselves, but thought about it for too long.

```mermaid
sequenceDiagram
    participant C as Customer
    participant H as Hall
    C->>H: Hold seat 0
    H-->>C: Held, number 1
    Note over C: thinks
    C->>H: Pay for seat 0, number 1
    H-->>C: Ticket
    Note over H: without a payment, a timer frees the seat
```

## Messages for each kind

There are three kinds of actors: a manager who starts the others, a hall, and customers. The hall takes these messages, and gives these answers:

```rust
/// What the hall can be told.
@derive(Eq, Hash, Show)
enum HallMsg {
    /// Keeps a seat for a moment.
    Hold { seat: u64, reply: kvasir.actor.Reply<Answer> },
    /// Pays for a seat. `hold` is the number that came with it.
    Pay { seat: u64, hold: u64, reply: kvasir.actor.Reply<Answer> },
}
/// What the hall answers.
@derive(Copy, Eq, Hash, Show) enum Answer { Held { hold: u64 }, Taken, Ticket, TooLate }
```

A program has one type for all messages, and each kind of actor has its part of it:

```rust
/// All messages of the program.
@derive(Eq, Hash, Show) enum Msg { Hall(HallMsg), Answer(Answer) }
impl kvasir.actor.Protocol<Msg> for HallMsg { fn wrap(move m: Self) -> Msg { .Hall(move m) } }
impl kvasir.actor.Protocol<Msg> for Answer { fn wrap(move a: Self) -> Msg { .Answer(a) } }
```

So an address knows what it is for. A `Ref<HallMsg>` is the address of somebody who takes a `HallMsg`, and if you send an `Answer` there, the
program does not compile.

The states of all actors are one type as well:

```rust
/// All kinds of actors, with what each of them knows.
@derive(Eq, Hash, Show)
enum Actor {
    /// Starts the hall and a customer for each wish, and stays until the end.
    Manager { seats: u64, wishes: Vec<Wish> },
    Hall { seats: Vec<Seat>, holds: u64 },
    Customer { hall: kvasir.actor.Ref<HallMsg>, wish: Wish, mood: Mood },
}
```

## Starting others

An actor starts others with `c.spawn`. They are its **children**:

```rust
            let opened: Result<kvasir.actor.Ref<HallMsg>, kvasir.actor.SpawnRefused<Actor>> = c.spawn(empty_hall(seats))
            let .Ok(to) = opened else { return .Err(.NoPlace) }
```

You get an address back and can send something there at once. Kvasir allows 1,024 actors unless you [say otherwise](../../actor/README.md#limits). One too
many is refused, so `spawn` can fail, and `let … else` deals with that.

Children always end before their parent. When the manager is told to stop, the hall and the customers go first. No actor is ever forgotten.

## Asking without waiting

In the first program, a thread has waited for the answer. An actor never does that. It asks, goes on with something else, and is told later:

```rust
        .Started => {
            if (c.ask(to, std.time.seconds(1), { move reply: kvasir.actor.Reply<Answer> => HallMsg.Hold { seat, reply: move reply } })).is_err() { return .Unlucky }
            .Waits
        }
```

The answer comes to the handler like everything else, as `.Answered`. If there is none within a second, `.Unanswered` comes instead. Exactly one of
the two, always:

```rust
        .Answered { msg: .Answer(.Held { hold }), .. } => {
            let _ = c.set_timer(DECIDED, std.time.millis(wish.thinks))
            .Thinks { hold }
        }
        .Timer { .. } => {
            let .Thinks { hold } = mood else { return mood }
            if (c.ask(to, std.time.seconds(1), { move reply: kvasir.actor.Reply<Answer> => HallMsg.Pay { seat, hold, reply: move reply } })).is_err() { return .Unlucky }
            .Pays
        }
        .Answered { msg: .Answer(.Ticket), .. } => .Happy
        .Answered { .. } | .Unanswered { .. } => .Unlucky
```

Because an actor does not wait, it has to remember where it was. That is what `Mood` is for: a customer waits, thinks, pays, and is happy or unlucky in the end.
You will see this in nearly every actor. It is a good sign if you can say in one word what it is doing.

## Deadlines

The hall keeps a seat for a moment. It sets a timer, and gives it the number of the seat:

```rust
        .Message(.Hall(.Hold { seat, reply })) => {
            if seat >= seats.len() || seats[seat] != Seat.Free { let _ = c.answer(move reply, Answer.Taken); return }
            holds += 1
            seats[seat] = .Held { hold: holds }
            let _ = c.set_timer(seat, std.time.millis(PATIENCE))
            let _ = c.answer(move reply, Answer.Held { hold: holds })
        }
```

If nobody pays, the timer rings:

```rust
        // Nobody has paid in time.
        .Timer { key } => seats[key] = .Free
```

## The late payment

Now comes the difficult part. The first customer holds seat 0 and thinks for too long. The seat is free again, and the second customer holds it. Then the first one
pays after all.

If the hall only looked at whether the seat is held, it would sell it to the wrong person. So each hold has a **number of its own**, and the hall
compares it:

```rust
        .Message(.Hall(.Pay { seat, hold, reply })) => {
            // Somebody else may hold the seat by now. The number tells them apart.
            if seat >= seats.len() || seats[seat] != (Seat.Held { hold }) { let _ = c.answer(move reply, Answer.TooLate); return }
            seats[seat] = .Sold
            let _ = c.cancel_timer(seat)
            let _ = c.answer(move reply, Answer.Ticket)
        }
```

Remember this pattern. Whenever time passes between a question and what follows from it, the world may have changed. A number tells you whether it
is still the same matter.

Would you have thought of that? You do not have to. In [Test your actors](testing-actors.md), Kvasir finds this mistake by itself.

## When something goes wrong

Here an actor that fails simply ends, with everything below it, and its parent is told. That is what `run` and `run_beside` do. Often you want to
start it again, for example if it has lost a connection. For that there is `run_supervised`, and the guide shows it with
[a complete example](../../actor/README.md#supervision).

> [!CAUTION]
> An index out of bounds or an overflow is not a failure of one actor. It **ends the whole program**, because Blood cannot catch it. That is why the hall checks `seat >= seats.len()`
> first. [More about that](../../actor/README.md#failures-and-traps).
