# kvasir.stream

Many elements from one actor to another, at the pace of the slower one. This is the guide. The
[design](../openspec/changes/archive/2026-12-30-streams/design.md) explains why it is built this way. You should know
[actors](../actor/README.md) first.

[A stream](#a-stream) · [The handler](#the-handler) · [Connecting them](#connecting-them) · [How it ends](#how-it-ends) ·
[Sharing the work](#sharing-the-work) · [Failures](#failures) · [Batches](#batches) · [Limits](#limits) · [Testing](#testing)

If an actor sends faster than another one can work, the mailbox gets full and the messages come back. With a stream that does not
happen:

- **The slow one sets the pace.** A producer only gets room for what its consumer can take. Along a chain, the last actor slows
  down the first.
- **Nothing is lost, nothing comes twice, and the order stays**, also with full mailboxes and after a restart.
- **Everybody learns how it ends:** complete, or broken.
- **It is fast.** Elements travel in batches, about 130 million per second through three actors on one core. A message for each of
  them manages about 3 million.

There is no language of its own for flows. `map` and `filter` are a line in a loop, and both ends are ordinary actors.

## Add it

```rust
Package {
    name: "my.app"
    deps: [
        Dep { name: "kvasir.actor", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.1.0", path: "actor" }, caps: [.Clock, .Scheduler] },
        Dep { name: "kvasir.stream", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.1.0", path: "stream" }, caps: [.Clock, .Scheduler] },
    ]
    caps: [.Scheduler, .Clock, .Stdio]
}
```

## A stream

It has two ends. The producer has an `Outlet<T>` in its state, the consumer an `Inlet<T>`. In this guide one actor reads lines,
three count the words in them, and one adds everything up. So a counter has one of each:

```rust
struct Counter { lines: kvasir.stream.Inlet<Line>, counts: kvasir.stream.Outlet<Count> }
```

The elements are types of your own. A struct around a number costs nothing:

```rust
/// What flows in the two streams: lines, and the number of words in each.
struct Line { text: str }
@derive(Copy) struct Count { words: u64 }
```

A stream uses the messages of your application, with one variant for each direction. The element says which ones:

```rust
enum Msg {
    WantLines(kvasir.stream.Pull<Line>), Lines(kvasir.stream.Batch<Line>),
    WantCounts(kvasir.stream.Pull<Count>), Counts(kvasir.stream.Batch<Count>),
}
impl kvasir.stream.Element<Msg> for Line {
    fn pull(move p: kvasir.stream.Pull<Line>) -> Msg { Msg.WantLines(move p) }
    fn batch(move b: kvasir.stream.Batch<Line>) -> Msg { Msg.Lines(move b) }
}
impl kvasir.stream.Element<Msg> for Count {
    fn pull(move p: kvasir.stream.Pull<Count>) -> Msg { Msg.WantCounts(move p) }
    fn batch(move b: kvasir.stream.Batch<Count>) -> Msg { Msg.Counts(move b) }
}
```

A `Pull` goes to the producer and is an empty basket: the right to send one batch. A `Batch` comes back with elements in it. You
only pass them on.

## The handler

This is a whole actor in the middle of a chain. It always has the same three parts: tell the ends what has happened, do the work,
let it flow.

```rust
fn Counter.handle(mut w: Counter, move e: kvasir.actor.Event<Msg, Failure>, c: kvasir.actor.Context<Actor, Msg, Failure>) -> Result<kvasir.actor.Next, Failure> needs { std.sys.Clock } {
    match move e {
        .Message(.Lines(b)) => { let _ = w.lines.arrived(move b) }
        .Message(.WantCounts(p)) => w.counts.pulled(move p)
        .WatchedEnded { id } => { w.lines.gone(id); w.counts.gone(id) }
        _ => {}
    }
    // As long as the next actor has room, take one, count, pass it on.
    while w.counts.room() > 0 {
        let .Some(line) = w.lines.next() else { break }
        let _ = w.counts.push(Count { words: std.text.split_whitespace(line.text).len() })
    }
    if w.lines.state() == kvasir.stream.Flow.Done { w.counts.end() }
    // A stream that breaks here is broken for the next actor as well.
    if w.lines.state() == kvasir.stream.Flow.Lost { return .Err(.Broken) }
    if w.lines.flow(c).is_err() || w.counts.flow(c).is_err() { return .Err(.TooManyTimers) }
    if w.counts.state() == kvasir.stream.Flow.Open { .Ok(.Continue) } else { .Ok(.Stop) }
}
```

| `Outlet<T>` | |
|---|---|
| `Outlet.new(key, size, consumers = 1)` | Batches of up to `size` elements for so many consumers |
| `room()` | How many elements can be added now |
| `push(x)` | Adds one. Without room it comes back |
| `end()` | There will be no more |
| `state()` | `.Open`, `.Done` or `.Lost`. After the last two, the actor can stop |

| `Inlet<T>` | |
|---|---|
| `Inlet.new(key, from, window)` | From this producer, with up to `window` batches on their way |
| `next()` | The next element, if there is one |
| `state()` | `.Open` until the last element was taken. Then `.Done` or `.Lost` |
| `cancel()` | Gives up. What still arrives is dropped |

Both have `flow(c)`, which does everything that has to be sent. **Call it at the end of every event**, also of `.Started`. `key`
is the number of a [timer](../actor/README.md#timers), with which this end tries again after a full mailbox. No two ends of an
actor may have the same one.

## Connecting them

A consumer needs the address of its producer, so start the producer first:

```rust
    let from: kvasir.actor.Ref<kvasir.stream.Pull<Line>> = start(c, .Reader(Reader { text: move text, next: 0, lines: kvasir.stream.Outlet.new(OUT, 64, COUNTERS) }))?
    for i in 0..COUNTERS {
        let counter: kvasir.actor.Ref<kvasir.stream.Pull<Count>> = start(c, .Counter(Counter { lines: kvasir.stream.Inlet.new(IN, from, 2), counts: kvasir.stream.Outlet.new(OUT, 64) }))?
        t.counts.push(kvasir.stream.Inlet.new(IN + i, counter, 2))
    }
```

If you have an address for all messages of an actor, `narrow()` makes one for a stream out of it.

The whole program is [`examples/words.blood`](../examples/words.blood):

```sh
$ blood run kvasir.examples.words.main
300000 words
```

## How it ends

| | Producer: `Outlet.state()` | Consumer: `Inlet.state()` |
|---|---|---|
| The producer called `end()` | `.Done` when all elements were sent and everybody knows | `.Done` |
| The producer has ended without it | | `.Lost`, after everything that was sent |
| All consumers have ended or called `cancel()` | `.Lost` | `.Cancelled` if it was `cancel()` |

- **Stop the producer when its state is not `.Open` any more**, not right after `end()`. Its last elements would never be sent.
- **Pass a broken stream on.** An actor in the middle that sees `.Lost` should fail, and not call `end()`. Otherwise it looks
  complete to the next one.
- **`gone(id)` is needed on both sides**, for `.WatchedEnded`, and for `.ChildEnded` if the other actor is a child. Without it a
  consumer waits forever for a producer that has died.

> [!IMPORTANT]
> A producer waits until it has heard of as many consumers as you have said. If one of them ends before its first event, the
> producer cannot know that. Their parent does, and has to stop the producer.

## Sharing the work

Several consumers can have the same producer. Each batch goes to the one that has waited longest, so a slow one gets less. Say how
many there will be: `Outlet.new(key, size, 3)`. Otherwise a short stream could be over before the last one has begun. The order
between consumers is lost.

If a consumer ends, the others go on. What was already in its mailbox is lost with it and goes to `discard`.

An actor can have several inlets, also of the same type. `arrived` returns a batch that belongs to another one, so you can offer it
to one after the other. For several outlets the elements need different types.

## Failures

The two ends are part of the state. If the actor is [started again](../actor/README.md#supervision), take them along in `renew` and
call `renewed()` on each. Then the stream goes on: what waits in them and in the mailbox is still there, and only what the handler
had already taken is gone. The other side notices nothing but a pause.

> [!CAUTION]
> If `renew` makes a new `Inlet` instead, the elements in the old one are gone. A new `Outlet` knows none of its consumers, and the
> stream stands still. A test in [every order](../actor/README.md#every-order) finds that.

## Batches

If a consumer waits, an element is sent at the end of the event in which you add it. If not, elements collect until a basket
comes. So batches are small when there is little to do, and full under load. Nothing ever waits for a batch to fill up.

| Chain of three actors, million elements per second | 1 worker | 2 | 4 |
|---|---|---|---|
| One chain, batches of 256 | 131 | 59 | 36 |
| 8 chains, batches of 256 | 130 | 240 | 300 to 370 |
| 8 chains, batches of 16 | 17 | 30 | 38 |

A single chain that does almost nothing is slower with more workers, because its actors wake each other for every batch. An actor
of its own pays off when it has work to do: with 1 µs for each element, four consumers on four workers are almost 4 times as fast as one.

At most `size × window` elements are on their way to a consumer, and at most as many wait in its producer. That is also the memory it
takes. The baskets go back and forth, so nothing is allocated once they have grown.

## Limits

- Elements cannot own anything, such as a connection. The compiler refuses `linear` ones.
- `size` counts elements, not bytes.
- A mailbox needs at least as many places as its actor has ends of streams, because each of them needs a timer. Otherwise `flow`
  returns an error.
- An element that was taken when the actor failed does not come again.

## Testing

Everything about [testing actors](../actor/README.md#testing) holds here as well. A stream at rest does nothing and has no numbers
that go up, so scenes with streams can be explored in every order, even if they never end.
[`examples/words_tests.blood`](../examples/words_tests.blood) plays the producer and the consumer of a counter by hand.
