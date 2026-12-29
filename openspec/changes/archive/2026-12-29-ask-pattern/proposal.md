# Proposal

## Why

`tell` has no answer. An actor that needs one has to send its own address along, recognise the answer among all other messages, and notice by itself when none arrives. The last part is the hard one: the asked actor may have failed, stopped or forgotten the question, and an actor that waits forever does so in silence. Kvasir promises that nothing is lost in silence, so questions need the same care as messages.

## What Changes

- An actor can ask another one a question with a time limit. It goes on working meanwhile, and no thread waits.
- For every question that was accepted, the asker is told exactly once: either the answer, or that there was none in time. It also learns which question this belongs to.
- The question carries the right to answer it. That can be passed on to another actor, which then answers directly.
- An answer that comes too late, or a second one, goes back to whoever sent it.
- Code beside the actors can ask as well, and waits for the answer.
- **BREAKING** `Event` gets two more variants, for an answer and for a missing one. A handler that lists all variants must add them.
- **BREAKING** `run` and `run_beside` need a clock, as `run_supervised` already does.

The concept comes from Apache Pekko: [request-response with ask](https://github.com/apache/pekko/blob/main/docs/src/main/paradox/typed/interaction-patterns.md). No Pekko code is ported.

**Out of scope**

- Learning before the time limit that the asked actor has ended. Whoever needs that can watch it.
- Asking several actors and collecting the answers. That can be built from single questions.
- Repeating a question. The asker decides when it learns that there was no answer.
- Timers for applications. They would use the same deadlines and get a change of their own.

## Capabilities

### New Capabilities

- `actor-asking`: questions with a time limit, who may answer them, and what the asker can rely on

### Modified Capabilities

None. Questions and answers are messages, and what `actor-messaging` promises holds for them.

## Impact

- `kvasir.actor`: open questions in the box that already holds children and watches, deadlines for running actors in the scheduler, `ask` and `answer` in `Context` and `System`
- All callers of `run` and `run_beside`: a clock among their services, and the capability `.Clock`
- The life cycle model gets questions, and the code is checked against it again
