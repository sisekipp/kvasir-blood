# Tasks

## 1. The trial

- [x] 1.1 Move Kvasir to Blood 0.0.28, with the changes to the PostgreSQL package. Verify with all existing tests and checks, and that the benchmarks do not get slower
- [x] 1.2 Read the source of `pact` and `pact.pb`, run their own tests, and pin version 0.2.0 with its contents and without any access. Write the results into the design
- [x] 1.3 Put the core into one file behind a few functions of our own. Verify with random courses of three and five voters that no two leaders decide differently, that nothing agreed on is lost, and that its state can be copied and compared in a rehearsal. **If that fails, stop, update the design for the second candidate, and tell the user**

## 2. The protocol

- [x] 2.1 Describe slot, nodes, store and late writes as a `verify` model, with moving, waiting messages and resting. Explore it completely, prove with `liveness` that every slot is owned in the end, and plant the mistakes of decision 11
- [x] 2.2 Describe leases with a changing leader, founding and lost disks as a second model. Verify that no two clusters are founded, and plant the mistakes of decision 4 and founding with a majority only
- [x] 2.3 Add the plan as a plain function. Verify with property tests that shares differ by one at most, that no more slots move than necessary, and that a second plan changes nothing

## 3. The store knows its owners

- [x] 3.1 Add `Change.Under` and claiming to `Store`, the memory, the files and SQLite, and to `check_store`. Verify a late write, a claim during a write, a term that is too small, and crashes on the simulated disk
- [x] 3.2 Teach the journal and `Saved` the title: claim, read, store, and tell only those that have lost their slot. Verify with `conform` against the extended model of the journal, and that nothing changes without a title
- [x] 3.3 Add `Shared` for PostgreSQL. Verify against a real server two programs at the same time, a refused term, a connection that is cut, and that `Shared` and `Postgres` exclude each other
- [x] 3.4 Refuse `Journal.logged` in a shared store, and verify it

## 4. The cluster agrees

- [x] 4.1 Add the page with `write` and `read`. Verify arbitrary bytes with `--fuzz`
- [x] 4.2 Add the notebook, in memory and in a folder. Verify a power cut at each step, a full disk and a damaged file, and that nothing is sent before it is written
- [x] 4.3 Add the actor that votes, over the links. Verify elections, a restart of the actor and of the program, and arbitrary bytes from the network
- [x] 4.4 Add founding, and replacing voters that have lost their disks or stay away. Verify a missing founder, different settings, two lost disks, and a majority that is gone
- [x] 4.5 Add leases and membership: joining, renewing, losing the lease, joining again, leaving. Verify a second start under the same name, clocks that differ, a leader that was replaced without knowing it, a short and a long outage, a node without slots, and a wrong number of slots
- [x] 4.6 Verify with `linearizable` what the nodes read and change while leaders come and go

## 5. Slots on one node

- [x] 5.1 Add the house: starting with the first message, refused names and kinds, actors that are always there, failures. Verify that a failing actor does not touch its neighbours
- [x] 5.2 Add `Rest` for silence. Verify a message in the wrong moment in every order, and a million names with a thousand in use
- [x] 5.3 Add `Someone` with `tell` and `ask`, and verify it with `kvasir.delivery`
- [x] 5.4 Raise terms that the store finds too small. Verify a cluster that was founded anew over an old store

## 6. Several nodes

- [x] 6.1 Open and close links as members come and go, and tell the application about missing ones. Verify two that cannot see each other
- [x] 6.2 Add doors and waiting rooms, and to `kvasir.remote` the passing on of a question. Verify order, limits, an owner that knows less than the sender, and that nothing travels to and fro
- [x] 6.3 Add moving and leaving. Verify payments during a move, an actor that does not want to end, and questions that are told `Moved`
- [x] 6.4 Check the code against the models with `conform`

## 7. Whole scenes

- [x] 7.1 Explore two nodes and a stored actor in every order, with a crash at any point. Done with models that the real code has to follow, see decision 13
- [x] 7.2 Run random courses with three voters and two other nodes that are killed, frozen, cut off and replaced, and compare the sums
- [x] 7.3 Add `checks/town.py` with real programs and PostgreSQL: kill, stop, cut off from each other, delete a folder, replace one after the other. Verify the sums, and how long it takes until others take over, also from the leader
- [x] 7.4 Run `--asan`, `--tsan` on real threads and `--release`
- [x] 7.5 Plant mistakes in the finished code, and verify that the tests notice each one

## 8. Performance

- [x] 8.1 Add a benchmark for the targets of decision 9, and compare the results. Verify that everything without a cluster is as fast as before
- [x] 8.2 Measure what a running actor, a resting one and a node take, with `checks/pace.py`, because a budget of Blood counts allocations and not bytes

## 9. Documentation

- [x] 9.1 Add an example with accounts and shops that runs as one program or as several, with its tests in one rehearsal
- [x] 9.2 Write the guide, with a table of what holds when, how many voters to choose, how to replace a program without a pause, how to found a cluster anew, what a standby of PostgreSQL needs, and the notice of the library. Update the README and its plan, and point to it from the guides of remoting, persistence and delivery. Verify with `checks/docs.py`
- [x] 9.3 Compare the tests with every scenario of the specs, and write the results into the design
- [x] 9.4 Verify that `blood check`, `blood test`, `checks/run.sh` and `checks/docs.py` pass. `blood lint` finds no errors, and 17 more warnings than before, all of them in tests
