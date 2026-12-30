# Proposal

## Why

A persistent actor knows everything about itself, and nothing about the others. Nobody can answer "how much money is in all accounts?" or "which orders are open?" without asking every single actor, also those that are not running. And nothing can react reliably to what happens in all of them, for example with an e-mail after each payment. The events are stored, but each actor's are on their own, and older ones are removed.

## What Changes

- **A journal can keep a log**: all events of all its actors, in the one order in which they were stored. It is off unless the application asks for it.
- **A view** is an actor whose state follows from the events of all others: a sum, a list, an index. It stores its state and how far it has read together, so after a crash it goes on exactly there. No event is missing in it, and none is counted twice.
- **A reader** is the part below, for whoever wants to do something with each event, such as sending it somewhere. It gets every event at least once, with its position.
- Both read what is old and then what is new, without a gap and without asking again and again. A reader that is slow holds up nobody.
- The application decides how long the log is kept: for ever, or until all readers that it names are done with it.
- It works with every store, also with those that somebody has written, because the interface of a store stays the same.

The concept comes from Apache Pekko: [Persistence Query](https://pekko.apache.org/docs/pekko/current/persistence-query.html) and [Projections](https://pekko.apache.org/docs/pekko-projection/current/eventsourced.html). No Pekko code is ported.

**Out of scope**

- Several machines, and dividing the work of one view among several actors. That comes with the cluster.
- A language for queries. Whoever needs that can write the events into tables with a reader.
- Reading only certain events. A reader gets all and skips what it does not need. If that turns out too slow, a filter in the journal can follow.
- Events that were stored before the log was turned on.
- Removing the events of a single actor from the middle of the log.

## Capabilities

### New Capabilities

- `actor-projections`: the log of a journal, its order, readers, views, how long it is kept, and what holds after failures

### Modified Capabilities

None. Without a log, everything stays as it is.

## Impact

- `kvasir.persist`: the journal, `Saved` for events that a whole state would replace, and new files for readers and views. The packages of the stores do not change
- An example, a chapter in the guide, and cases in `persist_bench`
