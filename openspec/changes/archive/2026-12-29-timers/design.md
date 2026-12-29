# Design

## Context

See `proposal.md` for the motivation. Since `ask-pattern`, a running actor can have deadlines: the time limits of its questions. They are in a heap that belongs to the actor, and only the earliest one has an entry in the scheduler ([decision 4 there](../archive/2026-12-29-ask-pattern/design.md#4-one-deadline-per-actor-not-per-question)). Timers are deadlines of the same kind.

Checked against **Blood 0.0.26** on Linux x86-64, first with a prototype and then with the finished code. The Blood documentation it relies on: [effects](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/effects.md), [testing](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/testing.md) and [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify).

| Question | Result |
| --- | --- |
| Can timers use the heap and the entry of the questions? | Yes. The tests of asking, supervision and rehearsal pass unchanged |
| Do actors without timers pay for it? | No difference beyond the noise in three runs of 1,000 pairs. Memory per actor stays the same |
| What does it cost to set a timer again with every message? | About 140 ns, the clock included |
| Can a timer keep messages waiting forever? | Yes, without decision 5: the actor reached none of three messages. With it, all three |

## Goals / Non-Goals

**Goals:**

- What an actor hears of a timer is always about the one that is set now.
- Setting a timer again is cheap enough to do it with every message.
- Actors with regular timers can be explored in every order.

**Non-Goals:**

- Precision below what the scheduler gives. A timer never rings early, and late if all workers are busy.

## Decisions

### 1. What it looks like

```blood
const IDLE: u64 = 1

.Message(m) => { let _ = c.set_timer(IDLE, std.time.millis(600_000)); serve(mut a, m) }
.Timer { key: IDLE } => { return .Ok(.Stop) }
```

| In `Context` | |
| --- | --- |
| `set_timer(key, after)` | Rings once. Replaces a timer with this key |
| `set_ticks(key, every)` | Rings again and again |
| `cancel_timer(key) -> bool` | True if there was one that the actor had not been told of |

Both `set_` functions need `std.sys.Clock` and return `Result<(), TimerRefused>`, with `TooMany` or `Stopping`. The limit is `Config.mailbox`, as for questions.

### 2. The actor chooses a number, and hears it again

*Different from Pekko:* there a timer has a key and a message, and the message arrives like any other.

- **A message would have to be kept somewhere.** In Kvasir it may be `linear`, so the box with the rarely used parts could not hold it (see decision 3 of `ask-pattern`), and each cancelled, replaced or restarted timer would have to hand one to `discard`.
- **A repeated timer would need a message for each time**, so messages would have to be cloned.
- **An event of its own cannot be confused** with a message that somebody else has sent.

*Alternative: the library gives out the numbers, as for questions.* Then the actor would have to keep each number in its state, and compare it. And no situation of an actor with a regular timer would ever come back, because the numbers go on, so `every_order` could never finish. With numbers that the actor chooses, they do come back: a test explores such an actor completely.

*Erlang does it the same way:* [`gen_statem`](https://www.erlang.org/doc/apps/stdlib/gen_statem.md) has time-outs with a name, and setting one again restarts it.

### 3. One entry in the scheduler for everything

The heap of an actor holds the limits of questions and the times of timers. A map from the key to the timer says which of them count: a time in the heap that is not the timer's present one is old, and is thrown away when it comes up, or when old ones are most of the heap.

Setting a timer to a later time therefore does not touch the scheduler. The entry for the old time stays, and when it is due the worker finds nothing to tell and enters the present time. So a session that sets its timer with every message costs the scheduler one entry per idle time, not one per message.

*Alternative: a [timer wheel](https://pekko.apache.org/docs/pekko/1.2/scheduler.html) as in Pekko.* It makes many timers cheap, but rings only at its ticks, and somebody has to turn it. With one entry per actor there are few entries, and the exact times stay testable.

### 4. When the time has come

The key goes into a queue beside the mailbox, and the timer is marked. The handler is told after news about other actors and questions without an answer, and before messages. Cancelling or setting the timer takes the key out of the queue again. The mark tells when that is necessary, so it rarely costs anything. There is nothing in the mailbox that would have to be found.

A repeated timer gets its next time when the old one is due, not when the actor is told: the first multiple of the interval, counted from the start, that is still to come. If the mark is still there, the key is not entered a second time.

*Different from Pekko:* `startTimerAtFixedRate` catches up on all missed times after a pause, and its documentation warns of the burst. `startTimerWithFixedDelay` drifts. Kvasir does neither: the times stay on the grid, and missed ones count as one. An actor that needs to know how many it has missed can look at the clock.

### 5. A message after each timer

Everything beside the mailbox goes before messages. For news that is harmless, because there is a limited amount of it. But a timer can come again faster than the handler is done, and then the actor would never reach its messages. So after a timer, one message goes first if there is one. News still goes before both.

### 6. Tests

A rehearsal lets an actor rest if there is nothing to tell it, and has to look at the queue of timers for that as well. The prototype forgot it, and the timer was lost. The picture gets the timers with the time that is left, the queue, and whether a message goes first.

An actor that sets a timer to zero each time it rings makes `advance` endless, because time never passes. It gets the same limit as `settle`: a trap after a million deadlines at the same moment.

### 7. What a restart means

The timers end when the actor fails, before its delay begins, and with them everything that waits in the queue. This is the same step that forgets the questions. The new state gets `Started` again and sets its own timers there. During the delay the actor counts on the deadline of its restart only. A failure with `Resume` changes nothing.

### 8. Tests and Blood features

| Feature | Use |
| --- | --- |
| `verify`: `explore`, `liveness` | A model of one actor with two timers, one of them repeated, messages, a restart and an end. Each timer is told at most once for each time it was due, never after it was cancelled, and in the end always. Messages are reached |
| `breaks` | Planted mistakes: a cancelled timer that still rings, an old time that counts, a restart that keeps timers, a missed time that is told twice, a next deadline that nobody enters, an earlier timer that nobody notices, no message after a timer |
| `conform` | The code against this model, step by step |
| `kvasir.testkit` | Real actors with timers, questions and restarts in every order, among them a regular one |
| `verify.property`, `--fuzz` | Random trees with timers, judged by a log |
| `ReachTracker` | They must contain a cancel at the last moment, a missed time and a restart with a timer |
| Virtual time | Exact times without waiting |
| `requires` | An interval of zero is rejected |
| `--tsan` | Timers on real threads |
| Effects | The clock is a service of the caller |

Left out: `linearizable`, because only the actor itself sets its timers, and the race with the worker that rings them is in the model. `linear` types, because timers own nothing. `Unsafe` and FFI, as in `actor-core`.

### 9. Performance

On 4 virtual Xeon cores at 2.1 GHz, old and new library in turns with the same benchmark program:

| Case | Target | Result |
| --- | --- | --- |
| 1,000 pairs without timers | No more than 3% slower | No difference: 133 to 145 ns per message with one worker, 133 to 185 before |
| Memory of an actor | No change | No change |
| Questions and restarts | - | No difference beyond the noise |
| 1,000 pairs that set a timer again with every message | At least 3 million/s with one worker | 3.7, 7.5 and 14 million/s with one, two and four |
| 100,000 actors with a timer every 10 ms | At least 0.9 million/s with one worker, and no loss with more | 1.07 million/s with one. **Missed with more:** 0.71 with two, 0.48 with four |

The last case asks for ten times as many as are possible, to find the limit. All deadlines go through one heap with one lock, and each of them takes it twice. A heap for each worker would help, but the protocol by which workers sleep and wake up depends on there being one earliest deadline, and its model would have to change with it. That is worth it only when an application comes near half a million timers per second, so it is left for a change of its own.

### 10. Found while building

- **Deadlines piled up in the scheduler.** When an early deadline of an actor has passed, its next one is entered. If that was there before, it was there twice then. The same could happen with questions: one with a long limit and many with short ones. The rule that throws out old deadlines kept all of them, because the actor does count on this time. With many of them, every new deadline of anybody meant going through the whole list. The model showed it by not coming to an end. `drop_late_alarms` now keeps each deadline once, and a test fails without this.
- **A rehearsal lost timers that had rung**, already in the prototype (decision 6).
- **Random trees were poorer than they looked.** At most four of the first messages fitted into the root's mailbox, so an actor that watches another one's end was in 2 of 3,000 trees. Now half of the trees have larger mailboxes, and it is about ten times as many.
- **Twelve mistakes were planted in the finished code.** The tests noticed eight at first. Four more tests were added, for a late worker, for tidying up, for deadlines that are there twice and for an actor that is stopping. Now all twelve are noticed.
- **The code follows the model in every step**, also in the long version with 280,889 states. That takes 50 seconds, so the regular test uses a shorter day with 68,080 states.

## Risks / Trade-offs

- [Numbers say less than messages] → The guide shows constants with names. A handler cannot confuse a timer with a message.
- [Two parts of an actor use the same number] → One of them would replace the other's timer. The guide names it.
- [Many actors with short intervals wait for one lock] → Measured. At intervals of a second, 100,000 actors need between a tenth and a fifth of the limit.
- [One more variant breaks handlers that list all events] → The compiler shows each place. The API may still change at this stage.

## Open Questions

None.
