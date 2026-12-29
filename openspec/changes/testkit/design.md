# Design

## Context

See `proposal.md` for the motivation. The scheduler and the actors are separate in `kvasir.actor`: a worker takes the next actor from a queue and calls one function that gives it a turn. The tests of the library already call this function themselves, to compare the code with its models. This change makes that usable for everybody.

Checked against **Blood 0.0.26** on Linux x86-64, first with a prototype and then with the finished code. The results are the finished ones. The Blood documentation it relies on: [testing](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/testing.md), [effects](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/effects.md), [ownership](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/ownership.md) and [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify).

| Question | Result |
| --- | --- |
| Can a test keep its actors in a value and go on in a straight line, with `assert`? | Yes, if the handlers come as a trait. With closures, no: a second fiber may not use `assert`, and a closure cannot be given to another closure |
| Can the test itself be an actor, and even several? | Yes. They need no state, and the scheduler never sees them |
| Can `verify` explore real actors instead of a model? | Yes. Two tellers that lose a payment are found, and six that do not are proved in 4,374 situations |
| Do programs pay for it? | No. The benchmark program is byte for byte the same |

## Goals / Non-Goals

**Goals:**

- A test reads from top to bottom, without threads, waiting or locks.
- The actors run the code of the real system, not an imitation.
- The strongest tool that Blood has, `verify`, works on an application without a model written for it.

**Non-Goals:**

- Finding mistakes in Kvasir's use of threads. A rehearsal has only one.
- Proving something about large systems. Every order is for scenes with a few actors and messages.

## Decisions

### 1. What a test looks like

```blood
test "a price in time" {
    let r = kvasir.actor.Rehearsal.open<Shop, Actor, Msg, Failure>(Shop {}, .{ max_actors: 8 })
    let store: Ref<StoreMsg> = r.start(Actor.Store { cents: 300 })
    let _ = r.me().tell(store, StoreMsg.PriceOf { customer: r.me().self_ref() })
    r.settle()
    assert r.next() is .Some(.Message(.Price(300)))
    assert r.next() is .None
    r.close()
}
```

`me` is a `Context`, the same type that a handler gets, so there is nothing new to learn for it. `next` gives the next event for the test, the same `Event` that a handler would get. `Rehearsal` is `linear`, so a forgotten `close` does not compile.

*Different from Pekko:* `BehaviorTestKit` runs one actor and records its effects, such as "has spawned". Supervision and timers do not work there. `ActorTestKit` has everything, but on real threads, so a test waits for messages, and to show that none arrives it has to wait for a while and hope. A rehearsal is one tool for both: the whole system, by hand.

### 2. The handlers come as a trait

```blood
pub trait App<A, M, F> {
    fn handle(app: Self, now: u64, mut a: A, move e: Event<M, F>, c: Context<A, M, F>) -> Result<Next, F>;
    fn decide(app: Self, a: A, f: F, past: Past) -> Directive { .Stop }
    fn renew(app: Self, move a: A) -> A;
    fn finish(app: Self, move a: A, exit: Exit<F>) -> Result<(), F>;
    fn discard(app: Self, move m: M);
}
```

These are the closures of `run_supervised`. Blood cannot store a closure that captures something, but it can store a value with a trait. An application writes this once, usually one line for each function.

Traits in Blood are pure: their functions cannot need a service. So the services for the handlers are provided inside, which a test may do:

```blood
fn handle(app: Self, now: u64, mut a: Actor, move e: Event<Msg, Failure>, c: Context<Actor, Msg, Failure>) -> Result<Next, Failure> {
    provide { RehearsalClock(now), std.sys.MemFs } { shop.handle(mut a, move e, c) }
}
```

`RehearsalClock` shows the time of the rehearsal. It stands still during an event, so `sleep` in a handler does nothing there.

*Tried first: the same closures as `run`, with the actors in a second fiber.* The test would need no trait. But then Blood regards the test's own closure as parallel, and refuses `assert` in it.

*Tried first: handing the test a closure that lets the actors go on.* Blood 0.0.26 refuses a closure as an argument of another closure.

*Alternative: use `App` for `run` as well.* Real handlers need real services, which a pure trait cannot have.

### 3. The test plays actors

The test is the root. It has a place like every actor, with a mailbox, children, watches and questions, but no state, and it is never put into a queue. `next` takes its next event with the same function that a worker uses. So the order of events, the numbering of answers and the news about children are right without any new code.

More parts are children of the test, made in the same way. `leave` ends one like any other actor: its children end first, watchers are told, and its address refuses messages.

*Alternative: probes with a mailbox of their own beside the system.* Then an address could belong to either kind, and each `tell` of the real system would have to look which.

### 4. Turns, time and order

`turn` gives one actor one event. For that the budget of a rehearsal is always 1. `settle` gives turns to the oldest in the queue until it is empty, and `settle_by` draws each choice from a `std.Tape`. A test with a tape gets seeds, replay and shorter failures from `blood test`, and `verify.property` works with it as well.

`advance` goes from deadline to deadline. At each one it rings the actor, settles, and only then goes on. So a delay that starts at the first deadline and ends before the target is seen too.

Actors that never stop sending to each other would keep `settle` going forever. It ends with a trap after a million turns. `settle_within` takes a number of turns instead, and tells whether all was quiet by then, so a test can look at who is still busy.

### 5. Every order, with the application as its own model

`verify` explores a `Model`: a state, the possible actions, and a function from one state to the next. Until now this meant to describe the application a second time. `kvasir.testkit` makes a model out of the application itself:

- The **state** is a picture of the system: each actor with its state, its mailbox and everything that it still has to be told.
- The **actions** are a turn of any actor that has something to do, and the next deadline.
- The **next state** comes from a new rehearsal, in which the steps so far and the new one are played.

The test describes a scene: how it begins, and what has to hold.

```blood
pub trait Scene<T, A, M, F> {
    fn app(scene: Self) -> T;
    fn config(scene: Self) -> Config;
    fn begin(scene: Self, r: Rehearsal<T, A, M, F>);
    fn check(scene: Self, now: Picture<A, M, F>, mut broken: Vec<str>);
}
```

Two ways that lead to the same picture are followed only once. This is what makes it feasible: six tellers with one message each can act in very many orders, but there are only 4,374 different situations.

`verify` goes through them by distance from the start, so the first mistake it finds has a shortest way. The result is its own `Proof`, so its limits, `breaks` and `assert_all_break` work as usual.

*Alternative: try all orders one after the other, without comparing.* It needs no picture and no `Eq` for messages, but the number of orders explodes. It stays as the check for the picture (decision 7).

*Alternative: copy the system instead of playing the steps again.* It would be faster, but an application could keep something outside of its actors, which a copy would share.

### 6. What a picture has to contain

If the picture leaves out something that matters, two different situations look the same, one of them is not followed, and a proof is wrong. So this is the most delicate part. It contains, for each place:

- the actor's state and phase, its generation and its parent
- its messages in order, and which of them are answers
- news about ended children and watched actors, and questions without an answer
- whom it watches, and who watches it
- its open questions, its failures and the reason why it ends
- whether it has something to do

and for the system the free places in their order, the shutdown, and every deadline as the time that is left until then. Absolute times are left out, because otherwise no situation would ever come back.

Two limits remain, and the guide names both:

- What an application keeps outside of its actors, such as a counter behind a lock, is not in the picture.
- Places and questions are numbered, and the numbers go on. So a scene that starts new actors or asks new questions again and again never comes back to an old picture. Then the limit applies, and the result is `Bounded`, not `Proved`.

States and messages need `Eq`, `Hash` and `clone`, which Blood derives. `linear` ones cannot be explored, but they can be rehearsed.

### 7. Tests and Blood features

| Feature | Use |
| --- | --- |
| `verify`: `explore`, `Model` | Every order of real actors |
| `property`, `check` | A mistake that needs a certain order is found and made smaller |
| `breaks`, `assert_all_break` | Planted mistakes in the picture and in the scenes |
| Differential tests | A rehearsal against a real run, random trees against the promises of `actor-core`, and exploring with against without comparing pictures |
| `std.Tape` | Orders that repeat and shrink |
| `linear` types | A rehearsal that must be ended |
| Traits and layers | The application's handlers, and the clock of a rehearsal |
| `--fuzz`, `--asan`, seed sweeps | Random scripts in a rehearsal |
| `checks/refused` | The forgotten `close` |

`conform` with the life cycle model was planned and left out. In a rehearsal an actor rests at once where the model has another turn, and the root is the test and not an actor with a state, so the two do not walk in step. The model still runs against the code of the scheduler. For the rehearsal, random trees of actors take its place, judged by the same rules as in a real system.

Left out as well: `linearizable` and `--tsan`, because there is only one thread. `liveness`, see the proposal. Symmetry, which would treat equal actors as interchangeable: addresses inside messages would have to be exchanged as well, and only the application knows where they are.

### 8. Where it lives

`Rehearsal` belongs to `kvasir.actor`, because it needs what is private there. What needs `verify` is a package of its own, so that no application gets `verify` through `kvasir.actor`.

### 9. What a restart means

Nothing changes for restarts. A rehearsal makes them easier to test: the delay costs no time, and the exploration shows what a restart does to messages, questions and children that are under way.

### 10. Performance

| Case | Test build | `--release` | Target |
| --- | --- | --- | --- |
| Benchmark program | Byte for byte the same | | The same |
| Six tellers, 4,374 situations | 2.5 s | 1.6 s | Under 3 s |
| Seven tellers, 14,580 situations | 4.7 s | 2.5 s | |
| Eight tellers, 48,114 situations | 20.4 s, 644 MB | 6.5 s, 643 MB | Under 30 s |

All with starting the test, on 4 virtual Xeon cores at 2.1 GHz. Comparing situations is what makes this possible: one of the small scenes of our own tests has 108 of them, and 2,810 if no two count as the same.

To keep the benchmark program the same, the start of a rehearsal has its own copy of the lines that set up a system. Sharing them made the program 1,152 bytes larger.

### 11. Found while building

- **News of a child could be lost.** An actor waits for its restart, and one of its children has ended while another is still alive. If the actor was then stopped before the restart, its old state was never told of the first child. That broke a promise of `actor-supervision`: a parent is told exactly once. The mistake was in the library since restarts exist, and fuzzing random trees in a rehearsal found it. It is corrected in `slot_orphaned`, with a regression test that fails without the correction.
- **`--fuzz` needs Blood's virtual machine**, and a test with a `Channel` runs there only if it also has tasks. So the fuzzing test starts an empty one.
- **Nine mistakes were planted in the finished code**, and the tests notice eight. The ninth keeps an ended part in a list for tidying up, which changes nothing that can be seen.

## Risks / Trade-offs

- [The picture leaves something out, and a proof is wrong] → One test for each field, and a second exploration that compares nothing.
- [The `App` of the tests and the closures of the program drift apart] → Both should only call the same functions. The guide shows it that way.
- [Scenes grow quickly: each additional teller means about three times as many situations] → The limit is part of the result. The guide says which size is reasonable.
- [Playing all steps again for each new one] → A mistake usually shows after few steps, and `verify` looks at short ways first.
- [Applications with state outside of their actors] → They can use a rehearsal. For every order, the guide says that this state is not compared.

## Open Questions

- Should a scene be able to act in the middle, for example send another message at any point? An actor that does so can play this role, so the plan leaves it out until an example needs it.
