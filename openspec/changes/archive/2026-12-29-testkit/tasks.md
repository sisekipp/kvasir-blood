# Tasks

## 1. The rehearsal

- [x] 1.1 Add `App`, `Rehearsal.open`, `start`, `turn`, `settle` and `close`, and verify with tests that nothing happens by itself, that settling ends when all is quiet, and that one turn is one event
- [x] 1.2 Let the test be the root: `me` and `next`. Verify an answer to the test, certain silence, and the end of a child with its reason
- [x] 1.3 Add further parts and their end. Verify that their events are kept apart, that watchers are told, and that an ended part refuses messages
- [x] 1.4 Verify that every state and message is handed over exactly once at the end, also `linear` ones and events that the test never took
- [x] 1.5 Verify with `checks/refused` that a forgotten `close` does not compile

## 2. Time and order

- [x] 2.1 Add `advance` and `RehearsalClock`. Verify time limits to the nanosecond, ten restarts within a second, and the order of deadlines
- [x] 2.2 Add `settle_by`, which draws every choice from a `std.Tape`. Verify that the same choices give the same course, and that a failure is made smaller

## 3. The same behaviour as a real system

- [x] 3.1 Play random scripts in a rehearsal and with `run_supervised` on one worker, and compare what each actor has seen, for scripts whose outcome does not depend on the order
- [x] 3.2 Play random trees of actors in random orders, and judge them by the promises of `actor-core` (instead of `Spec.conform` with the life cycle model, see decision 7 of the design)

## 4. Every order

- [x] 4.1 Add `picture`, which shows a whole system. Verify for every field that can influence what comes next that two systems which differ only there have different pictures
- [x] 4.2 Create the package `kvasir.testkit` with `Scene` and `Every`. Verify the correct scene and the lost payment of the spec
- [x] 4.3 Let deadlines pass at any point. Verify that a question reaches both outcomes
- [x] 4.4 Verify against the picture: explore small scenes a second time without treating any two situations as the same, and compare the ends that are reached. Plant pictures that leave something out, and verify with `assert_all_break` that this check notices. A forgotten deadline does not change the ends, so the tests of 4.1 cover it
- [x] 4.5 Show the shortest course with the names of the actors and the events, and add `replay`. Verify that it ends in the reported situation
- [x] 4.6 Verify that a scene beyond its limit is not reported as proved

## 5. Kvasir in its own testkit

- [x] 5.1 Explore small scenes of the library itself in every order: watching against ending, a question against its time limit and a restart, stopping against spawning. Keep a regression test for every mistake found
- [x] 5.2 Run seed sweeps, `--fuzz` for 60 seconds, `--asan` and `--release`

## 6. Performance

- [x] 6.1 Verify that the benchmark program is byte for byte the same with and without the testkit
- [x] 6.2 Measure situations per second and memory for scenes of growing size, and write the largest reasonable one into the guide

## 7. Documentation

- [x] 7.1 Add the example of the lost payment with its tests, and test the other examples with a rehearsal where that makes them shorter
- [x] 7.2 Add a chapter on testing to the guide: which kind of test for what, the limits of each. Verify with `checks/docs.py`
- [x] 7.3 Update the README and its plan, and compare the tests with every scenario of the specs
- [x] 7.4 Verify that `blood check`, `blood lint`, `blood test`, `checks/run.sh` and `checks/docs.py` pass
