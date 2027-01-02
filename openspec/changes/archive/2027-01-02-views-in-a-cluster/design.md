# Design

Checked against Blood 0.0.28: [`pkg/pg`](https://github.com/anomalyco/blood/blob/v0.0.28/pkg/README.md), and PostgreSQL 16.

## Context

Today a journal numbers the records of the log itself. It is the only one that writes, so it knows the next number. In a shared store there are several journals, each with a connection of its own, and each group of actors has a term that refuses whoever was replaced.

Readers rely on one thing: if a record is visible, then all records with smaller numbers are visible as well. That is hard with several writers. A number that is taken early can become visible late, and a reader that has gone past it never sees it. This is a [well-known trap](https://event-driven.io/en/ordering_in_postgres_outbox/) with sequences of PostgreSQL.

## Goals and non-goals

Goals: one order, no gap and no repetition, no waiting for other programs, at most 20 % slower than a shared store without a log, and readers and views that do not change. Non-goals are in the [proposal](proposal.md).

## Decisions

### 1. The number is given out at the very end, under a lock that waits for no disk

A batch goes to PostgreSQL in this order:

```text
BEGIN
  check the terms, store events and states          as today
  synchronous_commit = off                          for this transaction only
  take the lock of the log, take the next number, insert the record
COMMIT                                              the lock is gone, and nothing is on the disk yet
a tiny second transaction, with the usual commit    now everything before it is on the disk
```

The lock is an advisory lock that ends with the transaction. The part from the lock to `COMMIT` is one message, so a program that freezes or dies cannot keep the lock. And it contains no wait for the disk, which is by far the longest part of a commit.

The second transaction makes it safe. PostgreSQL [replays transactions in the order in which they were committed](https://www.postgresql.org/docs/current/wal-async-commit.html), so when it is on the disk, everything before it is there, too. Programs share these flushes as they do today. With a standby that replicates synchronously it waits for that as well. Only then the journal confirms.

- **A reader could see an event that is not safe yet**, because another program has committed it a moment ago. So a journal that finds records of others does the same second transaction before it hands them out.
- **The order of an actor that moves** follows from the terms: the new owner claims the group, and this waits until a batch of the old one has ended.
- **No deadlock**: everybody locks the terms first, in one order, and the log last.

Alternatives, with the numbers [below](#measured):

- *An ordinary commit with the lock.* The simplest way. Then only one program at a time can wait for its disk, and with 2 ms for that there are 300 to 400 batches per second in the whole cluster, however many programs there are.
- *A log for each group.* As fast, but there is no order between the groups. Each view would have to read hundreds of logs, and its position would be a list. Pekko does something like this with its slices. It is what we would need to split a view over several programs.
- *Ordering by transaction number*, and only reading below the oldest one that is running. No lock at all. But one long transaction of anybody on the same server stops all views, and after moving the database to another server the numbers begin anew.
- *Somebody who puts the events in order afterwards.* One more actor that can fail, and one more commit until a view knows something.

### 2. The store gives out the number

`Change` gets one more case, `Next { name, body }`: a record with the next number of this name. Only the store can know it. `append` itself stays as it is, and the journal reads the log back like everybody else. So its own readers see the same order as all others, and there is only one way to get it wrong.

Only a store that `shares` gets a `Next`. Files and SQLite have one program, and there the journal goes on counting by itself. The store in memory can do both, for tests with two journals, and `check_store` tries it with every store that several programs share.

### 3. Other programs are noticed by looking

A reader that has everything leaves its question with the journal, as today. In a shared store the question ends after a tenth of a second, and the reader asks again. Then the journal looks for the next record, which is one search in an index. So a waiting view costs ten small queries per second. `Logging { look_every: … }` changes that.

*Alternatives:* `LISTEN` and `NOTIFY` of PostgreSQL would need a connection that waits, and Blood's `pg` has nothing for that. Messages between the programs would be faster, but need `remote` in `persist`, and looking would still be needed for lost ones. Pekko does both, and looks every few seconds.

### 4. The log is a matter of the store

Whether there is a log is a record in the store, with a term like the one of a group. Every batch relies on that term, in the same query that checks the groups. Every batch belongs to a group of its own, the writers of the log, and turning the log on claims it with a greater term. This waits for batches that are on their way, and the next batch of every other program fails with `Outdated`. Its journal looks, sees the log, and stores the batch again with it. No actor notices.

Kvasir 0.4 and before knows nothing of this term, and would leave gaps. Two things prevent that:

- Programs from now on hold a second lock of their own. If there are more holders of the first one than of the second one, an old program is running, and turning on fails with a reason.
- Once the log is on, a trigger on the table refuses every insert of a connection that has not said that it knows the log. It runs once for each statement, and not for each row. Turning on locks the table for a moment, so nobody is in the middle of storing.

So an update to a version with a log has two steps: first every program gets the new Kvasir, and then one after the other asks for the log.

### 5. Who needs the log is a matter of the store, too

`Logging.until` adds its names to a list in the store. `Logging.without` removes some. Without this, an old program with a shorter list would remove what a new view has not read. Whoever stores a position looks at all others, and removes what all have read, in steps of 16 records. A change of the list raises the term of the writers as well. So nobody removes anything by a list that is not true any more.

### 6. A view in a cluster is an ordinary actor

It is in `Settings.always`, so it runs once. `View.new` and `Reader.named` take the title that the cluster hands out, and give it to the `Saved` inside. The rest exists already. A view that only lives in memory can run in every program, with a `Reader` without a name.

## Measured

PostgreSQL 16 on a machine with 4 virtual cores, where a flush takes about 0.1 ms. Batches of 10 events per second, from so many connections at once, each of which waits for its batch. These are queries without Kvasir, to choose between the ways:

| | 1 | 3 | 8 | 32 |
| --- | --- | --- | --- | --- |
| Without a log | 5,200 | 11,600 | 18,600 | 22,600 |
| One log, ordinary commit | 3,500 | 7,200 | 5,500 | 3,600 |
| **One log, short lock** | 3,100 | 6,900 | 9,900 | 10,700 |
| A log for each of 10 groups | 3,300 | 7,000 | 11,200 | 13,100 |

The same if each flush takes 2 ms more, like the disk of an ordinary server:

| | 1 | 3 | 8 | 32 |
| --- | --- | --- | --- | --- |
| Without a log | 375 | 1,117 | 2,951 | 9,075 |
| One log, ordinary commit | 370 | 316 | 389 | 309 |
| **One log, short lock** | 364 | 1,039 | 2,741 | 8,252 |
| A log for each of 10 groups | 364 | 1,033 | 2,546 | 9,332 |

A journal has one batch at a time, so the columns are numbers of programs. A batch has up to 16,384 changes, and grows when the store is slow. So fewer batches do not mean as many fewer events.

On this quick disk, the log costs 40 % of the small batches with 1 or 3 programs. We expect much less with real batches, as with one program, where the log costs 5 to 10 %.

### With Kvasir

1,000 actors in each program, each of which waits for each event, 500 events each. Million events per second, all programs together, three runs for three programs and two for one:

| | 1 program | 3 programs |
| --- | --- | --- |
| 0.4.0 | 0.15 to 0.16 | 0.33 to 0.39 |
| This version without a log | 0.16 | 0.36 to 0.41 |
| With a log | 0.14 to 0.15 | 0.34 to 0.37 |
| With a log and a view | 0.11 to 0.13 | 0.27 to 0.33 |

So the log costs about 10 %, and the goal holds. The view costs as much again, because it works on the same 4 cores as everybody else. A single actor that waits for each event is not in the goal, and it pays more: 0.7 to 0.8 ms instead of 0.45 ms, for the second commit. An event of another program is in the view after 51 ms on average, half of the time between two looks.

A server that was stopped in the middle without a farewell: 28,426 batches were confirmed, and the log had all of them, 28,428 without a gap.

## Restarts

- **A view that fails** starts again with its last stored state, and reads from there. At most 10,000 events are read twice, and count once.
- **A journal that fails** opens the store again and finds out where the log is. If nobody knows whether the last batch is stored, its actors recover, as today.
- **A program that was replaced** cannot store anything for the view. The title refuses it, and the view stops there.

## Blood features

Used: `linear struct` for the connection, `shareable service` and layers, `defer`, `std.sim` for a store that fails, `verify` for the order of several writers, with the model checked against the real journal, `verify.property`, and planted mistakes. Left out: `comptime`, because nothing here is known when compiling.

## Risks

- **The second transaction is forgotten somewhere.** Then events could disappear after they were confirmed. `checks/crash.py` stops PostgreSQL hard while three programs store, and compares. Without the second transaction it finds payments that were called safe and are gone.
- **One log is a limit for the whole cluster.** About 10,000 batches per second here. A batch of 100 events means a million events, and a single view does not read more than 3.5 million. Whoever needs more needs several logs, which is what Pekko has slices for.
- **Turning on by accident.** The log doubles what is stored. So only `Journal.logged` does it, and the guide says what it means.
