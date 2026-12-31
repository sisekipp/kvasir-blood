---
title: Divide a program into actors
description: How to decide what becomes an actor, who owns what, and which mistakes to avoid.
section: Build
order: 11
---

The most common question is not how to write an actor, but which ones to have. These rules help. Every one of them has exceptions.

## What becomes an actor?

**One actor for each thing that has a life of its own.** An account, a game, a connection, a visitor's session. If you say "each … has its own …", that is an actor.

**What must fit together belongs into one actor.** Seats that are held and seats that are sold follow a common rule, so they have one owner. Two actors cannot change
something in one step. If you often wish they could, they should be one.

**What does not have to fit together belongs apart.** Two accounts have nothing to do with each other. As two actors, they work at the same time, and if one fails the other
does not notice.

**Not everything is an actor.** Calculating a price is a function. An actor that has no state and waits for nothing only makes your program longer.

## Who starts whom?

An actor ends its children before it ends itself, and is told when one of them has ended. So let somebody be the parent who can **do something about it**:

- What can be started again on its own gets its own place in the tree.
- What is useless without something else becomes its child, or [fails with it](../../actor/README.md#passing-a-failure-on).
- The first actor should do little: start the others, and stay. If it fails, everything is over.

## What do messages look like?

**Say what you want, not how.** `Withdraw(30)` is a good message. "Give me the balance" followed by "set the balance to 70" is a bad one, because somebody else can come in between.
[`examples/savings.blood`](../../examples/savings.blood) loses money that way, and a test shows how.

**Send what is needed, and copies of it.** An actor never lends its state to somebody.

**Give things a number** if they can come late or twice: a hold, an order, a payment. The [ticket program](several-actors.md#the-late-payment) shows why.

**Keep messages small.** Each place in a mailbox is as large as the largest message. Put rare large ones into a `Box`.

## Tell or ask?

| | `tell` | `ask` |
| --- | --- | --- |
| You learn | Whether it lies in the mailbox | Whether it was done, and the result |
| Costs | Next to nothing | An answer and a deadline |
| Good for | News, and what may get lost if the receiver ends | Everything you have to be sure of |

If you `tell`, look at the result at least once and decide. `let _ = c.tell(…)` says "if that did not work, I do not care". Sometimes that is right.

## What if an actor is too slow?

Its mailbox fills up, and senders get their messages back. This is intended: a queue that grows without limit only hides the problem until the memory is gone. In this order:

1. Do less for each message. With [`has_more`](../../actor/README.md#sending) expensive work can be done once for many.
2. Divide the state: one actor for each customer instead of one for all.
3. Let several actors share the work, with a [stream](../../stream/README.md#sharing-the-work).
4. Let the sender wait. A stream does that by itself.

A larger mailbox helps against short peaks, and against nothing else.

## Mistakes that everybody makes once

- **Waiting in a handler.** `std.tasks.sleep`, `sys.ask` or a slow download hold up a whole worker. With four workers, four such actors stop everything. Use a
  [timer](../../actor/README.md#timers), `c.ask`, or a [place for slow work](recipes.md#do-slow-work).
- **Two actors that wait for each other.** With `c.ask` nobody blocks, so nothing gets stuck. If both also return `.Await`, they do get stuck, until the time limit.
- **Trusting an old answer.** Between question and answer, others have had their turn. What you were told was true, and may not be any more.
- **Checking after changing.** Look first whether something is possible, and then change the state. If the actor fails in between, nothing is half done.
- **Two parts with the same timer number.** They replace each other's timer. Write the numbers down as constants, side by side.
- **One actor that does everything.** It is as fast as one core. Look for it first if more workers do not help.
