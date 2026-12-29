# Design

## Context

See `proposal.md` for the motivation. `kvasir.actor` works as described in the [design of `actor-core`](../2026-12-29-actor-core/design.md): actors are records in a table, workers run them in turns, and a failure takes the same path as a stop. The model of the life cycle already contains a restart.

Checked against **Blood 0.0.26** on Linux x86-64 with a small program that is not part of this change. The Blood documentation it relies on: [concurrency](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/concurrency.md), [effects](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/effects.md), [ownership](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/ownership.md) and [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify).

| Question | Result |
| --- | --- |
| Can one closure look at a `linear` state to decide, and another take it and return a new one? | Yes, also when both run in a forked worker |
| Can a restart wait in virtual time, so that tests with delays are fast and exact? | Yes. With `Tasks.Deterministic` and `SimClock`, delays of 100, 200 and 400 ms took exactly 700 ms of virtual time in all eight seeds. On real threads the program printed 700 ms as well |
| Can a worker read a clock inside a fork? | Yes, `std.sys.Clock` is a shareable service |
| What does a queue of deadlines cost? | A binary heap behind a lock: 28 to 142 ns to add one, 53 to 301 ns to take the earliest, with 1,000 to 1 million entries |

This was the state before the change was written. Decision 9 has the numbers of the finished code.

## Goals / Non-Goals

**Goals:**

- No cost for a message that does not fail, and no more memory for an idle actor.
- No way to leak a `linear` state through a restart.
- Protocols that can be explored completely, as in `actor-core`.

**Non-Goals:**

- Catching traps, and restarting the process.
- A general timer API. The deadlines stay internal until `timers`.

## Decisions

### 1. Two closures: `decide` looks, `renew` owns

`run_supervised` takes everything that `run_beside` takes, and two more closures:

```blood
decide: (A, F, Past) -> Directive
renew: (move A) -> A
```

```blood
enum Directive { Stop, Resume, Restart { after: std.time.Duration } }
struct Past { failures: u64 }
```

`decide` is asked right after the failure and only sees the state. It matches on the application's state enum, so each kind of actor can have its own rule. `renew` runs later, when the old children have ended. It takes the old state and returns the new one, so the compiler refuses a program that forgets to release what a `linear` state owned.

`renew` cannot fail, because then there would be neither an old nor a new state to hand to `finish`. Anything that can fail, such as opening the connection again, belongs into the handler of `Started`. If that fails, the actor has failed once more, and `decide` is asked again.

*Alternative: one closure that does both.* It would have to run before the children have ended, and could close something they still use. *Alternative: a policy given to `spawn`, as in Pekko.* The policy could be stored, but the function that builds the new state could not: a stored function is not allowed to cross into another task in Blood 0.0.26. The state itself can hold a policy value if two actors of one kind need different ones. *Alternative: more parameters for `run`.* That would break every caller, and most small systems do not need them.

*Different from Pekko:* the rule is part of the application, not of each behaviour, and the old state is handed over instead of being left to the garbage collector.

### 2. What happens on a restart

1. The handler fails. The failed message is gone. `decide` answers `Restart`.
2. The actor becomes `Restarting`. Its children are told to stop. Its mailbox stays, and accepts messages up to its limit. Its watches end.
3. When the last child has ended, `renew` gets the old state. News about these children is dropped, because the new state does not know them.
4. If there is a delay, the actor waits. No worker is held.
5. The actor becomes `Running` with the same generation, gets `Started`, and goes on with its mailbox.

A stop or a shutdown in steps 2 to 4 sends the actor down the normal path to its end. If `renew` was already called, `finish` gets the new state without another `Started`: opening a connection only to close it again would be pointless. The reason is then `Stopped` or `Shutdown`, not the failure that caused the restart.

`Resume` changes nothing but the count of failures. The state is whatever the handler left behind, which the documentation points out.

A failure of `finish`, or of an actor that is already stopping, is never supervised.

### 3. Failures in a row, and a policy

`Past.failures` counts the failures in a row, this one included. The count starts again after the actor has run for `Config.calm` without a failure, 10 seconds by default. The ready-made policy is a plain value:

```blood
struct Backoff { first: Duration, longest: Duration, tries: u64 }
fn Backoff.next(b: Backoff, p: Past) -> Directive
```

The delay doubles from `first` up to `longest`, and after `tries` restarts in a row the answer is `Stop`. The fields are private and `Backoff.new` checks the limits: `tries` has a refined type, and `longest >= first` is a `requires`, because Blood 0.0.26 does not support a refined struct.

*Different from Pekko:* a limit there counts restarts within a time window. One rule for "in a row" serves both the limit and the delay, and needs one counter and one time instead of two mechanisms. Pekko can also add a random part to a delay. Here `decide` is ordinary code that may use a service for random numbers, so the library does not need its own.

### 4. Where it is stored

`Slot.failure` is already an optional `Box`. It becomes a box with the reason, the count and the time of the last failure, and is created at the first failure. Watchers and watched actors go into the box that already holds the children. Whether an actor still has to start or has news is one byte, `todo`, in the place of the former `started`. An idle actor that never fails and watches nobody stays at about 160 bytes.

### 5. Deadlines in the scheduler

Waiting actors are kept in one binary heap behind a lock, ordered by time. A worker that looks for work takes what is due when its own queue is empty, and on every 16th turn in any case. Of the sleeping workers, one already keeps a watch (decision 1a of `actor-core`). It now sleeps until the earliest deadline, or for a millisecond while others run, whichever is shorter. While all workers are idle and nothing waits, everybody sleeps without a time limit, as today.

If a new deadline is earlier than all others, the worker that adds it wakes a sleeper, because the one on watch may have chosen a later time. This is the kind of rule in which `verify` found two mistakes last time, so it goes into the scheduler's model before it goes into the code.

A worker that keeps watch may have to run an actor itself, and then nobody would wait for the next deadline. So whoever is about to run an actor makes sure that somebody else does. The first draft gave this duty to the worker that ended its watch. The model showed that two workers could then hand it back and forth forever.

An actor that is stopped while it waits is woken directly. Its entry stays in the heap and is ignored when it is due, because the generation in it no longer matches or the actor does not wait. An actor has at most one entry that is still valid, so it needs no number of its own. When there are more than twice as many entries as places, at least half of them are of this kind, and they are thrown out.

The clock comes from the caller: `run_supervised` needs `std.sys.Clock`, and `run` and `run_beside` do not.

*Alternative: one task per waiting actor.* It would hold a thread each. *Alternative: a timer wheel.* Faster with very many timers, but the heap costs well under a microsecond per restart, and this is not a hot path. `timers` can replace it if benchmarks ask for it.

### 6. Passing a failure on needs nothing new

A parent learns of a failed child from `ChildEnded` and can return a failure itself. `decide` is then asked for the parent. The guide shows this with an example.

*Different from Pekko:* a parent there fails by default if it watches a child and does not handle its end. Here the handler must match on the event, so ignoring it is visible in the code.

### 7. Watching

`c.watch(id)` and `c.unwatch(id)`, and a new event `WatchedEnded { id }`.

Both sides keep a list: the watched actor whom to tell, and the watcher whom it expects news about. The watched actor's list is changed under its lock. If the generation does not match any more, the watcher tells itself at once, so it does not matter whether the end or the request came first. A notification is only accepted if the watcher still expects it, which covers `unwatch`, a second `watch` and a watcher that was restarted. Two actors' locks are never held at once.

The reason is not part of the event. It belongs to one owner, because `F` need not be copyable, and that owner is the parent. Pekko draws the same line: only a parent learns why.

Watching oneself has no effect. Watching one's own child has none either, because `ChildEnded` already says more.

### 8. Blood features

| Feature | Use |
| --- | --- |
| Ownership and `linear` types | `renew` must consume the old state |
| Effects | `decide` and `renew` can use the caller's services; the clock is one, so tests replace it |
| Virtual time (`SimClock`) | Exact tests of delays that take no real time |
| Refined types, `requires` | A `Backoff` with zero `tries` or with `longest` shorter than `first` is refused |
| `verify`: `explore`, `liveness`, `breaks`, `conform`, `linearizable`, `property`, `ReachTracker` | See decision 9 |
| `@budget` | A message that does not fail allocates nothing, with supervision switched on |
| `@derive(verify.Statechart)` | The diagram in the guide, now with `Restarting` for real |

Left out: `Unsafe`, FFI and stored closures, for the same reasons as in `actor-core`.

### 9. Performance

Measured on 4 virtual Xeon cores at 2.1 GHz with Blood 0.0.26, old and new version in turns. The old version differs from itself by about 3% in such a comparison.

| Case | Target | Result |
| --- | --- | --- |
| 1,000 pairs, with one, two and four workers | No more than 3% slower | 6.6, 12.8 and 23.2 million messages/s. Between 3% slower and 6% faster than before |
| The same with supervision | No more than 3% slower | No difference: 6.6, 12.9 and 24.6 million messages/s |
| Idle actor with 16 bytes of state | No change | 159 bytes |
| Restart without a delay | At least 1 million/s with one worker | 2.7 million/s, and 1.6 to 2.0 million/s with several |
| 100,000 actors that restart at the same time after a delay | All running within 0.5 s of the deadline, with four workers | 0.17 to 0.21 s, including their end |
| 100 senders, one receiver | None | One worker: no difference. Two workers: 4.1 instead of 5.0 million/s. Four: 4.1 instead of 4.4 |
| Start and stop an actor | None | One worker: 3% slower, which is within the noise. More workers: varies by 10% in both directions |

A message is fast because its slot stays in registers. `Mutex.with` moves the whole slot out and back, so the first version, which decided about restarts and news in the same function, made every message 8 to 17% slower. Now that function only knows four answers, and everything rare takes the lock a second time. A fifth small field in the slot cost another 3 to 5%, which is why `todo` shares a byte.

Many senders to one receiver looked slower with several workers. **Corrected after the change was merged:** the library is not the reason. The same library, built into two versions of the benchmark program, was once 17% slower than before and once 4% faster, with two workers and on a quieter machine. The compiler arranges the code differently, and with several threads on one lock that decides how often they put each other to sleep.

Three remedies were tried as prototypes, against 11.2, 8.0 and 7.5 million messages/s with one, two and four workers:

| Prototype | 1 worker | 2 workers | 4 workers |
| --- | --- | --- | --- |
| The receiver takes up to 16 messages under one lock | 13.9 | 8.7 | 8.1 |
| A sender tries again for a moment before it waits for the lock | 11.8 | 2.5 | 2.1 |
| Both | 14.0 | 2.8 | 2.6 |

Taking several messages at once gains 24% with one worker and less than 10% with several. In return, messages would have to go back into the mailbox when an actor fails or stops, and every message would need another check for a stop. That is not worth it now. Trying again is harmful: a sender that sleeps leaves the lock to the others, and they get more done.

## Risks / Trade-offs

- [An actor fails forever and keeps a worker busy with restarts] → `Restart` without a delay is possible, but the guide starts with `Backoff`, which gives up. The message budget also counts restarts, so other actors still get their turn.
- [Senders fill the mailbox of an actor that waits] → That is the bounded mailbox at work: they get "full" and their message back.
- [`Resume` hides a broken state] → It is never the default, and the guide says when it is safe: when the handler checks before it changes anything.
- [A handler can no longer list all events after this change] → Accepted before 1.0. The compiler shows every place.
- [The scheduler's model gets too large with deadlines] → Time is abstracted to "due or not", as the watch already is. If it still grows too much, deadlines get a model of their own that treats the queues as one step.
- [Closures: `run_supervised` takes eight arguments] → Accepted for now, and to be reviewed with `ask-pattern`. Blood 0.0.26 cannot store closures in a struct that crosses into workers.

## Open Questions

- Are 10 seconds a good default for `calm`? To be decided with the first real application. It is a number in `Config` and easy to change.
