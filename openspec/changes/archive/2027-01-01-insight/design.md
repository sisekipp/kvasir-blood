# Design

Checked against Blood 0.0.28.

## 1. What is already there

`System` counts the discarded messages and the restarts of all actors together, and hands them out when the run has ended. A slot knows how many messages wait, its phase, and after a failure how many there were in a row. What is missing is a way to read this from outside, and two numbers: what an actor has processed and what it has refused.

`Picture` shows the actors of a rehearsal. It copies every state and message, so it is not for a running program.

## 2. Who measures

There are two ways. Either the actors measure themselves, or somebody looks at them.

If they measure themselves, every turn reads the clock twice. We tried it: a message between two actors takes 20 to 50 % longer (see [8](#8-performance)). This would pay for exact times that nobody reads most of the time.

So somebody looks. The actors only leave two notes that cost next to nothing, and everything with time in it is done by the observer. What this cannot see is a single message that was slow between two glances. The share of the time in [5](#5-the-observer) shows an actor that is a little too slow every time.

## 3. What the actors note down

**One number for each worker.** When a worker begins a turn, it writes the place of the actor and the number of the turn into one 64-bit atomic, and zero when it is done. Both are in one number, so a reader never sees the place of one turn with the number of another. Each has a cache line of its own.

If two glances find the same number, the worker was in the same turn all the time in between. This is how the observer finds a stuck actor without a clock in the worker. The number of the turn has 32 bits, so it comes back after four billion turns of the same worker, which takes minutes at least. To be mistaken, a glance would have to hit exactly this turn, at the same place.

**Eight bytes for each place.** The processed events and the refused messages, 32 bits each. They stand next to the lock of the slot, and not in the slot: that has to stay in registers, and we know that one more small field makes every message slower. A list of their own was slower as well ([12](#12-what-came-out)). Only the worker that runs the actor writes the first number, before each call of the handler and with an ordinary store. The senders add to the second one, but only if they are refused, which is the rare way.

The first number must be written while the worker still has the actor. In our trial it was written at the end of the turn, when another worker may already run the same actor, and one of the two could be lost.

Both numbers may overflow. The observer uses only the difference between two looks, which is right as long as fewer than four billion events lie in between. `retire` sets them to zero under the lock of the slot, together with the new generation.

**Restarts** go into the box that a slot has after its first failure. An actor that never fails pays nothing.

## 4. Looking

```
sys.look(place, now, kind)            // the actor in this place, if there is one
sys.places()                          // how many places there are
sys.workers()                         // what each worker is running
sys.discarded(), sys.restarts()       // so far
```

`look` takes the lock of one place, copies the small fields, asks `kind` and lets go. Whoever wants all actors goes through the places. So nobody ever holds two locks, and an actor waits for a look as long as for one other sender.

`kind` is a function of the application from the state to a value that can be copied, usually an enum. It runs under the lock and must be short. While a worker runs an actor, its state is not in the slot, and the look says so. In our trial with 2,000 busy actors and four workers, this was three or four at a time. The observer remembers the kind from an earlier look.

All of this is not one moment: while the observer is at the end, something has changed at the beginning. A sum over all actors can be off by the messages that were on their way. It is exact when nothing moves. To stop all actors for a look is no option.

`look` takes the lock also for places without an actor. A program that reserves a million places and uses a thousand pays for the million. We keep this, because it is simple and the time is the observer's.

`Rehearsal.system` lends its system to a test, so that the same functions work there.

## 5. The observer

`kvasir.insight` has one type, `Watch`. It does nothing by itself, has no thread and no clock:

```
watch.glance(sys, now, kind)              // what the workers are running: a few reads
let report = watch.look(sys, now, kind)   // all actors, a report and what is new
```

So everything that decides something is an ordinary value that a test can feed with numbers. A function `observe` runs it beside the actors, in the place that `run_beside` has for this. It glances every 10 milliseconds and looks every 10 seconds, hands each report to the application, and returns when the run is over. Both intervals can be chosen. It sleeps in between, and notices the end of the run at the next glance.

**Time.** With a glance every 10 ms, a hundred per second fall on four workers each. After ten seconds this is 4,000 samples, so the share of a kind is known to about one percent. This works like a profiler that takes samples.

**Actors without a kind.** The busiest actors are running at almost every look, so their kind would never become known. The observer remembers up to 16 of them, and each glance tries to catch them between two turns. At most 64 kinds are told apart.

**Findings.**

| | When | Default |
|---|---|---|
| Full | refused a message since the last look, or filled beyond a share | 80 % |
| Behind | waiting messages ÷ pace since the last look | 5 s |
| Slow | the same turn in all glances for this long | 100 ms |
| Failing | failures in a row, counted as in supervision | 5 |

*Behind* is a time and not a number of messages, because a thousand messages are nothing for one actor and a disaster for another. The pace counts only if messages waited at both looks. After a pause, it would say how little there was to do, not how fast the actor is. An actor that is behind stays so while it does nothing. *Slow* is found by the glances and announced at once, not with the next look.

A turn may have up to 16 events (`budget`). A turn of 100 ms can therefore be 16 events of 6 ms each. For the other actors this is the same: the worker is away.

**Memory.** The observer remembers the kind and the last numbers of each actor, 64 bytes for each place. It has room for the longest mailboxes and for open findings up to a limit (100).

**Text.** `report.text()` gives a table for a terminal or a log. An announcement is one line, for example:

```
behind: actor 2 (Mailer), 34 messages wait, about 34 s
failing: actor 2 (Mailer), 5 failures in a row, starts again in 1.1 s
slow: actor 3 (Printer), for 1.0 s without a break
```

The application passes them on, for example to `std.Log`. Kvasir does not write to a log by itself.

## 6. Prometheus

`kvasir.insight.metrics` fills a `Registry` of Blood's package `metrics` from each report:

| Name | Labels |
|---|---|
| `kvasir_actors` | `kind` |
| `kvasir_mailbox_messages`, `kvasir_mailbox_longest_messages` | `kind` |
| `kvasir_events_total`, `kvasir_refused_messages_total`, `kvasir_restarts_total` | `kind` |
| `kvasir_discarded_messages_total` | |
| `kvasir_busy_ratio` | `kind` |
| `kvasir_findings` | `kind`, `finding` |

No label names an actor. Prometheus keeps a series for every combination of labels, and [warns](https://prometheus.io/docs/practices/naming/#labels) of labels with many values.

The counters add up the differences between two looks, so they do not fall when an actor ends. What an actor does after the last look before its end is missing under its kind.

It is a package of its own, so that `kvasir.insight` needs nothing from outside. The example shows how to offer the text with Blood's `http`. We do not open a port by ourselves.

## 7. Parts of Kvasir that are actors

Links, the warehouses of delivery, the consumers of views and the actors of the cluster are ordinary actors in the application's system. They appear in every look, with their mailboxes. A full queue between two programs shows up as a full mailbox of the link. The application names them in `kind` like its own. Only the cluster hides its actors in one type, so it gets a function that tells hall, gate, link and place apart.

## 8. Performance

Measured with a copy of the core and `bench`, 4 processors, release. Nanoseconds per message, the middle one of three runs:

| | today | notes of section 3 | with two clock readings |
|---|---|---|---|
| One pair, 1 worker | 154 | 157 | 227 |
| One pair, 4 workers | 171 | 176 | 240 |
| 1,000 pairs, 1 worker | 137 | 160 | 203 |
| 1,000 pairs, 2 workers | 81 | 84 | 123 |
| 1,000 pairs, 4 workers | 47 | 50 | 56 |
| 100 senders, one receiver, 1 worker | 102 | 100 | 87 |
| 100 senders, one receiver, 4 workers | 213 | 234 | 237 |

The runs of one program differ by 10 to 20 % on this machine, so most of the middle column is within that. The two rows that stand out are 1,000 pairs with one worker and the flood with four. They have to be measured again with more runs while building, and the first task is to do that before anything else is built.

Looking, four workers, 1,000 pairs that send as fast as they can:

| | Time for one look | Messages per second |
|---|---|---|
| Nobody looks | | 20.7 to 23.2 million |
| 2,000 actors, a look every 10 ms | 0.12 to 0.18 ms | 22.3 to 23.3 million |
| 1,000,000 actors, a look every 200 ms | 62 ms | 10.4 instead of 12.7 million |

With a look every ten seconds a million actors cost the observer less than one percent of one processor.

**Targets**

- The notes cost at most 3 % in the middle of ten alternating runs, in every row above. If they do not reach this, the count of processed events is written once per turn, still before the actor is given back.
- 8 bytes more for each place, so an idle actor takes 168 bytes instead of 160.
- A look takes at most 0.1 µs for each place.

**Restarts.** One more number is written in the box that a failure opens anyway. The benchmark `restarts` has to stay within its noise.

## 9. Differences from Pekko

- We found no numbers for mailboxes in the documentation of Pekko. Libraries such as [micrometer-pekko](https://github.com/pjfanning/micrometer-pekko) add them with a Java agent.
- That library offers the processing time and the time in the mailbox. We get samples and estimates, and pay almost nothing.
- There, groups of actors are chosen by rules in a configuration file. We ask the application for the kind of a state, so the compiler checks it.

## 10. How it is tested

- **Model with `verify`**: worker, sender, a second worker that takes the actor over, and an observer. In every order: no event is lost or counted twice, and a turn that is reported as slow has really lasted from the first glance to the last. Planted mistakes: count after giving the actor back, two numbers instead of one, no reset for a new actor.
- **Conformance**: random courses of the real core are compared with plain counts from outside.
- **Rehearsals**: `kvasir.testkit` plays a scene in every order, with a look after each step, and compares the pictures with and without looks.
- **Properties**: random sequences of looks for `Watch`. Each announcement of a beginning is followed by at most one end, and the counters never fall. A second, plain implementation has to agree.
- **Threads**: `--tsan` and `--asan` with real workers and an observer, stuck workers and a shutdown in the middle of a look.
- **Arbitrary names** of kinds, and a parser in the test that reads the text for Prometheus.
- **Budget**: a look does not allocate for each actor once the observer knows them.

**Blood features used**: atomics with cache padding, effects (`Watch` has none, so the signature proves that it reads no clock), refined numbers for the limits, `verify`, deterministic simulation, property tests, and budgets for memory.

**Left out**: `std.Log` inside of Kvasir, because the application decides where its lines go, and `otel`, because tracing is out of scope. `otel` can take the numbers later, in a package next to `kvasir.insight.metrics`.

## 11. Risks

- **The state is locked while `kind` runs.** An application can do something slow there. The guide says so, and the type of the result allows only values that can be copied, which rules out most of it.
- **A finding that is none.** An actor that waits for a slow database on purpose is reported as slow. Limits can be chosen for each kind.
- **`max_actors` far too large** makes each look longer. The guide names the time per place.

## 12. What came out

Measured like in [8](#8-performance), with the finished code. The middle one of 25 alternating runs of `bench pairs` and `bench pair`, in nanoseconds per message:

| | before | after |
|---|---|---|
| 1,000 pairs, 1 worker | 153 | 152 |
| 1,000 pairs, 2 workers | 82 | 82 |
| 1,000 pairs, 4 workers | 43 | 43 |
| One pair, 1 worker | 152 | 154 |
| One pair, 2 workers | 163 | 168 |
| One pair, 4 workers | 162 | 169 |

One pair with four workers misses the target of 3 % by one. The runs of this row lie between 142 and 169, so we did not do more about it. Questions, restarts and the flood stayed within 5 % in either direction in 11 runs of an earlier version.

**The first version was 13 % slower** with four workers. The counters had a list of their own, so eight actors shared a cache line, and workers that had nothing to do with each other took it away from one another. Next to the lock they cost almost nothing, because this line is needed anyway.

| | Time for one look | Time for one glance |
|---|---|---|
| 2,000 actors, 1 to 4 workers | 0.09 to 0.15 ms | 1 to 5 µs |
| 1,000,000 actors, 1 or 2 workers | 61 to 67 ms | 4 to 7 µs |

An idle actor takes about 170 bytes instead of 160, the middle one of nine runs each. 8 of them are the counters, and single runs differ by 10.

**What the tests found**

- An actor that failed with longer and longer delays was reported as behind and as recovered, in turns. It did nothing between two looks, and doing nothing counted anew each time. The example showed it, and now it is a test.
- After a pause, a wrong pace made actors look behind that had just got work.
- The busiest actors never got a kind.
- Eleven of twelve planted mistakes in the counters and the observer were noticed at once. The last one, a new actor taken for the old one in the same place, needed one more test.
