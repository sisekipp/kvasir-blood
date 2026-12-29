# Tasks

## 1. The model

- [ ] 1.1 Describe one actor with two timers, messages, a restart and an end as a `verify` model, and explore it completely, with `liveness` for "a timer that is not cancelled is told" and "messages are reached"
- [ ] 1.2 Plant the mistakes of decision 8 and verify with `assert_all_break` that each one is found

## 2. Timers

- [ ] 2.1 Add `set_timer`, `cancel_timer` and `Event.Timer`. Verify the times to the nanosecond, several timers, a full mailbox, replacing, and cancelling at the last moment
- [ ] 2.2 Add `set_ticks`. Verify that nothing drifts, that a long pause is told once, and that an interval of zero is rejected
- [ ] 2.3 Let a message go first after a timer, and verify the scenario of the spec
- [ ] 2.4 Verify restart, `Resume`, stopping, shutdown and a reused place
- [ ] 2.5 Verify the limit and both reasons for a refusal
- [ ] 2.6 Check the code against the model with `conform`

## 3. Tests with timers

- [ ] 3.1 Teach `Rehearsal` and `Picture` about timers. Verify with one test for each new field that two pictures which differ only there are different
- [ ] 3.2 Give `advance` a limit for deadlines at the same moment, and verify that it traps
- [ ] 3.3 Explore small scenes in every order: a cancel against its deadline, a timer against a restart, a question and a timer. Verify that a scene with a repeated timer is proved, not `Bounded`
- [ ] 3.4 Add timers to the random trees and their judge, with `ReachTracker` for the rare situations. Run seed sweeps, `--fuzz` for 60 seconds, `--asan`, `--tsan` and `--release`

## 4. Performance

- [ ] 4.1 Add the two cases with timers to the benchmark, and compare all cases before and after in turns, with the old version against itself as a control
- [ ] 4.2 Verify that the scheduler has at most two entries for an actor that sets its timer a million times, and that the actor's heap stays small

## 5. Documentation

- [ ] 5.1 Add an example of a session that ends when it is idle, with a regular report, and its tests in a rehearsal
- [ ] 5.2 Add a chapter on timers to the guide, and the README with its plan. Verify with `checks/docs.py`
- [ ] 5.3 Compare the tests with every scenario of the spec, and write the results into the design
- [ ] 5.4 Verify that `blood check`, `blood lint`, `blood test`, `checks/run.sh` and `checks/docs.py` pass
