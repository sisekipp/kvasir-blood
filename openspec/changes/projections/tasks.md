# Tasks

## 1. The log

- [x] 1.1 Describe journal, log, a writer and two readers as a `verify` model with failures of each, unknown outcomes, removal and crashes, and explore it completely, with `liveness` for "every reader hears of every event". Plant the mistakes of decision 10
- [x] 1.2 Store the log with each batch, also the events that a whole state replaces, and `forget`. Verify that the log and the actors agree after every failed batch, and that nothing more is stored without a log
- [x] 1.3 Notice a log that is not complete. Verify turning it on later, off and on again, and beginning now

## 2. Readers

- [x] 2.1 Add `Entry`, positions and `Reader`. Verify history, news, the change from one to the other, a start in the middle, and content that does not fit
- [x] 2.2 Keep questions until there is news. Verify a restart of the journal, a slow reader and one that has ended
- [x] 2.3 Check journal and reader against the model with `conform`

## 3. Views and positions

- [x] 3.1 Add `Follows` and `View`. Verify every scenario of the spec with a journal in memory
- [x] 3.2 Add `done` for effects outside. Verify that an effect is repeated after a crash with the same position, and never left out
- [x] 3.3 Remove what all named readers have read. Verify a slow one, one that never reads, a reader that comes too late, and the space with a log that never stops
- [x] 3.4 Explore two accounts and a view in every order, with a failure at any point

## 4. All stores

- [x] 4.1 Run views over files and SQLite on the simulated disk, and extend `checks/kill.py` by a view for all three stores
- [x] 4.2 Run seed sweeps, `--fuzz` for 60 seconds, `--asan`, `--tsan` on real threads and `--release`
- [x] 4.3 Plant mistakes in the finished code, and verify that the tests notice each one

## 5. Performance

- [x] 5.1 Add the cases of decision 9 to `persist_bench`, for each store, and compare the results with the targets

## 6. Documentation

- [x] 6.1 Add an example with several accounts and a view that adds them up, and its tests
- [x] 6.2 Add a chapter to the guide, with how long the log is kept and what `forget` does not do, and update the README and its plan. Verify with `checks/docs.py`
- [x] 6.3 Compare the tests with every scenario of the spec, and write the results into the design
- [x] 6.4 Verify that `blood check`, `blood lint`, `blood test`, `checks/run.sh` and `checks/docs.py` pass
