# Tasks

## 1. Models first

- [ ] 1.1 Extend the life cycle model with `Resume`, a restart that stops the children, a wait, and a stop in each of these phases. Verify by complete exploration that children end first, that no queued message is lost or repeated, and that every state is handed over exactly once
- [ ] 1.2 Verify as liveness that a restart always leads to a running or an ended actor, and that a stop request still always leads to the end
- [ ] 1.3 Extend the scheduler model with deadlines that are due or not. Verify that a waiting actor starts although everything else is idle, and that a new earliest deadline is not missed
- [ ] 1.4 Model watching with an actor that ends, a watcher that watches, stops watching and restarts, and a place that is used again. Verify that each notification arrives exactly once or, after `unwatch`, never
- [ ] 1.5 Plant at least one mistake per property (mailbox lost, failed message repeated, `renew` before the children have ended, earlier deadline without a wake-up, end between look-up and entry of a watch) and verify with `assert_all_break` that each one is caught

## 2. Decision and restart

- [ ] 2.1 Add `Directive`, `Past` and `run_supervised` with `decide` and `renew`, and verify with seeded tests that kinds of actors can be treated differently, that `run` still ends a failed actor, and that the root can be restarted
- [ ] 2.2 Implement `Resume`, and verify that state, children and queued messages stay
- [ ] 2.3 Implement the restart without a delay, and verify order and survival of queued messages, "accepted" and "full" during the restart, and that old references keep working
- [ ] 2.4 Verify with a `linear` state that every state of an actor is handed over exactly once over several restarts, and with `checks/run.sh` that a `renew` that forgets one is refused by the compiler
- [ ] 2.5 Verify that three generations below a restarted actor have ended before it starts, and that it gets no news about them
- [ ] 2.6 Verify that a failure while stopping or in `finish` is not supervised
- [ ] 2.7 Count restarts in `Outcome`, and verify the number

## 3. Delays and giving up

- [ ] 3.1 Add deadlines to the scheduler, and verify in virtual time that an actor starts exactly when it is due while everything else is idle
- [ ] 3.2 Verify that a stop, a shutdown and a cancellation end a waiting actor at once, in virtual time and on real threads
- [ ] 3.3 Count failures in a row with `Config.calm`, and verify that the count starts again after a calm period
- [ ] 3.4 Implement `Backoff` with refined limits, and verify the delays of 100, 200 and 400 ms and the end after the last one. Compare `Backoff.next` with a simple reference with `verify.compare`, including very large numbers of failures
- [ ] 3.5 Verify on real threads that 10,000 waiting actors do not hold up a message to another one

## 4. Watching

- [ ] 4.1 Implement `watch`, `unwatch` and `WatchedEnded`, and verify the scenarios of `actor-watching`, including a full mailbox and a place that was used again
- [ ] 4.2 Record concurrent `watch`, `unwatch` and endings on real threads, and verify the histories with `Spec.linearizable`
- [ ] 4.3 Verify that a restart is not reported to watchers or to the parent, and that watches end with their watcher

## 5. Integration

- [ ] 5.1 Check the code against the extended life cycle model with `Spec.conform`, in every explored step
- [ ] 5.2 Extend the random actor trees with decisions, delays and watches, and verify with `ReachTracker` that a stop during a wait, a failure in `Started` after a restart, and a full mailbox during a restart all occur
- [ ] 5.3 Run seed sweeps, `--fuzz` for 60 seconds, `--tsan`, `--asan` and `--release`, and keep a regression test for every failure found
- [ ] 5.4 Add benchmarks for restarts and for many deadlines at once, and verify the targets in `design.md`. Verify with `@budget` that a message that does not fail allocates nothing
- [ ] 5.5 Compare the tests with every scenario of the five specs and verify that none is missing

## 6. Documentation

- [ ] 6.1 Extend the guide with supervision, `Backoff`, passing a failure on, and watching, and update the generated diagram. Verify with `checks/docs.py`
- [ ] 6.2 Add an example with a connection that is lost and comes back, and verify it as a test in virtual time
- [ ] 6.3 Update the README, its numbers and its plan
- [ ] 6.4 Verify that `blood check`, `blood lint`, `blood test`, `checks/run.sh` and `checks/docs.py` pass
