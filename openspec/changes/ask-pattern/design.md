# Design

## Context

See `proposal.md` for the motivation. `kvasir.actor` works as described in the designs of [`actor-core`](../archive/2026-12-29-actor-core/design.md) and [`supervision`](../archive/2026-12-29-supervision/design.md). Two parts of it matter here: rare events reach an actor on a path of their own, so they cost messages nothing, and the scheduler keeps deadlines.

Checked against **Blood 0.0.26** on Linux x86-64 with small programs that are not part of this change. The Blood documentation it relies on: [ownership](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/ownership.md), [effects](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/effects.md), [concurrency](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/concurrency.md) and [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify).

| Question | Result |
| --- | --- |
| Can a closure build the question from the right to answer, with the types inferred? | Yes, without type arguments at the call |
| Does the compiler refuse to answer twice? | Only in part. Using a moved value again is refused, but `let two = reply` copies it silently |
| Can an application force itself to answer? | Yes. If a `linear` struct holds the right to answer, a handler that drops the question is refused with `linear_not_consumed` |

Not tested yet: deadlines for running actors, the cost of a question, and asking from outside.

## Goals / Non-Goals

**Goals:**

- No cost for `tell`, and no more memory for an actor that asks nothing.
- One outcome for each question, with the same care as for the end of a child.
- Cheap questions: a question that is answered in time leaves nothing behind in the scheduler.

**Non-Goals:**

- Waiting for an answer inside a handler. It would hold a worker, and two actors that ask each other could block for good.

## Decisions

### 1. The API

```blood
let id = c.ask(store, std.time.millis(100), { move reply: Reply<Price> => StoreMsg.PriceOf { item, reply } })
```

`ask` answers with an `AskId`, or with the question and the reason if it was refused. The store calls `c.answer(move reply, Price { cents: 300 })`. The asker gets one of two new events:

```blood
Answered { ask: AskId, msg: M }
Unanswered { ask: AskId }
```

The answer type implements `Protocol<M>`, as every message type does, so the answer arrives as the application's own message type.

*Different from Pekko:* there, `ask` takes a function that turns the answer or the timeout into a message of the asker, and creates a temporary actor to receive it. Blood 0.0.26 cannot store such a function across tasks, and an event of its own is easier to follow: the handler sees which question it was.

*Alternative: the answer as an ordinary message.* It could then be refused by a full mailbox, and the asker could not tell two answers apart.

### 2. The right to answer is a plain value

`Reply<R>` holds the asker's `Id` and the number of the question. It can be put into messages and passed on, and knows nothing about who was asked. Because Blood copies it silently, the asker's list of open questions decides whether an answer is accepted. The second one goes back as `Late`.

*Alternative: make `Reply` itself `linear`.* Then nobody could forget a question. But every message type with a question in it would be `linear` as well, with all the duties that this brings to `tell`, `discard` and each `match`. An application that wants this wraps the `Reply` in a `linear` struct of its own, in two lines. The guide shows how, and `checks/refused` verifies that it works.

### 3. Open questions belong to the asker

They are kept with the children and watches in the box that an actor only gets when it needs one: number, deadline, and later the answer. `answer` takes the asker's lock, finds the question, puts the answer in and wakes the asker like the end of a child does. So a full mailbox does not matter, and the check, the acceptance and the removal are one step.

The question is entered before it is sent, because the answer may be faster than the return of `ask`. If sending is refused, the entry is removed again. Two actors' locks are never held at once.

An actor can have as many open questions, answers that wait included, as its mailbox has places. This keeps its memory bounded, and needs no new limit.

A restart and an end empty the list. Answers that wait go to `discard`, because they were accepted.

### 4. One deadline per actor, not per question

With 1 million questions per second and a limit of 5 seconds, one entry per question would mean 5 million entries in the scheduler, nearly all of them for questions that were answered long ago. So an actor has at most one entry, for its earliest deadline. When it is due, a worker reports the questions that have run out and enters the next deadline that is still open. If there is none, nothing is entered.

If a new question has an earlier deadline than the entry, a second entry is added. The older one is ignored when it is due, or serves the next question. The rule that throws out late entries (decision 5 of `supervision`) gets to know entries of running actors.

*Alternative: remove the entry with every answer.* A binary heap cannot do that cheaply, and it would take the scheduler's lock for every question.

### 5. The clock

A deadline needs the time, so `run` and `run_beside` need `std.sys.Clock`, like `run_supervised`. It is read once per question and when a worker looks for deadlines, never for a message.

*Alternative: ask only in supervised systems.* It would save callers of `run` one word, but asking in the wrong system could only be noticed at run time.

### 6. Asking from outside

`sys.ask(to, within, question)` waits in the caller's thread and returns the answer as the application's message type `M`, or that there was none. The system keeps a small table for these questions, with one channel each. It is closed when the last actor has ended, which wakes everybody who still waits.

### 7. What a restart means

- The asker is restarted: its questions are forgotten, because the new state does not know them. Late answers go back.
- The asked actor is restarted: questions that wait in its mailbox stay, and it can still answer them in time. The one that made it fail is gone, and its asker learns that at the time limit.

### 8. Tests and Blood features

| Feature | Use |
| --- | --- |
| `verify`: `explore`, `liveness` | A model of one asker with two questions, an answer, a time limit, a restart and an end. Every accepted question has exactly one outcome, and always gets it |
| `breaks` | Planted mistakes: the entry after sending, a second answer accepted, the deadline of an answered question reported, the next deadline forgotten |
| `conform` | The code against this model, step by step |
| `linearizable` | `ask`, `answer` and the time limit at once on real threads |
| `ReachTracker` | Random trees must contain an answer at the last moment, a late one, and a restart with an open question |
| Virtual time | Exact time limits without waiting |
| `linear` types | The obligation to answer, and answers that own something |
| `@budget` | `tell` still allocates nothing |
| Effects | The clock is a service of the caller |

Left out: `Unsafe`, FFI and stored closures, for the same reasons as in `actor-core`.

### 9. Performance

| Case | Today | Target |
| --- | --- | --- |
| 1,000 pairs, one worker and four | 6.6 and 23 million messages/s | No more than 3% slower |
| Idle actor with 16 bytes of state | 159 bytes | No change |
| Question and answer, 1,000 pairs, one worker | Two messages without a time limit take about 300 ns | At least 2 million questions/s |
| Entries in the scheduler with 1 million questions/s | - | At most two per asking actor |

The third target is an estimate: two messages, two more turns of the asker's lock and one look at the clock. It is measured before the rest is built, and the design changes if it is far off.

As the correction in the design of `supervision` shows, a comparison needs the same benchmark program on both sides, and the old version against itself as a control.

## Risks / Trade-offs

- [Two more variants of `Event`] → Accepted before 1.0. The compiler shows every place, and `_ => {}` covers those who do not ask.
- [An asker waits for the full time limit although the asked actor has ended] → Watching tells it earlier. Doing this for every question would cost a watch each time.
- [Many open questions of one actor make the search for the right one slow] → Questions are numbered in order, so the place in the list follows from the number.
- [Callers of `run` have to add a clock] → One line per program, and the compiler names it.

## Open Questions

- Should `Unanswered` give the question back? It was sent and may still be processed, so the plan says no.
