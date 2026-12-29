# Proposal

## Why

Kvasir itself is tested with every tool that Blood has. The applications built on it are not that lucky. Their tests need `run_beside`, a second thread of control, a log behind a lock, and a guess when the actors are done. And they see one order of events, although actors go wrong in the orders that nobody thought of: two actors read a balance, both write it back, and a payment is gone.

## What Changes

- **A rehearsal.** A test runs actors by hand, in its own thread and with its own clock. The test itself is an actor among them: it starts others, sends, asks, watches, and takes what it is told, one event at a time.
- After every step it is certain what has happened and that nothing else will. "No message arrives" is a check, not a time of waiting.
- Time passes only when the test says so, and stops at each deadline on the way.
- The order in which actors take their turns can come from a seed. A failure repeats, and Blood makes it smaller.
- **Every order.** A new package `kvasir.testkit` hands the real actors to `verify`, which plays every order in which a small scene can happen. Either all of them are fine, or the shortest course that leads to the mistake is shown and can be played again.
- The guide gets a chapter on testing, with an example that contains such a mistake.

The concept comes from Apache Pekko: [`BehaviorTestKit`](https://github.com/apache/pekko/blob/main/docs/src/main/paradox/typed/testing-sync.md) runs one actor by hand, and [`ActorTestKit` with `TestProbe`](https://github.com/apache/pekko/blob/main/docs/src/main/paradox/typed/testing-async.md) runs several on real threads. A rehearsal takes the place of both. Every order has no counterpart there. No Pekko code is ported.

**Out of scope**

- Real threads. They matter for Kvasir itself, whose own tests cover them, and `run_beside` stays there for applications that want to try them.
- Replacing an actor that another one starts. Whoever wants a stand-in hands over its address.
- Checking that something happens at last, in a scene that never comes to rest. `verify` can do that, and it may follow.
- Reading log output. Blood's own test services do that.

## Capabilities

### New Capabilities

- `actor-rehearsal`: running actors step by step in a test, with the test as one of them
- `actor-exploration`: checking a small scene of real actors in every order

### Modified Capabilities

None. The actors run the same code as in a real system, so everything that the other capabilities promise holds here as well.

## Impact

- `kvasir.actor`: `Rehearsal`, the trait `App` and a clock for tests. Existing code stays as it is, and programs that do not use them do not grow
- New package `kvasir.testkit`, which depends on `kvasir.actor` and `verify`. Programs only need it for their tests
- The examples, the guide and the README
