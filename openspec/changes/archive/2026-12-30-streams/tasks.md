# Tasks

## 1. The model

- [x] 1.1 Describe one producer and two consumers with small mailboxes, restarts, ends and a consumer that leaves as a `verify` model, and explore it completely, with `liveness` for "every stream comes to its end"
- [x] 1.2 Plant the mistakes of decision 9 and verify with `assert_all_break` that each one is found

## 2. The two ends

- [x] 2.1 Add the package `kvasir.stream` with `Outlet`, `Inlet`, `Pull`, `Batch` and `Element`. Verify order, the limit, a slow consumer, no room, and that a single element does not wait
- [x] 2.2 Keep what a full mailbox returns and try again. Verify with mailboxes for one message, and that a stream at rest sets no timer
- [x] 2.3 Add the ends: complete, broken, given up and nobody left. Verify each with batches on their way and with an idle stream
- [x] 2.4 Add `renewed`. Verify restarts of both sides, also with a full mailbox and with elements waiting
- [x] 2.5 Let several consumers share a producer. Verify the order of turns, a slow one, one that ends, and the end for all
- [x] 2.6 Verify chains, and an actor with two inlets of the same type
- [x] 2.7 Check the code against the model with `conform`

## 3. Whole streams

- [x] 3.1 Explore small scenes in every order: a chain, a shared producer, restarts of either side, a broken stream. Verify that one without an end is proved, not `Bounded`
- [x] 3.2 Compare random chains with a list, with `ReachTracker` for the rare situations. Run seed sweeps, `--fuzz` for 60 seconds, `--asan`, `--tsan` and `--release`
- [x] 3.3 Plant mistakes in the finished code, and verify that the tests notice each one
- [x] 3.4 Verify with programs in `checks/refused` that an element which owns something, and a stream of another type, do not compile

## 4. Performance

- [x] 4.1 Add chains, shared producers and small batches to the benchmark, and compare the results with the targets
- [x] 4.2 Verify with a budget that a running stream allocates nothing

## 5. Documentation

- [x] 5.1 Add an example that reads lines, has several actors work on them and collects the results, and its tests in a rehearsal
- [x] 5.2 Write the guide of the package, and add it to the README and its plan. Verify with `checks/docs.py`
- [x] 5.3 Compare the tests with every scenario of the spec, and write the results into the design
- [x] 5.4 Verify that `blood check`, `blood lint`, `blood test`, `checks/run.sh` and `checks/docs.py` pass
