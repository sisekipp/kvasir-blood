# Tasks

## 1. The session

- [x] 1.1 Describe two links with a control connection and two lanes, a network that loses any of them, a restart of one side and a verdict as a `verify` model, and explore it completely, with `liveness` for "every message has an outcome". Plant the mistakes of decision 10
- [x] 1.2 Add frames, numbers and confirmations. Verify frames that are cut anywhere, and arbitrary bytes with `--fuzz`
- [x] 1.3 Add `Wire`, for types of `proto.gen`, and functions for `std.Json`. Verify messages of an older and a newer version in both directions
- [x] 1.4 Add the proof of the key and the start of a session. Verify a wrong key, a replayed greeting, and an old program that comes back
- [x] 1.5 Check the code against the model with `conform`

## 2. Actors

- [x] 2.1 Add the package `kvasir.remote` with `Link`, its lanes, `offer` and `Far`. Verify telling in both directions, unknown names, full mailboxes, and content that does not fit
- [x] 2.2 Add asking. Verify exactly one outcome with a failure at any point
- [x] 2.3 Add watching. Verify an end during a broken connection, a verdict, and a goodbye
- [x] 2.4 Add the limits. Verify a side that does not read, that other actors go on, and that large messages delay neither small ones nor signs of life
- [x] 2.5 Verify restarts of a link with and without its state, and shutdown in every phase
- [x] 2.6 Verify with programs in `checks/refused` that a local address, a reply and an owned value cannot be sent

## 3. The network

- [x] 3.1 Add the thread that reads and connects. Verify it on Blood's simulated network with short reads and writes, delays, resets and connections that time out
- [x] 3.2 Run random courses of two programs on the simulated network with cuts between them, compared with lists. Use `ReachTracker` for the rare situations, seed sweeps, and simulated time
- [x] 3.3 Connect two real programs. Add `checks/cut.py`, which kills and stops either of them, and cuts the connection with a proxy
- [x] 3.4 Run `--asan`, `--tsan` on real threads and `--release`

## 4. Whole scenes

- [x] 4.1 Explore a question, a watch and a tell between two systems in every order, with a broken connection at any point
- [x] 4.2 Plant mistakes in the finished code, and verify that the tests notice each one

## 5. Performance

- [x] 5.1 Add a benchmark with two programs for the cases of decision 9, with one, two and four lanes, and compare the results with the targets

## 6. Documentation

- [x] 6.1 Add an example with two programs and a `.proto` file, its tests in one rehearsal, and a test that a new version of the file breaks nothing
- [x] 6.2 Write the guide of the package, with what a verdict means and which networks are safe enough, and update the README and its plan. Verify with `checks/docs.py`
- [x] 6.3 Compare the tests with every scenario of the spec, and write the results into the design
- [x] 6.4 Verify that `blood check`, `blood lint`, `blood test`, `checks/run.sh` and `checks/docs.py` pass
