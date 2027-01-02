# Tasks

## 1. Is one board enough?

- [x] 1.1 A small program that measures one board: 1, 10 and 1,000 subscribers in one program, reading from bytes against copying. Write the numbers into the design, and decide about several boards

## 2. The board

- [x] 2.1 Subscribing, ending a subscription and publishing in one program. Verify in every order, with a subscriber that fails, ends or subscribes twice
- [x] 2.2 A full mailbox: who misses what, and the news `Missed`. Verify that the others get everything
- [x] 2.3 A model of the lists with `verify`: two boards, a link that breaks at any point, lost pages, subscribers that come and go. When it is quiet, both know the truth. The model runs the code of `Talk` itself, so there is nothing that could differ from it. Planted mistakes: a change without a number, an old list that has come back, a gap that nobody notices, nobody says what has been read, nobody asks again
- [x] 2.4 The lists between real boards, with random courses in a rehearsal of five programs

## 3. In the cluster

- [x] 3.1 `join` starts the board, and leaving, restarting and insight know it. Verify that it goes on with all subscriptions after a failure
- [x] 3.2 Together with a program that has no board. Verify with the real 0.4.0 in `checks/roll.py`
- [x] 3.3 The ticker in the market. `checks/town.py` verifies that it gets nothing twice and nothing out of order while programs are killed and cut off, and everything while it is quiet

## 4. Results

- [x] 4.1 Measure: deliveries per second in one program and to another one, the time until a message is there, memory for each subscriber, and 100,000 topics
- [x] 4.2 Guide with its promises at the beginning, limits, the page for those who come from Pekko, changelog
- [x] 4.3 Run `blood check`, `blood lint`, all tests and all checks
