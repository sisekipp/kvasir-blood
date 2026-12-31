---
title: Test your actors
description: Three ways to test actors, from playing one by hand to proving a rule for every order of events.
section: Start here
order: 5
---

Programs that do several things at once are hard to test. A mistake shows up once in a thousand runs, and never when you look. Kvasir turns that around: a
test decides itself who is next and what time it is.

We test the [ticket program](several-actors.md). All of this is in [`examples/tickets_tests.blood`](../../examples/tickets_tests.blood):

```sh
blood test examples/tickets_tests.blood
```

## Before the first test

A test needs to know your actors. You tell it once, in an `App`:

```rust
/// The actors of the program, for tests.
struct Theatre {
    /// A hall with a mistake: it believes everybody who pays, and does not look at the number.
    believes: bool = false
}
```
```rust
impl kvasir.actor.App<Actor, Msg, Failure> for Theatre {
    fn handle(app: Self, now: u64, mut a: Actor, move e: kvasir.actor.Event<Msg, Failure>, c: kvasir.actor.Context<Actor, Msg, Failure>) -> Result<kvasir.actor.Next, Failure> {
        if app.believes && e is .Message(.Hall(.Pay { reply, .. })) { let _ = c.answer(reply.clone(), Answer.Ticket); return .Ok(.Continue) }
        provide { kvasir.actor.RehearsalClock(now) } { handle(mut a, move e, c) }
    }
    fn renew(_app: Self, move a: Actor) -> Actor { a }
    fn finish(_app: Self, move _a: Actor, _why: kvasir.actor.Exit<Failure>) -> Result<(), Failure> { .Ok(()) }
    fn discard(_app: Self, move _m: Msg) {}
}
```

`handle` calls the real handler, with the time of the test. The other three are what you otherwise give to `run_supervised`: what happens at a restart, at the
end of an actor, and to messages that nobody reads. The field `believes` is a mistake that we build in on purpose. We need it further down.

## By hand

A `Rehearsal` is a system without threads. Nothing happens until you say so:

```rust
test "a seat is free again when nobody pays in time" {
    let r = kvasir.actor.Rehearsal.open<Theatre, Actor, Msg, Failure>(Theatre {}, .{ max_actors: 4 })
    let hall: kvasir.actor.Ref<HallMsg> = r.start(empty_hall(1))
    let _ = r.ask(hall, std.time.seconds(1), { move reply: kvasir.actor.Reply<Answer> => HallMsg.Hold { seat: 0, reply: move reply } })
    r.settle()
    assert r.next() is .Some(.Answered { msg: .Answer(.Held { hold: 1 }), .. })
    // Somebody else has to wait until the time is over.
    let _ = r.ask(hall, std.time.seconds(1), { move reply: kvasir.actor.Reply<Answer> => HallMsg.Hold { seat: 0, reply: move reply } })
    r.settle()
    assert r.next() is .Some(.Answered { msg: .Answer(.Taken), .. })
    r.advance(std.time.millis(PATIENCE))
    let _ = r.ask(hall, std.time.seconds(1), { move reply: kvasir.actor.Reply<Answer> => HallMsg.Hold { seat: 0, reply: move reply } })
    r.settle()
    assert r.next() is .Some(.Answered { msg: .Answer(.Held { hold: 2 }), .. })
    r.close()
}
```

The test is an actor itself. It asks, and `r.next()` is what it is told. `settle` lets everybody work until nobody has anything to do, and `advance` lets
time pass. Nobody really waits here: an hour takes no longer than a millisecond.

Start with tests like this one. They are quick to write and read like a story.

## Every order

You have tested the stories that you thought of. The dangerous ones are the others. So describe a small **scene**, and say what must never happen:

```rust
/// One seat, and two customers who both want it. They think for as long as the hall waits.
@derive(Copy) struct OneSeat { believes: bool }
impl kvasir.testkit.Scene<Theatre, Actor, Msg, Failure> for OneSeat {
    fn app(s: Self) -> Theatre { Theatre { believes: s.believes } }
    fn config(_s: Self) -> kvasir.actor.Config { .{ max_actors: 4, mailbox: 4 } }
    fn begin(_s: Self, r: kvasir.actor.Rehearsal<Theatre, Actor, Msg, Failure>) {
        let hall: kvasir.actor.Ref<HallMsg> = r.start(empty_hall(1))
        for _ in 0..2 { let _customer: kvasir.actor.Ref<Answer> = r.start(Actor.Customer { hall, wish: Wish { seat: 0, thinks: PATIENCE }, mood: .Waits }) }
    }
    fn check(_s: Self, now: kvasir.actor.Picture<Actor, Msg, Failure>, mut broken: Vec<str>) {
        let happy = 0u64
        for a in now.states() { if a is .Customer { mood: .Happy, .. } { happy += 1 } }
        if happy > 1 { broken.push("one seat is sold twice") }
    }
}
```
```rust
impl kvasir.testkit.Scene<Theatre, Actor, Msg, Failure> for OneSeat {
    fn app(s: Self) -> Theatre { Theatre { believes: s.believes } }
    fn config(_s: Self) -> kvasir.actor.Config { .{ max_actors: 4, mailbox: 4 } }
    fn begin(_s: Self, r: kvasir.actor.Rehearsal<Theatre, Actor, Msg, Failure>) {
        let hall: kvasir.actor.Ref<HallMsg> = r.start(empty_hall(1))
        for _ in 0..2 { let _customer: kvasir.actor.Ref<Answer> = r.start(Actor.Customer { hall, wish: Wish { seat: 0, thinks: PATIENCE }, mood: .Waits }) }
    }
    fn check(_s: Self, now: kvasir.actor.Picture<Actor, Msg, Failure>, mut broken: Vec<str>) {
        let happy = 0u64
        for a in now.states() { if a is .Customer { mood: .Happy, .. } { happy += 1 } }
        if happy > 1 { broken.push("one seat is sold twice") }
    }
}
```

One seat, two customers, and both think for exactly as long as the hall waits. Now Kvasir plays that in every order that is possible:

```rust
test "a seat is sold once, whatever the order" {
    let f = kvasir.testkit.every_order<OneSeat, Theatre, Actor, Msg, Failure>(OneSeat { believes: false }, .{ name: "one seat" })
    f.assert_proved()
    // Without these, the proof would say nothing about late payments.
    assert f.reaches({ now => now.states().any({ a => a is .Customer { mood: .Happy, .. } }) })
    assert f.reaches({ now => now.states().any({ a => a is .Hall { seats, holds } && holds == 2 && seats[0] == Seat.Sold }) })
}
```

This takes a second or two and looks at 3,422 different situations. If it passes, the rule holds in all of them. That is a **proof** for this scene, and not a sample. Blood's own
[`verify`](https://github.com/anomalyco/blood/tree/v0.0.28/pkg/verify) does the work.

The two lines with `reaches` are as important. A rule like "never twice" also holds if nobody ever gets a seat. So the test asks whether somebody can become happy at all,
and whether a second customer can get the seat after the first one has lost it.

### Can the test fail?

A test that cannot fail is worth nothing. So we give it a hall with a mistake, one that believes everybody who pays:

```rust
test "a hall that believes everybody sells it twice" {
    let f = kvasir.testkit.every_order<OneSeat, Theatre, Actor, Msg, Failure>(OneSeat { believes: true }, .{ name: "one seat, believed" })
    verify.assert_all_break([verify.breaks("the number of the hold is ignored", f.proof, .{})])
}
```

`assert_all_break` passes only if the mistake is **found**. If you call `assert_proved` instead, Kvasir shows you a shortest way there. Here it is,
shortened a little:

```text
one seat, believed scene custom:one seat is sold twice
  3. the hall handles Hold from customer 2
  4. customer 2 handles Held { hold: 1 }
  5. customer 3 handles Started
  6. the time passes until the next deadline
  7. the hall handles Timer(0)
  8. the hall handles Hold from customer 3
  9. customer 3 handles Held { hold: 2 }
 11. customer 2 handles Timer(0)
 12. the hall handles Pay { seat: 0, hold: 1 }
 13. customer 2 handles Ticket
 17. the hall handles Pay { seat: 0, hold: 2 }
 18. customer 3 handles Ticket
```

This is exactly the [late payment](several-actors.md#the-late-payment). Nobody had to think of it.

### Keep scenes small

Two customers find nearly everything that a hundred would. Each further actor multiplies the number of situations, and after 100,000 Kvasir gives up and
says that it has proved nothing. If that happens:

- Take fewer actors, fewer messages and smaller mailboxes in `config`.
- Do not keep numbers in the state that only grow, or limit the time with [`time_passes`](../../actor/README.md#every-order).
- States and messages need `@derive(Eq, Hash, Show)`, so that two situations can be compared.

## The whole program

Finally, run everything together, with `main`'s own function and pretended threads and time:

```rust
test "the tickets program" (seed: u64) {
    let _ = seed
    let wishes: Vec<Wish> = [Wish { seat: 0, thinks: 20 }, Wish { seat: 0, thinks: 20 }, Wish { seat: 1, thinks: 200 }]
    assert provide { std.tasks.Tasks.Deterministic, std.tasks.SimClock } { evening(2, wishes, std.time.millis(400)) } == Evening { sold: 1, happy: 1, unlucky: 2 }
}
```

A test with a `seed` runs eight times, each time in another order. If one fails, Blood prints a command that repeats exactly this run.

## Which one when?

| You want to know | Use |
| --- | --- |
| What does this actor do with that message? | [By hand](#by-hand) |
| Can this rule ever be broken? | [Every order](#every-order) |
| Do all parts fit together? | [The whole program](#the-whole-program) |

There is more: `ask`, `part`, `settle_by` and others are in the [guide](../../actor/README.md#testing). Stores, links and whole clusters can be
tested the same way, without a disk or a network. Each guide has a section about that.
