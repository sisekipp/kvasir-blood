---
title: Coming from Pekko or Akka
description: What is called what, and where Kvasir behaves differently from Apache Pekko and Akka Typed.
section: Build
order: 13
---

Kvasir takes its ideas from [Apache Pekko](https://pekko.apache.org/docs/pekko/current/), which began as a copy of Akka 2.6. If you know typed actors there, you know most of it already. The API
is a different one, because Blood is a different language: there is no inheritance, no garbage collector, and nothing runs in the background without an owner.

## What is called what

| Pekko | Kvasir |
| --- | --- |
| `Behavior[T]` | A state and a function, the [handler](../../actor/README.md#an-actor) |
| Returning another behavior | Changing the state, usually an `enum` |
| `ActorRef[T]` | `Ref<T>` |
| `ActorSystem` | `run`, `run_beside`, `run_supervised`. They return when everything has ended |
| `context.spawn` | `c.spawn`. The child gets a state, and has no name |
| `ref ! msg` | `c.tell(ref, msg)`. It tells you whether it was accepted |
| `context.ask`, `replyTo` | [`c.ask`](../../actor/README.md#asking), `Reply<T>` |
| `Behaviors.withTimers` | [`c.set_timer`, `c.set_ticks`](../../actor/README.md#timers) |
| [`Behaviors.withStash`](https://pekko.apache.org/docs/pekko/current/typed/stash.html) | [`.Await`](../../actor/README.md#waiting-for-an-answer) for messages, or a `Vec` in the state |
| [`Behaviors.supervise`](https://pekko.apache.org/docs/pekko/snapshot/typed/fault-tolerance.html) | [`decide` and `renew`](../../actor/README.md#supervision), for the whole program |
| `context.watch`, `Terminated` | [`c.watch`](../../actor/README.md#watching), `.WatchedEnded`. For children `.ChildEnded`, without asking |
| `PreRestart`, `PostStop` | `renew`, `finish` |
| [Dispatcher](https://pekko.apache.org/docs/pekko/current/typed/dispatchers.html) | `Config.workers`. There is only one |
| [Router](https://pekko.apache.org/docs/pekko/2.0/typed/routers.html) | A [stream](../../stream/README.md#sharing-the-work) with several consumers, or a `Vec` of addresses |
| Behavior TestKit, ActorTestKit | [`Rehearsal`](../../actor/README.md#by-hand), and pretended threads and time |
| nothing | [Every order](testing-actors.md#every-order) |
| [Pekko Streams](https://pekko.apache.org/docs/pekko/current/stream/index.html) | [`kvasir.stream`](../../stream/README.md): only the flow between actors, without a language of its own |
| [Event sourcing](https://pekko.apache.org/docs/pekko/current/typed/persistence.html) | [`Saved`](../../persist/README.md#the-handler) as a part of the state |
| [Persistence query](https://pekko.apache.org/docs/pekko/current/persistence-query.html), projections | [`View` and `Reader`](../../persist/README.md#the-events-of-all-actors) |
| [Artery](https://pekko.apache.org/docs/pekko/current/remoting-artery.html) | [`kvasir.remote`](../../remote/README.md) |
| [Reliable delivery](https://pekko.apache.org/docs/pekko/current/typed/reliable-delivery.html) | [`kvasir.delivery`](../../delivery/README.md) |
| [Cluster sharding](https://pekko.apache.org/docs/pekko/current/typed/cluster-sharding.html), `EntityRef` | [`kvasir.cluster`](../../cluster/README.md), `Someone` |
| [Distributed publish subscribe](https://pekko.apache.org/docs/pekko/current/typed/distributed-pub-sub.html), `Topic` | [`Town.topic`](../../cluster/README.md#topics) |
| [micrometer-pekko](https://github.com/pjfanning/micrometer-pekko) and others | [`kvasir.insight`](../../insight/README.md), without an agent |
| Cluster singleton | [`Settings.always`](../../cluster/README.md#always-there) |

## What is different

**Mailboxes have a limit, and `tell` tells you.** In Pekko a mailbox grows [unless you say otherwise](https://pekko.apache.org/docs/pekko/current/typed/mailboxes.html), and a message that goes nowhere becomes a dead letter. In Kvasir a mailbox has 1,024 places,
and a refused message comes back to its sender. There are no dead letters.

**A failure stops the actor, and you see it.** Failures are values with a type, and not exceptions. The parent learns the reason from `.ChildEnded`. Without `run_supervised` nothing is started again.

**There are failures that nobody can catch.** An index out of bounds in Pekko is an exception, and supervision deals with it. In Blood it [ends the process](../../actor/README.md#failures-and-traps). Check what comes
from outside.

**Restarting keeps the mailbox, and so does the delay.** The message that failed is gone. During a delay the actor goes on accepting messages, until its mailbox is full.

**The system belongs to somebody.** `run` blocks. When it returns, no actor is left. You do not have to end a system in a `finally`.

**One type for all messages.** A program has one `enum` for all messages and one for all states. You still get an address that only takes the messages of its actor. The compiler checks that,
and nothing has to be guessed at run time.

**Actors can own things.** A `linear` value, for example a connection, can lie in a state or in a message. Whoever forgets to close it cannot compile the program.

**The cluster needs a majority.** There is no gossip and no split brain resolver to configure. The programs agree with [Raft](https://raft.github.io), so a cluster of three goes on with two, and one program that is cut off stops
its actors.

## What is not there

- Compatibility. A program for Pekko does not run here, and the two cannot talk to each other.
- Distributed data, or Pekko HTTP. For HTTP there is [Blood's own package](recipes.md#answer-web-requests).
- Certificates. Programs [encrypt by themselves](../../remote/README.md#which-networks-are-safe-enough), and one shared key says who belongs there.
- Metrics and tracing. See [what you can see](running.md#what-you-can-see).
