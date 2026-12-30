# Proposal

## Why

When the program ends, everything that its actors know is gone, whether it was stopped, killed or the power failed. A restart by supervision does not help either: it can only go on with the old state, which may be what made the actor fail. An application that manages orders, accounts or sessions needs an actor to come back as it was, and to know that what it has confirmed to others is really stored.

## What Changes

- A new package, `kvasir.persist`. An actor describes what happens as events. They are stored one after another, and its state is computed from them again when it starts.
- **Nothing is confirmed before it is stored.** Answers and messages that depend on an event wait until it is on the disk. The actor itself goes on working meanwhile.
- One journal stores the events of all actors in files of one directory. Many actors share each write to the disk, which is what makes it fast.
- From time to time the whole state is stored as well, so that an actor starts quickly, and events that are not needed any more are removed.
- After a crash, everything that was confirmed is there again. A write that was cut off is recognized. Damaged files are reported and never read as if they were fine.
- `kvasir.actor`: an actor can let its messages wait until it has heard the outcome of a question. It needs this while it gets its events back.

The concept comes from Apache Pekko: [event sourcing](https://pekko.apache.org/docs/pekko/current/typed/persistence.html) and [durable state](https://pekko.apache.org/docs/pekko/1.0/typed/durable-state/persistence.html). No Pekko code is ported.

**Out of scope**

- Databases as storage. The journal is one actor with three kinds of messages, so another one can take its place later.
- Several programs, or several machines, that write to the same directory. The second one is refused.
- Searching the events of all actors, such as projections and tags.
- Undoing or changing stored events, and encryption.
- Streams whose elements arrive again after a crash. That can be built on this.

## Capabilities

### New Capabilities

- `actor-persistence`: storing events, confirming, recovery, whole states, cleaning, crashes, damage and failures of the disk

### Modified Capabilities

- `actor-asking`: an asker can let its messages wait for an outcome

## Impact

- A new package `persist` in the workspace. It needs access to files, which `kvasir.actor` still does not
- `actor`: a third answer of a handler beside "go on" and "stop"
- `testkit`: scenes with an actor whose messages wait
- A new example, a new guide and new cases in the benchmark
