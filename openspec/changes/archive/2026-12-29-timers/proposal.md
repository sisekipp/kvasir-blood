# Proposal

## Why

An actor cannot do anything on its own account later. A session that should end after ten idle minutes, a cache that should be cleaned every hour or a retry in five seconds need something beside the actors that waits and then sends a message. Such a helper needs a thread or a task, survives a restart that should have ended it, and its message can still arrive after the actor has changed its mind. The scheduler already keeps exact deadlines for restarts and questions, so an actor should be able to have some of its own.

## What Changes

- An actor can set a timer under a number of its choice. When the time has come, it is told so, together with this number. Nothing is held up meanwhile.
- A timer can ring once, or again and again at a fixed interval.
- Setting it again replaces it, and it can be cancelled. Afterwards the actor certainly hears nothing of the old one, even if its time had already come.
- Timers end with the state that has set them, at a restart as well as at the end.
- A timer that is always due does not keep an actor from its messages.
- Tests with a rehearsal, and the exploration of every order, include timers.
- **BREAKING** `Event` gets one more variant. A handler that lists all variants must add it.

The concept comes from Apache Pekko: [`TimerScheduler`](https://pekko.apache.org/japi/pekko/1.1/org/apache/pekko/actor/TimerScheduler.html). No Pekko code is ported.

**Out of scope**

- Timers that send a message to another actor. The actor that has the timer can do that itself.
- Dates and times of day, such as "every Monday at eight". Timers measure how much time passes.
- Timers that survive the end of the program. That belongs to persistence.
- Setting timers from outside the actors. Code there can wait by itself and send a message.

## Capabilities

### New Capabilities

- `actor-timers`: setting, replacing and cancelling timers, repeated ones, and what holds for restarts, stopping and a busy actor

### Modified Capabilities

None. `actor-rehearsal` and `actor-exploration` already speak of all deadlines, and timers become some of them.

## Impact

- `kvasir.actor`: the box with an actor's open questions also holds its timers, and they share its single entry in the scheduler
- `Rehearsal` and `Picture`: they have to know of timers whose time has come
- All handlers that list every event, among them those in examples, tests and the benchmark
