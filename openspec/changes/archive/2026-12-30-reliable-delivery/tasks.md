# Tasks

## 1. The protocol

- [x] 1.1 Describe sender, receiver, way and stores as a `verify` model, with refusals, two senders with one name and an old copy of a store. Explore it completely, prove with `liveness` that every message is finished, and plant the mistakes of decision 9
- [x] 1.2 Add the package `kvasir.delivery` with `Outbox` and `Inbox` as plain values. Verify numbers, terms, room, refusals, `forget`, an older and a newer term, and a round trip through JSON, compared with lists in property tests
- [x] 1.3 Add `Parcel` and the receipt, with `write` and `read`. Verify a round trip, and arbitrary bytes with `--fuzz`

## 2. The two ends

- [x] 2.1 Add `Post` for a `Ref`: parcels, two at a time, and intervals that grow. Verify order, a full mailbox, no answer in time, and a slow receiver whose mailbox and sender stay within their limits
- [x] 2.2 Add `Desk`: letters, marks, receipts. Verify repetitions, gaps, late messages of an old sender, and `NotTaken`
- [x] 2.3 Add restarts of both ends with and without their state. Verify that the sender hears of a restart at once, and that nothing is lost or doubled
- [x] 2.4 Add failures and `refuse`. Verify one bad message among good ones, that good ones are not suspected, that a lost connection does not count, and that a refusal survives a lost receipt and a restart
- [x] 2.5 Add `Taken`, `Behind` and `TooLarge`. Verify two senders with one name, an old copy of a store, a clock that was set back, and a parcel that is too large
- [x] 2.6 Verify a shutdown with messages on their way, and that the sender can report them
- [x] 2.7 Check the code against the model with `conform`

## 3. With stores and links

- [x] 3.1 Verify both ends together with `Saved`: nothing leaves before it is stored, nothing is confirmed before it is stored, and each row of the table in decision 3
- [x] 3.2 Run random courses with simulated crashes of the disk, with files and SQLite, and with real kills for PostgreSQL, whose disk cannot be simulated, and compare the sums of both sides
- [x] 3.3 Add `Post` for a `Far`. Verify broken connections, a program that is regarded as gone and comes back, and a receiver that moves to a new address
- [x] 3.4 Add `checks/deliver.py` with a shop and a bank in two programs that both store. Kill either of them again and again, and verify that the sums are equal

## 4. Whole scenes

- [x] 4.1 Explore a sender and a receiver that both store, with a crash of either at any point, in every order
- [x] 4.2 Run `--asan`, `--tsan` on real threads and `--release`
- [x] 4.3 Plant mistakes in the finished code, and verify that the tests notice each one

## 5. Performance

- [x] 5.1 Add a benchmark for the cases of decision 7 and compare the results with the targets. Verify that messages, questions, links and stores are as fast as before
- [x] 5.2 Verify with a budget how much memory an idle `Post` and an `Inbox` with 1,000 senders need

## 6. Documentation

- [x] 6.1 Add an example with a shop and a bank that both store, in two programs, and its tests in one rehearsal. One test has the mistake of confirming too early, and must fail
- [x] 6.2 Write the guide of the package, with a pattern for each row of the table in decision 3 and an example for refusing. Update the README and its plan, and point to it from the guides of remoting and persistence. Verify with `checks/docs.py`
- [x] 6.3 Compare the tests with every scenario of the spec, and write the results into the design
- [x] 6.4 Verify that `blood check`, `blood lint`, `blood test`, `checks/run.sh` and `checks/docs.py` pass
