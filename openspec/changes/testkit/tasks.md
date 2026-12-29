# Tasks

## 1. The rehearsal

- [ ] 1.1 Add `App`, `Rehearsal.open`, `start`, `turn`, `settle` and `close`, and verify with tests that nothing happens by itself, that settling ends when all is quiet, and that one turn is one event
- [ ] 1.2 Let the test be the root: `me` and `next`. Verify an answer to the test, certain silence, and the end of a child with its reason
- [ ] 1.3 Add further parts and their end. Verify that their events are kept apart, that watchers are told, and that an ended part refuses messages
- [ ] 1.4 Verify that every state and message is handed over exactly once at the end, also `linear` ones and events that the test never took
- [ ] 1.5 Verify with `checks/refused` that a forgotten `close` does not compile

## 2. Time and order

- [ ] 2.1 Add `advance` and `StageClock`. Verify time limits to the nanosecond, ten restarts within a second, and the order of deadlines
- [ ] 2.2 Add `settle_by`, which draws every choice from a `std.Tape`. Verify that the same choices give the same course, and that a failure is made smaller

## 3. The same behaviour as a real system

- [ ] 3.1 Play random scripts in a rehearsal and with `run_supervised` on one worker, and compare what each actor has seen, for scripts whose outcome does not depend on the order
- [ ] 3.2 Run the life cycle model against a rehearsal with `Spec.conform`

## 4. Every order

- [ ] 4.1 Add `picture`, which shows a whole system. Verify for every field that can influence what comes next that two systems which differ only there have different pictures
- [ ] 4.2 Create the package `kvasir.testkit` with `Scene` and `Every`. Verify the correct scene and the lost payment of the spec
- [ ] 4.3 Let deadlines pass at any point. Verify that a question reaches both outcomes
- [ ] 4.4 Verify against the picture: explore small scenes a second time without treating any two situations as the same, and compare the ends that are reached. Plant a picture that leaves out news, deadlines or the reason of a failure, and verify with `assert_all_break` that this check notices
- [ ] 4.5 Show the shortest course with the names of the actors and the events, and add `replay`. Verify that it ends in the reported situation
- [ ] 4.6 Verify that a scene beyond its limit is not reported as proved

## 5. Kvasir in its own testkit

- [ ] 5.1 Explore small scenes of the library itself in every order: watching against ending, a question against its time limit and a restart, stopping against spawning. Keep a regression test for every mistake found
- [ ] 5.2 Run seed sweeps, `--fuzz` for 60 seconds, `--asan` and `--release`

## 6. Performance

- [ ] 6.1 Verify that the benchmark program is byte for byte the same with and without the testkit
- [ ] 6.2 Measure situations per second and memory for scenes of growing size, and write the largest reasonable one into the guide

## 7. Documentation

- [ ] 7.1 Add the example of the lost payment with its tests, and test the other examples with a rehearsal where that makes them shorter
- [ ] 7.2 Add a chapter on testing to the guide: which kind of test for what, the limits of each. Verify with `checks/docs.py`
- [ ] 7.3 Update the README and its plan, and compare the tests with every scenario of the specs
- [ ] 7.4 Verify that `blood check`, `blood lint`, `blood test`, `checks/run.sh` and `checks/docs.py` pass
