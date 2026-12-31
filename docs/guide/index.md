---
title: Kvasir documentation
description: What Kvasir is, which page answers which question, and where to begin.
section: Start here
order: 1
---

Kvasir is a library for the language [Blood](https://github.com/anomalyco/blood). With it you build a program out of **actors**: small,
independent parts that each own their data and talk to each other only with messages.

## Why actors?

Two customers buy the last seat at the same moment. Both parts of your program read "1 free", and both sell it. With threads you prevent
that with locks, and you have to think of every place where one is needed.

With an actor there is nothing to lock. One actor owns the number of free seats, and nobody else can touch it. Whoever wants a seat sends
it a message. It takes one message after the other, so the second customer is told that nothing is left.

From this follows everything else in Kvasir:

- If an actor **fails**, only this one is affected. It can be started again, and its messages have waited.
- An actor can **wait** for an answer or a deadline without holding up a thread, so you can have a million of them.
- An actor can live **somewhere else**, for example in another program. You still send it a message.
- A machine can play a small group of actors in **every possible order** and tell you which one goes wrong.

## Where to begin

You have never used actors: read these four in order.

1. [Install Kvasir](installation.md)
2. [Your first actor](first-actor.md)
3. [Several actors](several-actors.md)
4. [Test your actors](testing-actors.md)

You know actors from [Pekko or Akka](coming-from-pekko.md): there is a page that says what is called what, and what is different.

You want to build something: [choose the packages](choosing-packages.md) that you need, read how to [divide your program into actors](designing-actors.md),
and look into the [recipes](recipes.md).

## The packages

Each package has a guide with everything it can do. They are the place to look things up.

| | |
| --- | --- |
| [`kvasir.actor`](../../actor/README.md) | Actors, messages, questions, timers, supervision, tests |
| [`kvasir.stream`](../../stream/README.md) | Many elements from one actor to another, at the pace of the slower one |
| [`kvasir.persist`](../../persist/README.md) | State that survives the end of the program |
| [`kvasir.remote`](../../remote/README.md) | Actors in another program or on another machine |
| [`kvasir.delivery`](../../delivery/README.md) | Messages that are kept until they are finished |
| [`kvasir.cluster`](../../cluster/README.md) | Several programs that work as one |
| [`kvasir.insight`](../../insight/README.md) | See what the actors of a running program are doing |

## How finished is it?

> [!WARNING]
> Kvasir is a first version, and its API may still change. Blood itself is early pre-alpha and [says](https://github.com/anomalyco/blood#readme)
> that it should not be used in production yet. Read [Running it](running.md) before you give it something that matters.

What each package promises is written down in the [specifications](../../openspec/specs), and why it is built this way in the designs that
each guide links to.
