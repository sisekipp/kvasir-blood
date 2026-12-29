# Proposal

## Why

A failing actor always ends today, with everything below it. That is right for a bug in one request, but not for a lost connection: the actor has to come back, under the same address and with its mailbox. An application can only rebuild this by spawning a new child, and then every reference to the old one is dead and its queued messages are gone. `actor-core` already has the place in the life cycle where this decision belongs.

## What Changes

- The application can decide what happens to an actor that has failed: end it, let it go on with its state, or restart it with a fresh one, at once or after a delay.
- A restart keeps the actor's address and its queued messages. The failed message is not repeated.
- The old state is handed to the application before the new one starts, so an actor that owns a connection cannot leak it by failing.
- The decision can depend on the kind of actor, the reason and how often it has failed recently. A ready-made policy covers growing delays and giving up.
- An actor can watch any other actor and learn when it has ended.
- The result of a run says how often actors were restarted.
- **BREAKING** `Event` gets another variant, for watched actors. A handler that lists all variants must add it. Systems that do not use supervision behave as before: a failure ends the actor.

The concepts come from Apache Pekko: [fault tolerance](https://github.com/apache/pekko/blob/main/docs/src/main/paradox/typed/fault-tolerance.md), [supervision](https://github.com/apache/pekko/blob/main/docs/src/main/paradox/general/supervision.md) and [watching actors](https://github.com/apache/pekko/blob/main/docs/src/main/paradox/typed/actor-lifecycle.md). No Pekko code is ported.

**Out of scope**

- Surviving a trap. An index out of bounds or an overflow still ends the process, because Blood cannot catch it. A second process that starts the program again would be a package of its own.
- Timers for applications. This change needs deadlines inside the scheduler, and a later `timers` change can build on them.
- Restarting siblings together. A parent can already stop and start its children when it learns that one has ended.
- Keeping children alive while their parent restarts
- Persistence of state across restarts

## Capabilities

### New Capabilities

- `actor-supervision`: what can happen to an actor after a failure, what a restart keeps, delays and limits
- `actor-watching`: learning that an actor other than one's own child has ended

### Modified Capabilities

- `actor-lifecycle`: notifications, the handover of the state and the effect of a failure now cover restarts
- `actor-messaging`: messages survive a restart
- `actor-system`: the result of a run includes the number of restarts

## Impact

- `kvasir.actor`: the life cycle (`slot.blood`, `system.blood`), deadlines in the scheduler, a new way to run a system with supervision, and `watch` in the context
- The models of the life cycle and of the scheduler grow, and the code is checked against them again
- Existing calls of `run` and `run_beside` keep working
