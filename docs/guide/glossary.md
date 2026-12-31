---
title: Words
description: Short explanations of the words that Kvasir and its guides use.
section: Run and look up
order: 22
---

| Word | Meaning |
| --- | --- |
| **Actor** | A state that nobody else can touch, and a function that handles what happens to it |
| **Address**, `Ref` | A small value with which you can send something to an actor. Copy it as you like |
| **Backoff** | A pause before each new attempt that gets longer every time |
| **Bell** | Lets a thread outside of the actors [wake one up](../../actor/README.md#timers) |
| **Child** | An actor that was started by another one, its parent. It always ends first |
| **Cluster** | [Several programs](../../cluster/README.md) that work as one |
| **Context**, `c` | What a handler can do: send, ask, answer, start others, set timers |
| **Event** | Something that has happened to an actor. A message is the most common one |
| **Event**, stored | Something that has happened and was [written down](../../persist/README.md#state-and-events), so that it can happen again at the next start |
| **Founder** | A program that belongs to a cluster [from the beginning](../../cluster/README.md#joining) |
| **Handler** | The function of an actor. It gets the state, one event and the context |
| **Inlet**, **Outlet** | The two ends of a [stream](../../stream/README.md#a-stream) |
| **Inbox**, **Outbox** | What a receiver has finished, and what a sender still keeps, with [reliable delivery](../../delivery/README.md#add-it) |
| **Journal** | The actor that [writes for all others](../../persist/README.md#the-journal) |
| **Lane** | One of the connections of a link |
| **Lease** | How long a program of a cluster counts as alive without being heard |
| **Linear** | A value that must not be forgotten. The compiler checks that |
| **Link** | The [connection between two programs](../../remote/README.md#opening-a-link) |
| **Log** | All events of all actors [in one order](../../persist/README.md#the-events-of-all-actors) |
| **Mailbox** | Where messages wait for an actor. It has a limit |
| **Notebook** | What a program of a cluster must not forget, in a folder |
| **Protocol** | Which messages an actor takes |
| **Rehearsal** | A system without threads, [for tests](testing-actors.md#by-hand) |
| **Reply** | The right to answer a question |
| **Root** | The first actor. When it ends, everything ends |
| **Scene** | A few actors and a rule, to be played [in every order](testing-actors.md#every-order) |
| **Slot** | A part of the names in a cluster. Only whole slots move |
| **Supervision** | What happens [after a failure](../../actor/README.md#supervision): stop, go on, or start again |
| **System** | All actors that belong to one call of `run` |
| **Term** | A number that grows whenever somebody else takes over. With it a store [recognises an old owner](../../persist/README.md#several-programs-in-one-store) |
| **Trap** | A mistake that ends the [whole process](../../actor/README.md#failures-and-traps) |
| **View** | A state that follows from the events of all others |
| **Voter** | A program that has a say when a cluster agrees on something |
| **Worker** | A thread that runs actors |
