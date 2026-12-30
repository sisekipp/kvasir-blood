# Design

## Context

See `proposal.md` for the motivation. `kvasir.persist` has one journal for each store, which stores the events of all actors in batches. Each actor has its own numbers, and a whole state removes the events before it.

Checked with a prototype against **Blood 0.0.26** on Linux x86-64. The Blood documentation this relies on: [effects](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/effects.md), [testing](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/testing.md), the packages [`kv`](https://github.com/anomalyco/blood/blob/v0.0.26/pkg/kv/README.md), [`bsqlite`](https://github.com/anomalyco/blood/blob/v0.0.26/pkg/bsqlite/README.md) and [`pg`](https://github.com/anomalyco/blood/blob/v0.0.26/pkg/pg/README.md), and [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify).

## The decisions that need a look

| | Recommended | Decision |
| --- | --- | --- |
| **Who pays for it?** | Only who turns it on. Then storing is up to 20% slower, and events are stored twice | [1](#1-the-log-is-one-more-name-in-the-store) |
| **How long is the log kept?** | For ever, unless the application names its readers | [5](#5-how-long-the-log-is-kept) |
| **What if somebody turns it on later?** | The journal refuses, until the application says that the log may begin now | [6](#6-no-silent-gaps) |
| **What if an actor forgets everything?** | The log says so, but keeps the old events until they are removed | [7](#7-forgetting) |

## Goals / Non-Goals

**Goals:**

- A view is right after every crash, without any work for the application.
- Whoever only stores does not notice slow readers.
- The stores stay as they are.

**Non-Goals:**

- To replace a database for searching. A reader can fill one.
- Reading the log from another program while this one runs.

## Decisions

### 1. The log is one more name in the store

There is only one journal, and it stores one batch after the other. So the order is there already, and only has to be written down. **Each batch gets one more record with all of its events**, under a name that only the journal uses, with the next number:

| Name | Number | Content |
| --- | --- | --- |
| `account/7` | 12 | `{"Paid":{"cents":5}}` |
| `account/9` | 3 | `{"Paid":{"cents":8}}` |
| log | 41 | `account/7`, 12, its event, `account/9`, 3, its event |

- `append` stores all of it or nothing. So an event and its place in the log share the same fate, and no promise of a store has to be added.
- The interface `Store` stays the same, also for stores that others have written, and `check_store` already covers it.
- The numbers have no gaps, so a missing piece is noticed like a missing event of an actor.
- A very large batch gets several records of about 1 MiB, so that a reader never has to take more than that at once.

A **position** is the number of the record and the place in it. The application can compare and store it, and nothing else.

*Different from Pekko:* there many machines write at the same time, and the database decides about the order. Queries over several actors [rarely guarantee one](https://pekko.apache.org/docs/pekko/current/persistence-query.html). The one for relational databases orders by the time at which a transaction began, so it has to [look back for events that it has missed, and passes on duplicates](https://pekko.apache.org/docs/pekko-persistence-r2dbc/current/query.html). With one journal none of that can happen. The price is that the order ends at the store: several machines will have several logs.

*Alternative: one record for each event.* Tried. The extra cost is about three times as high, see decision 9.

*Alternative: only name and number, without the event.* Then the event would have to stay in its old place, and a whole state could not remove it. Recovery would skip it, but views and actors would have to agree on when it may go.

*Alternative: a table of its own with an index in each store.* Faster to search, but every store would need more functions with more promises, for something that a reader can build where it is needed.

### 2. A whole state does not swallow events

Today a `Saved` that stores its whole state does not send the events that are in it. With a log it has to. The first answer of the journal in a recovery says whether there is a log, so an actor does not have to be told, and nothing changes without one.

### 3. A reader asks, and the journal answers when there is something

```blood
struct Mailer { events: kvasir.persist.Reader<Msg> }
```

| | |
| --- | --- |
| `Reader.new(key, journal, after)` | Begins after this position, or with the first event |
| `next()` | The next event that is here |
| `heard(...)`, `missed(...)`, `flow(c)` | As with `Saved` |
| `is_current()` | Whether it has everything that the journal had when it last answered |

An event comes as an `Entry`: position, name, number, and `read<E>()` for the content. Actors of different kinds have different events, so the application looks at the name first. `read` fails if the content does not fit.

The reader asks for what comes after its last position. If there is something, the journal reads at most one record from the store and answers. If not, **it keeps the question and answers it after the next batch**, straight from memory. So nobody has to look again and again, an event arrives as soon as it is safe, and a reader that does not ask gets nothing. That limits what waits in memory to one record for each reader.

A question has a time limit. If nothing happens for so long, the reader simply asks again. This also is how it goes on after the journal has been started again.

The journal reads the history in the same actor that stores. So a view that catches up takes time from the writers, one record at a time. Decision 9 has a target for it.

*Alternative: a [stream](../../../stream/README.md) from the journal.* It has the same pace, but the journal would have to hold an `Outlet` for each reader, all with the same content, and a stream breaks when one end fails. A question that is asked again is simpler. A reader can be the producer of a stream, and the guide shows how.

*Alternative: the reader uses the store itself.* Then writers would be undisturbed. But a store may only be used by one at a time, and a reader could see a batch before it is safe.

### 4. A view stores its state and position together

```blood
@derive(std.Json, Copy, Eq, Hash, Show) struct Total { cents: u64 }

impl kvasir.persist.Follows for Total {
    fn follow(mut t: Self, e: kvasir.persist.Entry) -> Result<(), kvasir.persist.Unfit> { ... }
}
```

```blood
struct Sums { view: kvasir.persist.View<Total, Msg> }
```

A `View` is a reader with a state. From time to time it stores both in one record under a name of its own, as a whole state. When it starts, it reads this record and then the log from there. Between two of them it stores nothing, because the log already has all that is needed. So **every event counts exactly once, and a view costs almost nothing while it is running**.

It is the same idea as in `Saved`: the state is only changed in one function, which only calculates. During the recovery of its record messages wait with `.Await`. While it reads the log they do not, because a long history could take minutes. `is_current()` tells whether an answer is up to date, and the application decides.

For effects outside there is `Reader` with `done(position)`, which stores the position under a name. The effect comes first, so it can happen twice after a crash. The position and the pair of name and number stay the same, so the receiver can recognise it. If the receiver is a database that stores the position in the same transaction, it happens exactly once there as well.

*Different from Pekko:* [its projections](https://pekko.apache.org/docs/pekko-projection/current/jdbc.html) store results in a database, and count exactly once if it can store the offset in the same transaction. Here the usual view needs no database, only the store that is already there.

### 5. How long the log is kept

- **For ever** is the default. A new version of the application can then have a new view that begins with the first event. This is what makes a log valuable, and nobody loses something by not having read about a setting.
- **Until all named readers are done.** The journal knows their stored positions, and removes what lies before all of them, in the same batch as the next events. A name that never reads keeps everything. That is the safe side, and the journal says how far each one is.

A reader that asks for something that was removed gets an error, and not the first record that is left.

### 6. No silent gaps

The record that the journal writes for itself at every start gets one more field: from where on the log is complete. If the log is turned on for a store that has events already, or was off in between, the journal fails with `Incomplete`. The application can answer with `begin: Now`. Then views start from here, and somebody has decided it.

*Alternative: put what is there into the log at the first start.* Old events were replaced by whole states, so it could only contain states. Every view would have to know what to do with those.

### 7. Forgetting

`forget` puts an entry into the log that says so, and views take the actor out. **The old events of this actor stay in the log until they are removed.** If somebody has to delete personal data, the log should be kept only until all have read it. The guide says so clearly.

*Alternative: remove them from the log at once.* The log would have to be searched from the beginning, and each record with something of this actor would be written again. That can follow as a slow function of its own, if somebody needs it.

### 8. What a restart means

- **A view or a reader** goes on after its last stored position. `renewed()` works as with `Saved`.
- **The journal** forgets the questions that it has kept. The readers ask again after their time limit. For that to be quick, this limit is short, one second, and costs one message for each reader.
- **An event that a view cannot read** would fail again at every restart. So the error carries the position, and `decide` can stop the view instead. The other actors are not affected.

### 9. Performance

The machine was slower on this day than for the numbers in the guide, so only the relation counts. Median of three runs with 1,000 actors that each wait for each event, 4 workers, events per second:

| | Files | PostgreSQL | SQLite |
| --- | --- | --- | --- |
| Without a log | 283,000 | 95,000 | 70,000 |
| **One record for each batch** | 269,000 | 87,000 | 70,000 |
| One record for each event | 227,000 | 69,000 | 58,000 |

With ten times as many events it was 19% slower in files and 18% in SQLite, and the space went from 24 to 49 MB and from 59 to 85 MB. Reading was measured without actors: decoding a record with 1,000 events and all events in it takes 0.22 µs for each event.

| Target | |
| --- | --- |
| Without a log | No measurable difference |
| Storing with a log | At most 25% slower, with each store |
| A view that reads history from files | At least 1 million events per second |
| Storing while one view catches up | At least 60% of the usual speed |
| From stored to seen by a view that waits | Less than 0.1 ms with nothing else to do |

### 10. Tests and Blood features

| Feature | Use |
| --- | --- |
| `verify`: `explore`, `liveness` | A model of the journal with a log, a writer and two readers, with failures of each, unknown outcomes, removal and crashes. A reader never sees something unsafe, a gap or a repetition, and hears of everything in the end |
| `breaks` | Planted mistakes: shown before it is stored, a kept question that is forgotten, a batch between history and news that is missed, removed too early, position and state stored apart |
| `conform` | Journal and reader against the model |
| `kvasir.testkit` | Two accounts and a view in every order, with a failure at any point |
| `verify.property`, `--fuzz`, seed sweeps | Random courses of several lives, compared with a list. `ReachTracker` for a crash while catching up, and a removal at the edge |
| Simulated disk, `checks/kill.py` | Views over files and SQLite that lose their power, and all three stores with programs that are killed |
| `std.Json` | The records of the log, positions and views |
| `--tsan`, `--asan`, `--release` | Many writers and several views on real threads |

Left out: triggers and `LISTEN` of PostgreSQL, because the journal already knows what is new. `linear`, because a reader holds nothing that has to be given back.

## Risks / Trade-offs

- [The log grows for ever by default] → It is off by default, the guide shows the numbers, and naming the readers limits it.
- [Personal data stays in the log after `forget`] → Decision 7. The guide says it where `forget` is explained.
- [Events are stored twice] → Only with a log. Without it, a whole state could not remove anything.
- [A view that catches up slows down the writers] → One record at a time, and a target that is measured.
- [Several machines will have several logs] → That is the price of a simple order. The cluster needs a design of its own for this anyway.
