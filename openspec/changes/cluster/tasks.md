# Tasks

## 1. The protocol

- [ ] 1.1 Describe slot, nodes, board, store and late writes as a `verify` model, with moving, waiting messages and resting. Explore it completely, prove with `liveness` that every slot is owned in the end, and plant the mistakes of decision 10
- [ ] 1.2 Add the plan as a plain function. Verify with property tests that shares differ by one at most, that no more slots move than necessary, and that a second plan changes nothing

## 2. The store knows its owners

- [ ] 2.1 Add `Change.Under` and claiming to `Store`, the memory, the files and SQLite, and to `check_store`. Verify a late write, a claim during a write, and crashes on the simulated disk
- [ ] 2.2 Teach the journal and `Saved` the title: claim, read, store, and tell only those that have lost their slot. Verify with `conform` against the extended model of the journal, and that nothing changes without a title
- [ ] 2.3 Add `Shared` for PostgreSQL. Verify against a real server two programs at the same time, a refused term, a connection that is cut, and that `Shared` and `Postgres` exclude each other
- [ ] 2.4 Refuse `Journal.logged` in a shared store, and verify it

## 3. The board

- [ ] 3.1 Add `Board`, the page with `write` and `read`, and a board in memory. Verify arbitrary bytes with `--fuzz`
- [ ] 3.2 Add `check_board` for boards of one's own, with changes at the same time and leases that end. Verify with `linearizable`, and with a board that lets both changes through
- [ ] 3.3 Add the board for PostgreSQL, and verify it with `check_board` and a server that does not answer
- [ ] 3.4 Add membership: joining, renewing, losing the lease, joining again, leaving. Verify a second start under the same name, clocks that differ, a short and a long outage, a node without slots, a wrong number of slots, and a restart of the actor that talks to the board

## 4. Slots on one node

- [ ] 4.1 Add the house: starting with the first message, refused names and kinds, actors that are always there, failures. Verify that a failing actor does not touch its neighbours
- [ ] 4.2 Add `Rest` for silence. Verify a message in the wrong moment in every order, and a million names with a thousand in use
- [ ] 4.3 Add `Someone` with `tell` and `ask`, and verify it with `kvasir.delivery`

## 5. Several nodes

- [ ] 5.1 Open and close links as members come and go, and tell the application about missing ones. Verify two that cannot see each other
- [ ] 5.2 Add doors and waiting rooms, and to `kvasir.remote` the passing on of a question. Verify order, limits, an owner that knows less than the sender, and that nothing travels to and fro
- [ ] 5.3 Add moving and leaving. Verify payments during a move, an actor that does not want to end, and questions that are told `Moved`
- [ ] 5.4 Check the code against the model with `conform`

## 6. Whole scenes

- [ ] 6.1 Explore two nodes and a stored actor in every order, with a crash at any point
- [ ] 6.2 Run random courses with three nodes that are killed, frozen, cut off and replaced, and compare the sums
- [ ] 6.3 Add `checks/town.py` with real programs and PostgreSQL: kill, stop, cut off from the board, replace one after the other. Verify the sums, and how long it takes until others take over
- [ ] 6.4 Run `--asan`, `--tsan` on real threads and `--release`
- [ ] 6.5 Plant mistakes in the finished code, and verify that the tests notice each one

## 7. Performance

- [ ] 7.1 Add a benchmark for the targets of decision 8, and compare the results. Verify that everything without a cluster is as fast as before
- [ ] 7.2 Verify with a budget what a running actor, a resting one and a node take

## 8. Documentation

- [ ] 8.1 Add an example with accounts and shops that runs as one program or as several, with its tests in one rehearsal
- [ ] 8.2 Write the guide, with a table of what holds when, how to replace a program without a pause, and what a standby of PostgreSQL needs. Update the README and its plan, and point to it from the guides of remoting, persistence and delivery. Verify with `checks/docs.py`
- [ ] 8.3 Compare the tests with every scenario of the specs, and write the results into the design
- [ ] 8.4 Verify that `blood check`, `blood lint`, `blood test`, `checks/run.sh` and `checks/docs.py` pass
