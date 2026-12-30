# Proposal

## Why

An actor that sends faster than another one can process gets its messages back when the mailbox is full. What then? Today every application has to find its own answer: drop them, keep them, or try again. Whoever moves many things from one actor to another, such as the lines of a file or the rows of a table, needs the same answer each time: the slow one sets the pace, and nothing is lost. And one message for each element is expensive when there are millions.

## What Changes

- A new package, `kvasir.stream`. A stream connects a producer with a consumer, and both are ordinary actors.
- The producer can only send what the consumer has made room for. How much is in between at most is known beforehand.
- Elements travel in batches. When little is going on, each one is sent at once. Under load the batches fill up by themselves.
- Both sides learn how it ends: everything has arrived, the producer is gone, or the consumer does not want any more.
- A stream survives the restart of an actor on either side. Only the element that made the handler fail is gone.
- Several consumers can share one producer, and each gets the next batch when it is ready. An actor can have several streams at once, for example as the middle of a chain.
- Actors with streams can be rehearsed and explored in every order, also if the stream never ends.

The concept comes from Apache Pekko: [Pekko Streams](https://pekko.apache.org/docs/pekko/current/stream/index.html) and its [back-pressure between actors](https://pekko.apache.org/docs/pekko/current/stream/actor-interop.html). No Pekko code is ported.

**Out of scope**

- A language for flows, with `map`, `filter` and graphs. Inside of an actor, that is ordinary code: a loop with an `if`. Decision 1 says more.
- Sending each element to several consumers. The first version gives each element to one of them.
- Streams into and out of code that is not an actor. A change of its own can add them.
- Elements that own something, such as a connection. The compiler refuses them.
- Elements that arrive again after a crash of the whole program. That belongs to persistence.

## Capabilities

### New Capabilities

- `actor-streams`: room, batches, order, ends, sharing, and what holds for restarts and failures

### Modified Capabilities

None. `kvasir.actor` only gets `Ref.narrow`, which makes an address for everything into one for a single kind of message.

## Impact

- A new package `stream` in the workspace, which uses only what `kvasir.actor` offers to everybody
- `testkit`: unchanged. `actor`: one new function, and `Seat.upcoming` names what comes after a restart. The tests of the new package use both
- A new example, a new guide and new cases in the benchmark
