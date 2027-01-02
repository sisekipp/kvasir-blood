# Tasks

## 1. The order

- [ ] 1.1 A model of several writers, readers and a crash of the database with `verify`: no reader misses an event, sees one that disappears, or sees two orders. Planted mistakes: the number is taken before the lock, the lock ends before the commit, a reader does not wait for the disk, a confirmation before the second transaction
- [ ] 1.2 `Change.Next`, and `append` answers with the number, in memory, files and SQLite. Extend `check_store`, and verify that it finds a store that gives a number twice or leaves one out
- [ ] 1.3 The same in PostgreSQL with the short lock. Verify with several connections at once, with a connection that freezes at every step, and with `check_store`

## 2. The journal

- [ ] 2.1 A log in a shared store: numbers from the store, records of others from the store, `look_every`. Verify in every order with two journals over one store, and check the model against the journal
- [ ] 2.2 The term of the log: turning on while others store. Verify that no event is missing, and that no actor notices
- [ ] 2.3 Refuse older programs. Verify with the real 0.4.0, both while it runs and when it comes later
- [ ] 2.4 The list of names in the store, and removing. Verify with two programs with different lists, and with random courses

## 3. Views

- [ ] 3.1 Titles for `View` and `Reader`. Verify that a replaced view cannot store, and that the sum is right in every order with a failure at any point
- [ ] 3.2 The market gets a view with the turnover. Verify in a rehearsal of the cluster that it moves and stays right

## 4. Real programs

- [ ] 4.1 `checks/town.py` and `checks/kube.py` compare the view with all payments, while programs are killed
- [ ] 4.2 `checks/roll.py`: from 0.4.0 to this version, then turn on the log, one program after the other
- [ ] 4.3 Stop PostgreSQL hard while three programs store. Verify that everything that was confirmed or seen by a view is there

## 5. Results

- [ ] 5.1 Measure: a shared store without a log against 0.4.0, with a log and with a view, one and three programs, and how late a view is. At most 20 % slower with a log, otherwise say so and look for the reason
- [ ] 5.2 Guides, limits, changelog
- [ ] 5.3 Run `blood check`, `blood lint`, all tests and all checks
