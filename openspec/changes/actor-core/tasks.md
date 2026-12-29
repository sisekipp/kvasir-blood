# Tasks

## 1. Package

- [x] 1.1 Create the package `kvasir.actor` with a pinned Blood 0.0.26 toolchain, no FFI and `caps: []`, and verify that `blood check` passes
- [x] 1.2 Add `verify` as a test dependency with a lock file, and verify that one trivial model runs with `blood test`

## 2. Protocol models

- [x] 2.1 Model the lifecycle (spawn, stop, fail, two-phase stop with three generations) and verify by exhaustive exploration that children end before parents and that every parent is notified exactly once
- [x] 2.2 Add the decision point for failures to the lifecycle model, including a restart that keeps the mailbox, and verify that no queued message is lost or processed twice
- [x] 2.3 Model mailbox and scheduling with two senders and two workers, and verify order per sender, one message at a time and no lost wake-up
- [x] 2.4 Verify as liveness properties that a stop request always leads to the end of the run, and that an accepted message is processed or discarded, if every handler returns
- [x] 2.5 Plant at least one mistake per property (lost wake-up, slot reuse without a new generation, parent ends first) and verify with `assert_all_break` that the models catch each one
- [x] 2.6 Derive the lifecycle's state diagram with `verify.Statechart` and verify that the documentation matches it

## 3. References and mailboxes

- [x] 3.1 Implement the slot table with generations and verify with tests that freed slots are reused and old references are refused
- [x] 3.2 Implement `Ref<P>` with the trait `Protocol<M>` and verify that references can be copied and sent in messages, and that a program with a wrong message type is refused by `blood check`
- [x] 3.3 Implement the bounded mailbox and `tell`, and verify with deterministic tests that "full" and "stopped" return the original message, also when it is `linear`
- [x] 3.4 Compare the mailbox with a simple reference using `verify.compare`, and verify with `@budget` that `tell` does not allocate while reserved space is left
- [x] 3.5 Document `tell` and its refusals with an example that compiles as a test

## 4. Running actors

- [x] 4.1 Implement `run` with refined limits, the worker loop and the closures `handle`, `finish` and `discard`, and verify with seeded deterministic tests that one actor processes its messages in order and one at a time, and that a limit of zero is refused by `blood check`
- [x] 4.2 Implement the local queues with stealing, and verify that no ready actor is lost and that a blocking handler does not hold up others while a worker is free
- [x] 4.3 Implement the message budget and verify with one worker that a busy actor does not starve another
- [x] 4.4 Add benchmarks for ping-pong, flooding, spawning and idle memory, and verify the targets in `design.md`
- [x] 4.5 Verify that a handler's effects come from the caller, by replacing a service in a test
- [x] 4.6 Document how to define actors, messages and the handler, with a runnable example and the advice to box large states and messages

## 5. Lifecycle

- [x] 5.1 Implement `spawn` from the context, and verify with tests the start notification, messages right after the spawn, and both refusals returning the state
- [x] 5.2 Implement the two-phase stop for an actor itself and for children, and verify the order grandchild, child, parent as well as the refusal to stop a stranger
- [x] 5.3 Implement typed failures and `ChildEnded`, and verify that siblings go on, that the reason arrives with a full mailbox, and that a failure in `finish` still ends the actor
- [x] 5.4 Verify with a `linear` state and `linear` messages that each one reaches `finish` or `discard` exactly once on stop, failure and shutdown
- [x] 5.5 Implement the run's result, and verify the exit of the root and the number of discarded messages
- [x] 5.6 Document the lifecycle, including that a trap ends the process and how to turn likely traps into typed failures, and verify both with small programs

## 6. Shutdown

- [x] 6.1 Implement the shutdown request from inside and outside, and verify with tests that queued messages are discarded and that a second request has no effect
- [x] 6.2 Implement shutdown on cancellation, and verify in the deterministic scheduler and on real threads that every actor gets its stop notification
- [x] 6.3 Document how to run a system beside other work, with an example that compiles as a test

## 7. Integration

- [x] 7.1 Tie the models from group 2 to the implementation with `Spec.conform` or `Spec.refine`, and verify that both agree on every explored step
- [x] 7.2 Record concurrent `tell`, `spawn` and stop calls on real threads and verify the histories with `Spec.linearizable`
- [x] 7.3 Run random actor trees and message sequences with `verify.property`, and verify with `ReachTracker` that full mailboxes, failures during a stop and slot reuse all occur
- [x] 7.4 Verify that a seed sweep, a 60-second `--fuzz` run and the `--tsan`, `--asan` and `--release` runs pass, and keep the replay token of every failure found as a regression test
- [x] 7.5 Run 10,000 idle actors on four real workers, verify that each still answers and that nothing stays on the heap, and verify that the targets in `design.md` still hold with limits, generations and hierarchy in place
- [x] 7.6 Compare the tests with every scenario in the three specs and verify that none is missing
- [x] 7.7 Verify that `blood check`, `blood lint` and `blood test` pass for the whole package
