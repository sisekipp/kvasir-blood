# Tasks

## 1. The level

- [x] 1.1 Model with `verify`: members, voters that are away, old voters that come back, pages that are learned late, the hold. Verify safety and that the level rises in the end, with at least eight planted mistakes
- [x] 1.2 Levels of a member and of the page, agreed on by the leader. Verify with the council alone, and with pages that an old leader has written
- [x] 1.3 Refuse programs that are too old or too new. Verify the scenarios, also with a letter as Kvasir 0.2.0 writes it
- [x] 1.4 Ballots with the level of their sender from level 2 on. Verify that an old voter cannot lead after that
- [x] 1.5 Hold and release. Verify the way back, and that the level rises after the last release
- [x] 1.6 Run the real council against the model, and random courses with programs of two levels

## 2. Actors

- [x] 2.1 Tell an actor the level at its start and when it rises. Verify with a full mailbox, a restart, a move and a crash at the same moment
- [x] 2.2 A scene in every order: no actor finds something stored that is above its level
- [x] 2.3 The level for the application: a function, the news, and for whom it waits

## 3. One after the other

- [x] 3.1 The news that the cluster is calm. Verify that it does not come while a voter is missing, a slot is on its way, or a notebook is behind
- [x] 3.2 Replace all founders in a simulation, each when the one before is calm. Verify that there is a majority all the time

## 4. What was stored

- [x] 4.1 Samples: collect, write and read. Verify renamed, removed and new fields, lists, options and kinds of events
- [x] 4.2 Verify with random values of several types that the answer is that of the real old type

## 5. Kvasir itself

- [ ] 5.1 The greeting says which version a program speaks. Verify both directions with a program of version 0.2.0
- [x] 5.2 A level of Kvasir's own, next to that of the application
- [ ] 5.3 `checks/town.py` with the last release: replace in both directions, with crashes, and in CI
- [ ] 5.4 Fuzz pages and letters with unknown fields

## 6. Results

- [ ] 6.1 The market gets a field that only level 2 writes. Verify with real programs that no fee gets lost, and that without the level some do
- [ ] 6.2 Measure messages by name against the last release, and how long questions wait during an update
- [ ] 6.3 The guide: how to raise a level, the check of samples, the way back, and a section about Kubernetes. Also the row in the README and the entry in the changelog
- [ ] 6.4 Run `blood check`, `blood lint`, all tests and all checks
