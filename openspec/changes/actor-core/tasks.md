# Tasks

## 1. Package

- [ ] 1.1 Create the package `kvasir.actor` with a pinned Blood 0.0.26 toolchain, no FFI and minimal capabilities, and verify that `blood check` passes
- [ ] 1.2 Add `verify` as a test dependency with a lock file, and verify that one trivial model runs with `blood test`

## 2. Protocol models

- [ ] 2.1 Model the lifecycle (spawn, stop, fail, two-phase stop with three generations) and verify by exhaustive exploration that children end before parents and that every parent is notified exactly once
- [ ] 2.2 Model mailbox and scheduling with two senders and two workers, and verify order per sender, one message at a time and no lost wake-up
- [ ] 2.3 Verify as a liveness property that a stop request always leads to the end of the run if every handler returns
- [ ] 2.4 Plant at least one mistake per property (lost wake-up, slot reuse without a new generation, parent ends first) and verify that the models catch each one

## 3. References and mailboxes

- [ ] 3.1 Implement the slot table with generations and verify with tests that freed slots are reused and old references are refused
- [ ] 3.2 Implement `Ref<P, M>` and verify that references can be copied and sent in messages, and that a program with a wrong message type is refused by `blood check`
- [ ] 3.3 Implement the bounded mailbox and `tell`, and verify with deterministic tests that "full" and "stopped" return the original message
- [ ] 3.4 Document `tell` and its refusals with an example that compiles as a test

## 4. Running actors

- [ ] 4.1 Implement `run` with its configuration, the worker loop and the handler closure, and verify with seeded deterministic tests that one actor processes its messages in order and one at a time
- [ ] 4.2 Implement the message budget and verify with one worker that a busy actor does not starve another
- [ ] 4.3 Verify that a handler's effects come from the caller, by replacing a service in a test
- [ ] 4.4 Document how to define actors, messages and the handler, with a runnable example

## 5. Lifecycle

- [ ] 5.1 Implement `spawn` from the context, and verify with tests the start notification, messages right after the spawn, and both refusals returning the state
- [ ] 5.2 Implement the two-phase stop for an actor itself and for children, and verify the order grandchild, child, parent as well as the refusal to stop a stranger
- [ ] 5.3 Implement typed failures and `ChildEnded`, and verify that siblings go on, that the reason arrives with a full mailbox, and that a failure during `Stopping` still ends the actor
- [ ] 5.4 Implement the run's result, and verify the exit of the root and the number of discarded messages
- [ ] 5.5 Document the lifecycle, including that a trap ends the process, and verify that exit with a small program

## 6. Shutdown

- [ ] 6.1 Implement the shutdown request from inside and outside, and verify with tests that queued messages are discarded and that a second request has no effect
- [ ] 6.2 Implement shutdown on cancellation, and verify in the deterministic scheduler and on real threads that every actor gets its stop notification
- [ ] 6.3 Document how to run a system beside other work, with an example that compiles as a test

## 7. Integration

- [ ] 7.1 Replay the models from group 2 against the implementation and verify that both agree on every explored step
- [ ] 7.2 Run 10,000 idle actors on four real workers, verify that each still answers, and record time and memory in the documentation
- [ ] 7.3 Compare the tests with every scenario in the three specs and verify that none is missing
- [ ] 7.4 Verify that `blood check`, `blood lint` and `blood test` pass for the whole package
