# Tasks

## 1. The notes of the actors

- [x] 1.1 Write down what a worker runs, and count processed and refused messages for each place. Compare at least ten alternating runs with the target of 3 % before going on
- [x] 1.2 Count the restarts of each actor. Verify that a new actor in the same place begins at zero
- [x] 1.3 Model with `verify`: nothing is lost or counted twice when an actor changes its worker, and planted mistakes are found
- [x] 1.4 Compare random courses of the core with plain counts from outside

## 2. Looking

- [x] 2.1 `look`, `workers`, `discarded` and `restarts` for a running system. Verify each number with a rehearsal
- [x] 2.2 The same for rehearsals. Verify that looks do not change the course, in every order of a scene
- [x] 2.3 Verify looks while all workers are stuck, during a shutdown and at the end of the run, also with `--tsan` and `--asan`
- [x] 2.4 Let the actors of the cluster say what kind they are

## 3. The observer

- [x] 3.1 `Watch` with reports by kind, the longest mailboxes and the share of the time. Verify against a plain second implementation with random looks
- [x] 3.2 The findings full, behind, slow and failing, each with the scenarios of the specification
- [x] 3.3 Announce beginnings and ends once, and keep the limit for findings. Verify with properties and planted mistakes
- [x] 3.4 Text for the report and the announcements. Verify the lines
- [x] 3.5 `observe` beside a run. Verify with simulated time, and that it ends with the run
- [x] 3.6 Set a budget for memory while looking

## 4. Prometheus

- [x] 4.1 Fill a registry from reports. Verify that counters never fall
- [x] 4.2 Verify the text with a parser and arbitrary names of kinds

## 5. Results

- [x] 5.1 An example with a full mailbox, an actor that keeps failing and a stuck one, which offers its numbers over HTTP. Verify it with a test in simulated time
- [x] 5.2 Add workloads with an observer to `bench`, and compare with the targets
- [x] 5.3 Write the guide, the row in the README and the entry in the changelog. Verify with `checks/use.py`
- [x] 5.4 Run `blood check`, `blood lint`, all tests and all checks
