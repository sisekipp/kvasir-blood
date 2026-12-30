# Tasks

## 1. Messages that wait

- [ ] 1.1 Extend the model of questions by an actor that waits, with stopping, restarts and a full mailbox, and plant mistakes
- [ ] 1.2 Add `Next.Await`. Verify each scenario of `actor-asking`, and the code against the model with `conform`
- [ ] 1.3 Let rehearsals, pictures and `every_order` know it. Verify with the pairs of `picture_tests`
- [ ] 1.4 Verify with the benchmark that messages and questions are as fast as before

## 2. The files

- [ ] 2.1 Describe files, cleaning, forgetting and crashes as a `verify` model, and plant the mistakes of decision 9
- [ ] 2.2 Add `Shelf` with opening, locking, batches and the check for cuts and damage. Verify with `sim_fs_cut_sweep`, and that a second program is refused
- [ ] 2.3 Add cleaning in slices. Verify with random courses of several lives on the simulated disk, compared with a list, with `ReachTracker` for the rare situations
- [ ] 2.4 Change random bytes, cut files and remove them. Verify that damage is noticed and named
- [ ] 2.5 Verify that files of this version stay readable, with a small directory that is part of the repository

## 3. The journal

- [ ] 3.1 Describe the journal and its actors as a `verify` model with failures of both, and explore it completely, with `liveness` for "every actor hears an outcome"
- [ ] 3.2 Add the journal as an actor, on a `Shelf` and in memory. Verify batches, refusals, a full disk, a failed `fsync` and a restart
- [ ] 3.3 Check it against the model with `conform`

## 4. Persistent actors

- [ ] 4.1 Add `Remembers` and `Saved` with `save`, `when_saved`, recovery, whole states and `forget`. Verify every scenario of the spec with a journal in memory
- [ ] 4.2 Explore small scenes in every order, with a failure at any point, and one in which an answer is sent too early, which must be found
- [ ] 4.3 Run seed sweeps, `--fuzz` for 60 seconds, `--asan`, `--tsan` on real threads and `--release`, and once on a real disk, with a program that is killed in the middle
- [ ] 4.4 Plant mistakes in the finished code, and verify that the tests notice each one

## 5. Performance

- [ ] 5.1 Add the cases of decision 10 to the benchmark, and compare the results with the targets
- [ ] 5.2 Measure the memory for each event and for each name

## 6. Documentation

- [ ] 6.1 Add an example with an account that survives the end of the program, and its tests
- [ ] 6.2 Write the guide of the package, and add it to the README and its plan. Verify with `checks/docs.py`
- [ ] 6.3 Compare the tests with every scenario of the spec, and write the results into the design
- [ ] 6.4 Verify that `blood check`, `blood lint`, `blood test`, `checks/run.sh` and `checks/docs.py` pass
