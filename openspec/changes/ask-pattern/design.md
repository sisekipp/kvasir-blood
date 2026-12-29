# Design

## Context

See `proposal.md` for the motivation. `kvasir.actor` works as described in the designs of [`actor-core`](../archive/2026-12-29-actor-core/design.md) and [`supervision`](../archive/2026-12-29-supervision/design.md). Two parts of it matter here: rare events reach an actor on a path of their own, so they cost messages nothing, and the scheduler keeps deadlines.

Checked against **Blood 0.0.26** on Linux x86-64 with small programs that are not part of this change. The Blood documentation it relies on: [ownership](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/ownership.md), [effects](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/effects.md), [concurrency](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/concurrency.md) and [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify).

| Question | Result |
| --- | --- |
| Can a closure build the question from the right to answer, with the types inferred? | Yes, without type arguments at the call |
| Does the compiler refuse to answer twice? | Only in part. Using a moved value again is refused, but `let two = reply` copies it silently |
| Can an application force itself to answer? | Yes. If a `linear` struct holds the right to answer, a handler that drops the question is refused with `linear_not_consumed` |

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

They are kept with the children and watches in the box that an actor only gets when it needs one. `answer` takes the asker's lock, looks whether the question is still open, takes it off the list and puts the answer into the asker's mailbox. So the check, the acceptance and the removal are one step.

Each open question has a place in a list, and `Reply` knows the number of the question and its place. Places are used again, numbers never are, not even after a restart. So finding a question takes one look, and a million answered questions leave no more behind than the few that were open at once. The time limits are in a heap of their own. Limits of answered questions stay there until they are due, and are thrown out when they are most of it.

The answer waits in the mailbox behind the messages that were there before, and the mailbox limit does not apply to it. It looks like any other message there. A second list says which places hold answers, and to which questions. As long as it is not empty, the messages of this actor take the path for rare events, which counts them. So all other actors notice nothing, and an asker pays with one more turn of its lock for each message in front of an answer. Questions without an answer are told before anything else, like the end of a child.

The question is entered before it is sent, because the answer may be faster than the return of `ask`. If sending is refused, the entry is removed again. Two actors' locks are never held at once.

An actor can have as many open questions, outcomes that wait included, as its mailbox has places. This keeps its memory bounded, and needs no new limit.

A restart and an end empty the list. Answers that wait go to `discard`, because they were accepted. The messages between them stay in their order.

*Tried first: a numbered list in which a question is found by counting.* One question that stays open for long would have kept the thousands behind it that were answered long ago.

*Tried first: a mark at every message that says whether it is an answer.* It needs no more room, but it made all messages 4 to 5% slower with one worker.

*Tried first: a second mailbox for answers.* The compiler does not allow a `linear` message in the box with the rarely used parts, and a new field in every actor would slow down all messages, as `supervision` has shown.

### 4. One deadline per actor, not per question

With 1 million questions per second and a limit of 5 seconds, one entry per question would mean 5 million entries in the scheduler, nearly all of them for questions that were answered long ago. So an actor has at most one entry, for its earliest deadline. When it is due, a worker reports the questions that have run out and enters the next deadline that is still open. If there is none, nothing is entered.

If a new question has an earlier deadline than the entry, a second entry is added. The actor remembers which deadline it counts on, and an entry with any other is ignored when it is due. An actor that waits for its restart does the same. Otherwise the limit of an old question would end its delay early. The rule that throws out late entries (decision 5 of `supervision`) uses the same comparison.

*Alternative: remove the entry with every answer.* A binary heap cannot do that cheaply, and it would take the scheduler's lock for every question.

### 5. The clock

A deadline needs the time, so `run` and `run_beside` need `std.sys.Clock`, like `run_supervised`. It is read once per question and when a worker looks for deadlines, never for a message.

*Alternative: ask only in supervised systems.* It would save callers of `run` one word, but asking in the wrong system could only be noticed at run time.

### 6. Asking from outside

`sys.ask(to, within, question)` waits in the caller's thread and returns the answer as the application's message type `M`, the refused question, or that there was no answer. The system keeps a small table for these questions, with one channel each. It is closed when the last actor has ended, which wakes everybody who still waits.

### 7. What a restart means

- The asker is restarted: its questions are forgotten, because the new state does not know them. Late answers go back.
- The asked actor is restarted: questions that wait in its mailbox stay, and it can still answer them in time. The one that made it fail is gone, and its asker learns that at the time limit.

### 8. Tests and Blood features

| Feature | Use |
| --- | --- |
| `verify`: `explore`, `liveness` | A model of one asker with two questions, an answer, a time limit, a restart and an end. Every accepted question has exactly one outcome, and always gets it |
| `breaks` | Planted mistakes: the entry after sending, a second answer accepted, a question that stays open after its answer, the next deadline forgotten, a list that survives a restart, a refused question that stays, an earlier limit that nobody notices |
| `conform` | The code against this model, step by step. Two models that differ without being wrong show that it would notice |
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

The third target is an estimate: two messages, two more turns of the asker's lock and one look at the clock.

**Result**, on 4 virtual Xeon cores at 2.1 GHz, old and new version in turns:

| Case | Result |
| --- | --- |
| 1,000 pairs | 1 to 2% slower with one worker. With two and four, no difference beyond the noise |
| Idle actor with 16 bytes of state | Between 156 and 177 bytes, before and after |
| Question and answer, 1,000 pairs | 2.0 million/s with one worker, 3.8 with two, 7 with four |
| Entries in the scheduler | At most two, over a million questions with one that stays open |
| Restarts, 100 senders to one receiver, spawn and stop | No difference beyond the noise of about 10% |

As the correction in the design of `supervision` shows, a comparison needs the same benchmark program on both sides, and the old version against itself as a control.

### 10. Found while building

- **A refused question could still be reported as unanswered.** If its time limit passed after it was entered and before it was taken back, the outcome was already waiting. No ordinary test found this. `conform` did, by doing every step of the model on the real code.
- **A silent copy.** `let k = f.view().asks` copies the whole list, and `f.view().asks[0]` does not. This made questions a quarter slower, and only a profile showed it.

Nine mistakes were planted in the finished code, one at a time. The tests noticed seven. For the eighth, deadlines that pile up, a test was added. The ninth makes no difference that anybody can see: an answer that arrives in the short moment after a failure is discarded instead of returned.

## Risks / Trade-offs

- [Two more variants of `Event`] → Accepted before 1.0. The compiler shows every place, and `_ => {}` covers those who do not ask.
- [An asker waits for the full time limit although the asked actor has ended] → Watching tells it earlier. Doing this for every question would cost a watch each time.
- [Many open questions of one actor make the search for the right one slow] → A `Reply` knows the place of its question.
- [Answers fill the mailbox, so that messages are refused] → At most as many as the mailbox has places. Whoever asks that much is busy enough.
- [Callers of `run` have to add a clock] → One line per program, and the compiler names it.

## Open Questions

- Should `Unanswered` give the question back? It was sent and may still be processed, so the plan says no.
