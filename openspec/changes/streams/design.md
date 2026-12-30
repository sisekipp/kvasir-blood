# Design

## Context

See `proposal.md` for the motivation. `kvasir.actor` has what a stream needs: `tell` returns a message that was not accepted, messages from one actor to another keep their order, a mailbox survives a restart, `watch` tells of an end, and an actor can wake itself up.

Checked with a prototype of about 100 lines against **Blood 0.0.26** on Linux x86-64. The Blood documentation it relies on: [the language](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/language.md), [ownership](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/ownership.md), [performance](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/perf.md) and [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify).

| Question | Result |
| --- | --- |
| Does it need changes in `kvasir.actor`? | No. Later `Ref.narrow` was added (section 11) |
| Can a library send its own messages through the message type of the application? | Yes, with one `impl` in the application (decision 6) |
| How fast? | 130 million elements per second through a chain of three actors with one worker. A message for each element: 3 million |
| Can it be explored in every order? | Yes. Small scenes have 8 to 227 situations, among them one with a restart and one without an end |
| Did that find something? | Yes: a stream that was complete looked broken (decision 5) |

## Goals / Non-Goals

**Goals:**

- The slowest actor of a chain sets the pace, and the memory in between is limited.
- Restarts of either side lose nothing that was not already taken.
- The price of an element is that of a loop, not that of a message.

**Non-Goals:**

- Being faster than a loop. Whoever does little with each element does not need several actors.

## Decisions

### 1. A stream connects two actors

```blood
struct Doubler { numbers: kvasir.stream.Inlet<u64>, doubled: kvasir.stream.Outlet<u64> }

fn work(mut d: Doubler) {
    while d.doubled.room() > 0 {
        let .Some(n) = d.numbers.next() else { break }
        let _ = d.doubled.push(n * 2)
    }
    if d.numbers.state() == .Done { d.doubled.end() }
}
```

| `Outlet<T>`, the end that sends | |
| --- | --- |
| `Outlet.new(key, size, consumers = 1)` | Batches of up to `size` elements for so many consumers |
| `room()`, `push(x)` | How many can be added now, and adding one. Without room it comes back |
| `end()` | No more elements |
| `state()` | `.Open`, `.Done` when everything was sent and all consumers know that this was all, or `.Lost` when nobody is left. After the last two, the actor can stop |

| `Inlet<T>`, the end that receives | |
| --- | --- |
| `Inlet.new(key, from, window)` | Allows `window` batches on their way |
| `next()` | The next element, if there is one |
| `state()` | `.Open`, `.Done` or `.Lost`. Not before the last element was taken |
| `cancel()` | Gives up |

*Different from Pekko:* there a stream is a description made of `Source`, `Flow` and `Sink`, which is [run by actors behind the scenes](https://pekko.apache.org/docs/pekko/current/stream/stream-flows-and-basics.html). Its operators are values with functions in them.

- **Blood's closures are not values.** One that captures something can only be passed to a call, not kept in a struct ([rule 13 on ownership](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/ownership.md)). A `map` that belongs to a description could not be stored.
- **It is not needed.** `map`, `filter`, `take`, `grouped` and `scan` are a line in a loop, and Blood compiles this loop into one piece. Pekko has to [fuse](https://pekko.apache.org/docs/pekko/current/stream/stream-flows-and-basics.html) its operators for that.
- **What is left is the hard part:** the way from one actor to another. And as both ends are ordinary actors, everything that Kvasir has works for them as well: supervision, watching, timers, rehearsals, every order.

### 2. Room is a basket

The consumer has `window` baskets. It sends an empty one to the producer, and this is the right to send one batch. The producer puts its elements in and sends it back. When the handler has taken the last element, the basket is empty again and goes on its next journey.

- **The limit needs no counting.** There are never more batches than baskets.
- **No memory is allocated** once the baskets have grown to their size, because they are used again.
- **No numbers.** There is nothing that goes up forever, so situations come back, and an endless stream can be explored completely.
- **Small batches come by themselves.** If a basket is there, whatever has been added is sent after the event. If not, elements collect until one arrives.

*Alternative: a question for each batch*, with `ask`. Its answer is accepted even by a full mailbox, which is tempting. But it needs a time limit, so an idle stream would ask again and again, and each question has a new number: the first idle stream would make `every_order` endless. And a restarted actor hears nothing of its old questions, so answers that are already in its mailbox would be lost.

*Alternative: the consumer says how many elements it wants*, as in [Reactive Streams](https://www.reactive-streams.org/). That is one more number on both sides, and the memory would still have to come from somewhere.

*Different from Pekko:* `ActorSink.actorRefWithBackpressure` waits for an acknowledgement [after each element](https://pekko.apache.org/docs/pekko/current/stream/actor-interop.html).

### 3. Full mailboxes

Baskets go through ordinary mailboxes, which others can fill up. Then `tell` returns the basket with everything in it. It is kept, and tried again after the next event of this actor, or after a millisecond at the latest. For that, each end of a stream has the number of a timer, `key`, which the application chooses as for its own timers. The timer is only set when a basket has come back, so a stream at rest costs nothing.

If the timer is refused because the actor has too many, `flow` returns this, and the handler can fail with it.

### 4. One call after each event

```blood
match move e {
    .Message(.Pull(p)) => d.doubled.pulled(move p)
    .Message(.Batch(b)) => { let _ = d.numbers.arrived(move b) }
    .WatchedEnded { id } => { d.numbers.gone(id); d.doubled.gone(id) }
    _ => {}
}
work(mut d)
if d.numbers.flow(c).is_err() || d.doubled.flow(c).is_err() { return .Err(.TooManyTimers) }
if d.doubled.state() != .Open { return .Ok(.Stop) }
```

Only `flow` sends anything. The other functions change values and need no context, so they can be tested alone. Because everything goes through the same end of the handler, it does not matter which event has made room or brought elements.

*Alternative: `push` sends at once.* Then batches would have one element each when there is room, and a loop could not fill them.

### 5. Ends

The producer sends the end behind its last batch, to every consumer. It needs no basket for that. If a mailbox is full, it is tried again, and `state()` is only `.Done` when everybody has it.

If a producer is gone, its last batches can still be in the consumer's mailbox. The consumer learns of its end early from `watch`, whose news goes before messages. Then the inlet sends a mark to its own actor. A basket that comes back as `Stopped` says nothing yet: the producer may still be in its last event, and send more. The mark arrives behind everything that the producer has sent. If the end is there first, the stream was complete. Otherwise it is broken.

*The prototype did without this at first.* The benchmark ended with a broken stream in 8 of 12 runs, because the producer had stopped while its last batch was still waiting. The scenes in every order find it at once, and prove the version with the mark.

`watch` is necessary as well: a consumer whose baskets are all at the producer has nothing to send, and would wait forever. In a scene without it, this is the shortest way to a mistake. The outlet watches its consumers for the same reason.

### 6. The message type of the application

Baskets travel as messages of the application. It has a variant for each direction, and each type of element says once which ones:

```blood
struct Number { n: u64 }
impl kvasir.stream.Element<Msg> for Number {
    fn pull(move p: kvasir.stream.Pull<Number>) -> Msg { Msg.Pull(move p) }
    fn batch(move b: kvasir.stream.Batch<Number>) -> Msg { Msg.Batch(move b) }
}
```

From this the library derives `Protocol` for both, so an address of a producer is a `Ref<Pull<Number>>`, and only takes baskets of this type.

The elements have to be types of the application, because Blood only allows an `impl` where the trait or the type is at home. A struct around a number costs nothing. *The first version had it the other way round*, as `impl Carries<u64> for Msg`. But Blood allows only one `impl` of a trait for a type, whatever its arguments are, so an application could only have had streams of one type.

A batch carries the `key` of its inlet. So an actor with several inlets of the same type knows where it belongs. An actor with several outlets needs different types of elements, because a basket only knows the actor. *This can be changed later* by a key in the other direction.

### 7. Sharing a producer

The outlet keeps the empty baskets in the order in which they came, whoever has sent them. So the next batch goes to the consumer that has waited longest, and a slow one only gets what it has room for. This is how work is shared among several workers, as in Pekko's [`Balance`](https://pekko.apache.org/docs/pekko/current/stream/operators/Balance.html). The order between them is lost.

The producer has to know how many consumers there will be. Otherwise a short stream is over before the last one has begun, and that one would find a producer that has ended without a word. A consumer that ends before its first event stays unknown, and then the producer waits. Their parent has to stop it.

If a consumer has ended, its baskets are thrown away, and a batch that comes back goes to the next one. Batches that were already in its mailbox go to `discard`.

### 8. What a restart means

- **Mailboxes stay**, so baskets on their way arrive, full or empty.
- **The two ends are part of the state.** `renew` gets the old state and takes them along with `renewed()`. The elements inside are still there. What the handler has taken with `next()` is its own business. That is the same rule as for messages.
- **Timers and watches have ended**, as always. After `Started`, `flow` begins again: it watches again and tries again what came back.

If `renew` throws an end away instead, its baskets are gone, and the stream stands still. The guide says so, and `every_order` finds it. *A `linear` type would let the compiler find it*, but then no actor with a stream could be copied, and every order needs copies. Being able to check whole scenes is worth more.

*Different from Pekko:* the supervision of an operator can [drop an element and go on](https://pekko.apache.org/docs/pekko/current/stream/stream-error.html), with or without its state. In Kvasir, `decide` does this for the whole actor: `Resume`, `Restart` or `Stop`.

### 9. Tests and Blood features

| Feature | Use |
| --- | --- |
| `verify`: `explore`, `liveness` | A model of one producer and two consumers with small mailboxes, restarts, ends and a consumer that leaves. 819,592 states. No basket is lost or doubled, elements arrive once and in order, and every stream comes to its end |
| `breaks` | Planted mistakes: a refused batch that is dropped, a basket that is sent twice, an end before the last batch, a producer whose end counts too early, one whose end nobody notices, a restart without a new try, a consumer that has left and still gets batches |
| `conform` | The code against this model, step by step |
| `kvasir.testkit` | Real actors in every order: a chain, a shared producer, a restart of either side, a broken stream, one without an end |
| `verify.property`, `--fuzz` | Random chains with random sizes, failures and strangers that fill the mailboxes, compared with a list |
| `ReachTracker` | They must contain a refused batch, a refused basket, a restart with elements waiting and a producer that ends with batches on their way |
| Virtual time | Tries after a full mailbox, without waiting |
| Budgets | No allocations once the baskets have grown |
| `type … where` | `size` and `window` are at least 1, checked when compiling |
| `--tsan`, `--asan` | Streams on real threads |
| Effects | The clock is a service of the caller, only for the try after a full mailbox |

Left out: `linear` types (decision 8). `linearizable`, because each end belongs to one actor, and what is between them is a mailbox that was checked before. `std.sync.Channel`, because a full one holds up a thread. `std.Iter`, because its `next` may not need any services. `Unsafe` and FFI.

### 10. Performance

On 4 virtual Xeon cores at 2.1 GHz, 2 baskets each, with the finished library. An element is a number, and each actor does one addition with it. In million elements per second:

| Case | 1 worker | 2 | 4 |
| --- | --- | --- | --- |
| 1 chain of three actors, batches of 256 | 131 | 59 | 37 |
| 8 chains of three actors, batches of 256 | 130 | 184 to 250 | 290 to 366 |
| 8 chains of three actors, batches of 16 | 17 | 24 to 30 | 37 to 44 |
| 1 producer and 1 consumer with 1 µs of work | 0.94 | 0.94 | 0.94 |
| 1 producer and 4 consumers with 1 µs of work | 0.94 | 1.85 | 3.6 to 3.7 |
| 8 pairs with a message for each element, no stream (prototype) | 3 | 5 | 8 |

A single chain with almost no work is slower with more workers. Its actors then run on different cores, and wake each other for every batch. That is the price of any stage of its own, and it pays off when a stage does more work than the handover costs. More baskets help with four workers (64 with 8 baskets, in the prototype).

| Case | Target | Result |
| --- | --- | --- |
| One chain, one worker, batches of 256 | At least 100 million/s | 131. The first version had 97, because `room()` calculated too much for each element |
| 8 chains, 4 workers | At least 2 times one worker | 2.2 to 2.8 times |
| One producer and 4 consumers with 1 µs of work for each element, 4 workers | At least 3 times one consumer with one worker | 3.8 to 3.9 times |
| Allocations for each batch, after the start | None | None in the handlers, with a budget of zero |
| Actors without streams | No change | No difference beyond the noise |

### 11. Found while building

- **A consumer could count twice.** A basket of a consumer that has ended can still be in the producer's mailbox, behind the news of its end. It looked like a new consumer, so a stream for two could be over although the second one had never been heard of. `conform` found it, by comparing the code with the model step by step. Now the first message of each inlet says that it is the first.
- **Leaving twice was not leaving.** If the producer's mailbox was full, `cancel()` kept in mind to tell it later. A second `cancel()` before that forgot it again, and the producer went on waiting. The random streams found it.
- **An application could only have streams of one type.** That came to light with the first real example (decision 6).
- **`Stopped` is not the end of a stream** (decision 5). The model showed it with a producer that sends its last batch after its mailbox has closed.
- **One batch for each event was not enough.** With several baskets waiting, one of two consumers could get everything. Now `room()` counts all baskets that are there, and `flow` fills all of them.
- **Each end needs a timer of its own**, and an actor can have as many timers as its mailbox has places. With a mailbox for a single message, an actor in the middle of a chain fails with `TooManyTimers`. The guide names it.
- **`kvasir.actor` got `Ref.narrow`.** Whoever starts an actor with an address for all of its messages could not connect a stream to it.
- **51 mistakes were planted in the finished code.** At first the tests missed eight. Five more tests were added. Now 49 are noticed, and the other two do not change what happens: both only affect a mark that nobody looks at after the end.
- **The code follows the model in every step**, in a version with 9,416 states. Models with four of the planted mistakes are noticed as different.

Each scenario of the specification has a test in `stream/stream_tests.blood`, `stream/order_tests.blood` or `examples/words_tests.blood`.

## Risks / Trade-offs

- [Handlers have to pass on four kinds of events] → The guide has one pattern to copy, and `every_order` finds what was forgotten. If it turns out to be a burden, a function can sort the events later.
- [Every batch in a mailbox is one message, however large its elements are] → `size` limits the number of elements, not their bytes. The guide names it.
- [Whoever ignores `room()` gets elements back] → `push` returns them, so nothing is lost in silence.
- [A consumer that fails for good takes the batches in its mailbox with it] → They go to `discard`. Only a confirmation after processing could avoid that, with copies at the producer and elements that arrive twice. That fits persistence better.

## Open Questions

None.
