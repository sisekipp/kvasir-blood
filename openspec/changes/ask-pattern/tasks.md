# Tasks

## 1. Model and cost first

- [ ] 1.1 Model one asker with two questions, answers, time limits, a restart and an end. Verify by complete exploration that every accepted question has exactly one outcome, and that nothing is told to a restarted asker
- [ ] 1.2 Verify as liveness that every open question comes to an outcome while the asker lives, although everything else is idle
- [ ] 1.3 Plant the mistakes named in decision 8, and verify with `assert_all_break` that each one is caught
- [ ] 1.4 Extend the scheduler's model with deadlines of running actors, and verify that none is missed
- [ ] 1.5 Build the shortest path from `ask` to `Answered`, and measure it against the target in `design.md` before going on

## 2. Ask and answer

- [ ] 2.1 Add `Reply`, `AskId`, `Context.ask` and `Context.answer`, and verify question and answer, other work meanwhile, a passed-on question and a full mailbox with seeded tests
- [ ] 2.2 Verify that refused questions come back and have no other outcome, for a stopped and a full recipient, and for an asker with too many open questions
- [ ] 2.3 Verify that a late and a second answer go back, also when the asker's place was reused
- [ ] 2.4 Verify with `checks/refused` that a wrong type of answer and a forgotten question with an obligation do not compile

## 3. Time limits

- [ ] 3.1 Add deadlines for running actors, one entry per actor, and verify in virtual time that `Unanswered` arrives exactly when it is due while everything else is idle
- [ ] 3.2 Verify that a million answered questions leave at most two entries per actor in the scheduler
- [ ] 3.3 Give `run` and `run_beside` a clock, and adapt the examples, the benchmark and the guide

## 4. Endings

- [ ] 4.1 Verify that a restart and an end of the asker drop its questions, and that accepted answers reach `discard` exactly once, also `linear` ones
- [ ] 4.2 Verify that a restarted actor still answers questions from its mailbox
- [ ] 4.3 Verify that an open question holds up neither a stop nor a shutdown nor a cancellation

## 5. Asking from outside

- [ ] 5.1 Add `System.ask`, and verify answer, time limit, shutdown and cancellation, in virtual time and on real threads

## 6. Integration

- [ ] 6.1 Check the code against the model with `Spec.conform`, in every explored step
- [ ] 6.2 Record `ask`, `answer` and time limits on real threads, and verify the histories with `Spec.linearizable`
- [ ] 6.3 Extend the random actor trees with questions, and verify with `ReachTracker` that the rare situations of decision 8 occur
- [ ] 6.4 Run seed sweeps, `--fuzz` for 60 seconds, `--tsan`, `--asan` and `--release`, and keep a regression test for every failure found
- [ ] 6.5 Add a benchmark for questions, and verify all targets in `design.md` with the same benchmark program on both sides
- [ ] 6.6 Compare the tests with every scenario of the spec and verify that none is missing

## 7. Documentation

- [ ] 7.1 Extend the guide with asking, time limits, passing on and the obligation to answer, with an example. Verify with `checks/docs.py`
- [ ] 7.2 Update the README, its numbers and its plan
- [ ] 7.3 Verify that `blood check`, `blood lint`, `blood test`, `checks/run.sh` and `checks/docs.py` pass
