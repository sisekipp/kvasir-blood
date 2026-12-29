# Proposal

## Why

Blood has tasks, channels and cancellation, but no general in-process actor toolkit: [Bloom](https://github.com/dl-alexandre/bloom) aims to replace the Erlang VM, and [blood-actor](https://github.com/logres-io/blood-actor) stores durable actors in a database. Everything else planned for Kvasir (ask, supervision, testkit, streams, cluster) needs a small core with clear guarantees first.

## What Changes

- Add an actor system that runs a tree of actors and returns once all of them have stopped.
- Add typed references, and a `tell` that never waits and never loses a message silently.
- Add bounded mailboxes with a defined message order.
- Add spawning of child actors, stopping of whole subtrees, and a notification to the parent when a child ends.
- Add typed handler failures that end one actor and leave the rest running.
- Let actors own resources and messages that must not be lost. The compiler and the toolkit together make sure that each one is handed on or given back.
- Check the protocols with Blood's model checker before and after they are implemented.

The concepts come from Apache Pekko: [actors](https://github.com/apache/pekko/blob/main/docs/src/main/paradox/typed/actors.md), [actor lifecycle](https://github.com/apache/pekko/blob/main/docs/src/main/paradox/typed/actor-lifecycle.md), [mailboxes](https://github.com/apache/pekko/blob/main/docs/src/main/paradox/typed/mailboxes.md) and [message ordering](https://github.com/apache/pekko/blob/main/docs/src/main/paradox/general/message-delivery-reliability.md). The API is designed for Blood, and no Pekko code is ported.

**Out of scope**

- Request and reply with a timeout (`ask-pattern`)
- Restart and escalation, and watching actors other than one's own children (`supervision`, planned as the next change; the design already prepares for it)
- A public test toolkit (`testkit`); this change only contains its own tests
- Timers, message stashing, priority mailboxes, routers and actor discovery
- Persistence, remoting, cluster and streams

## Capabilities

### New Capabilities

- `actor-system`: starting, running and shutting down a system of actors, and its limits
- `actor-lifecycle`: spawning, stopping and failing of actors, and what parents learn about it
- `actor-messaging`: typed references, sending, mailbox limits, message order and one-at-a-time processing

### Modified Capabilities

None.

## Impact

- The first Blood code in this repository: a new package `kvasir.actor` with its tests.
- The package needs Blood's standard library. `verify` from the Blood repository is a test dependency.
- No existing users or APIs are affected.
