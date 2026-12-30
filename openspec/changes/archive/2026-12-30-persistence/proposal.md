# Proposal

## Why

When the program ends, everything that its actors know is gone, whether it was stopped, killed or the power failed. A restart by supervision does not help either: it can only go on with the old state, which may be what made the actor fail. An application that manages orders, accounts or sessions needs an actor to come back as it was, and to know that what it has confirmed to others is really stored.

## What Changes

- A new package, `kvasir.persist`. An actor describes what happens as events. They are stored one after another, and its state is computed from them again when it starts.
- **Nothing is confirmed before it is stored.** Answers and messages that depend on an event wait until it is stored safely. The actor itself goes on working meanwhile.
- **The application chooses where the data goes.** Kvasir comes with files, SQLite, PostgreSQL and memory. Changing the store is one line, and the actors stay as they are. Anybody can add another one, and gets the tests for it.
- One journal passes on the events of all actors. Many actors share each write, which is what makes it fast.
- From time to time the whole state is stored as well, so that an actor starts quickly, and events that are not needed any more are removed.
- After a crash, everything that was confirmed is there again. Damaged files are reported and never read as if they were fine.
- `kvasir.actor`: an actor can let its messages wait until it has heard the outcome of a question. It needs this while it gets its events back.

The concept comes from Apache Pekko: [event sourcing](https://pekko.apache.org/docs/pekko/current/typed/persistence.html) and [durable state](https://pekko.apache.org/docs/pekko/1.0/typed/durable-state/persistence.html). No Pekko code is ported.

**Out of scope**

- More stores than these four. Redis, for example, can follow when Blood's package for it has matured.
- Moving data from one store to another.
- Several programs, or several machines, that write to the same store. The second one is refused.
- Searching the events of all actors, such as projections and tags.
- Undoing or changing stored events, and encryption.
- Streams whose elements arrive again after a crash. That can be built on this.

## Capabilities

### New Capabilities

- `actor-persistence`: storing events, confirming, recovery, whole states, the choice of the store, crashes, damage and failures of the store

### Modified Capabilities

- `actor-asking`: an asker can let its messages wait for an outcome

## Impact

- Four new packages: `persist`, and one each for files, SQLite and PostgreSQL. Only those three need access to files or the network, and only whoever uses one gets it
- New dependencies on Blood's own packages `kv`, `bsqlite` and `pg`
- `actor`: a third answer of a handler beside "go on" and "stop"
- `testkit`: scenes with an actor whose messages wait
- A new example, a new guide and new cases in the benchmark
