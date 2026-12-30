# Tasks

## 1. Messages that wait

- [ ] 1.1 Extend the model of questions by an actor that waits, with stopping, restarts and a full mailbox, and plant mistakes
- [ ] 1.2 Add `Next.Await`. Verify each scenario of `actor-asking`, and the code against the model with `conform`
- [ ] 1.3 Let rehearsals, pictures and `every_order` know it. Verify with the pairs of `picture_tests`
- [ ] 1.4 Verify with the benchmark that messages and questions are as fast as before

## 2. The journal

- [ ] 2.1 Describe the journal, a store and two actors as a `verify` model with failures of each, unknown outcomes and crashes, and explore it completely, with `liveness` for "every actor hears an outcome". Plant the mistakes of decision 9
- [ ] 2.2 Add the service `Store`, the store in memory, and `check_store`. Verify that `check_store` finds stores with planted mistakes: half a batch, a success that comes too early, a removal in a batch of its own
- [ ] 2.3 Add the journal as an actor. Verify batches, refusals, a failed write, a restart and the first record
- [ ] 2.4 Add the journal with the data in its state for scenes, and check both against the model with `conform`

## 3. The stores

- [ ] 3.1 Add files on `kv`. Verify with `check_store` and random courses of several lives on the simulated disk, with `ReachTracker` for the rare situations, a full disk, a second program, changed bytes and a missing file
- [ ] 3.2 Add SQLite on `bsqlite`. Verify the same way, and that the `sqlite3` tool can read the file
- [ ] 3.3 Add PostgreSQL on `pg`. Verify with `check_store` against a real server, with connections that break and a second program. Verify that these tests report it when there is no server
- [ ] 3.4 Verify that a store takes a limited multiple of what is needed, with an actor that never stops
- [ ] 3.5 Verify that a program that uses files does not need the network

## 4. Persistent actors

- [ ] 4.1 Add `Remembers` and `Saved` with `save`, `when_saved`, recovery, whole states and `forget`. Verify every scenario of the spec with a journal in memory
- [ ] 4.2 Explore small scenes in every order, with a failure at any point, and one in which an answer is sent too early, which must be found
- [ ] 4.3 Run seed sweeps, `--fuzz` for 60 seconds, `--asan`, `--tsan` on real threads and `--release`, and once each on a real disk and PostgreSQL, with a program that is killed in the middle
- [ ] 4.4 Plant mistakes in the finished code, and verify that the tests notice each one

## 5. Performance

- [ ] 5.1 Add the cases of decision 10 to the benchmark, for each store, and compare the results with the targets
- [ ] 5.2 Measure the memory for each name in use

## 6. Documentation

- [ ] 6.1 Add an example with an account that survives the end of the program, and its tests
- [ ] 6.2 Write the guide of the packages, with choosing a store and writing one of one's own, and add it to the README and its plan. Verify with `checks/docs.py`
- [ ] 6.3 Compare the tests with every scenario of the spec, and write the results into the design
- [ ] 6.4 Verify that `blood check`, `blood lint`, `blood test`, `checks/run.sh` and `checks/docs.py` pass
