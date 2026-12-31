---
title: Choose the packages
description: Which of Kvasir's packages you need for what you want to build, and which you do not.
section: Build
order: 10
---

Start with `kvasir.actor` alone. Everything else can come later, and an actor stays the same actor.

## What do you need?

| You want | Take | Not before |
| --- | --- | --- |
| Several things at once in one program, without locks | [`kvasir.actor`](../../actor/README.md) | |
| Move very many small things from one actor to another | [`kvasir.stream`](../../stream/README.md) | mailboxes get full, or a message for each is too slow |
| State that is there again after a restart of the program | [`kvasir.persist`](../../persist/README.md) and one store | losing the state would hurt |
| A sum or a list over all actors that store | [Views](../../persist/README.md#the-events-of-all-actors) in `kvasir.persist` | |
| Two programs that talk to each other | [`kvasir.remote`](../../remote/README.md) | you really have two programs |
| Messages that must not get lost, whatever crashes | [`kvasir.delivery`](../../delivery/README.md) | asking for each one is not enough |
| To see full mailboxes, stuck actors and constant restarts | [`kvasir.insight`](../../insight/README.md) | the program runs for longer than you watch it |
| Several machines, and one takes over for another | [`kvasir.cluster`](../../cluster/README.md) | one machine is too small, or may not fail |

Each step costs something: more to set up, and more that can go wrong. One program on one machine sends
[about 23 million messages per second](../../README.md#how-fast), which is enough for longer than most people expect.

## Which store?

| Your situation | Store |
| --- | --- |
| One program on one machine | `kvasir.persist.files`. The fastest one, and nothing to install |
| The same, and you want to look into the data | `kvasir.persist.sqlite` |
| You have a PostgreSQL that is backed up already | `kvasir.persist.postgres` |
| Several programs in a cluster | `kvasir.persist.postgres` with `Shared` |
| Tests | `kvasir.persist.Memory` |

The store is [one line in `main`](../../persist/README.md#choosing-a-store). There is no way yet to move data from one store to another, so think about it before you have data
that matters.

## Typical combinations

**A tool or a game.** `kvasir.actor`. If it should remember something, add `kvasir.persist` with files.

**A web service on one machine.** `kvasir.actor` behind Blood's `http`, as in the [recipe](recipes.md#answer-web-requests), and `kvasir.persist` with files or PostgreSQL.

**Two services with money between them.** `kvasir.persist` on both sides, `kvasir.remote` between them and `kvasir.delivery` on top.
[`examples/trade.blood`](../../examples/trade.blood) is that program.

**A service that must not stand still.** `kvasir.cluster` on three machines, with PostgreSQL. [`examples/market.blood`](../../examples/market.blood) is that program.

## When Kvasir is the wrong choice

- **You only want to compute something in parallel.** Blood's [`par_map`](https://github.com/anomalyco/blood/blob/v0.0.28/docs/guide/concurrency.md) is simpler.
- **You need one answer from three servers, and that is all.** `race` and `all` in Blood do that without actors.
- **The other side does not speak Kvasir.** Links only connect programs with Kvasir. Use HTTP for others.
- **Nothing may ever take the program down.** A trap [ends the whole process](running.md#when-it-crashes). You need a second one then, and that is a cluster.
