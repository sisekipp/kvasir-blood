---
title: When something does not work
description: Messages of the compiler and mistakes at run time, what they mean, and what to do.
section: Run and look up
order: 21
---

Blood's compiler refuses a lot, and usually says what to do. These are the messages that you meet most often with Kvasir.

## The compiler refuses it

| It says | It means | Do this |
| --- | --- | --- |
| `no impl of kvasir.actor.Protocol for …` | This type is not known as a message | `impl kvasir.actor.Protocol<Msg> for …`, [once for each kind](several-actors.md#messages-for-each-kind) |
| `type variable ?0 is still open here` at `c.spawn` | It does not know which messages the new actor takes | Write the type of the result: `Result<kvasir.actor.Ref<CartMsg>, kvasir.actor.SpawnRefused<Actor>>` |
| `this call needs std.sys.Clock` | Questions and timers need the time | Add `needs { std.sys.Clock }` to your function, and to those that call it |
| `this call needs std.tasks.Tasks` | Nobody has said where threads come from | `provide { std.tasks.PoolTasks }` in `main` |
| `package does not declare capability .Scheduler` | Your package may not have threads | Add it to `caps` in `package.blood` |
| `cannot move out of read parameter e` | You only have it on loan | Write `move e` where the parameter is declared, and at each call |
| `linear_not_consumed` | You have something that must not be forgotten, such as a connection or a message that came back | Close it, or pass it on |
| `expected u64, found str` at `tell` | This actor does not take such a message | Look at the type of the address |
| `this value is always below 1` | Zero workers or places | [Limits](../../actor/README.md#limits) |
| `no Json impl` for a `Ref` or a `Reply` | You want to send it to another program | Send a name instead. An address only means something in its own program |
| `cannot be captured by a par_map / parallel task closure` | A service that handlers use must be fit for several threads | Declare it as a [`shareable service`](https://github.com/anomalyco/blood/blob/v0.0.28/docs/guide/concurrency.md) |
| `external dependency … needs blood pkg lock` | You have added a package | `blood pkg lock` |
| `needs std.sys.Clock (.Clock), which its external package was not granted` | The line of a Kvasir package allows too little | `caps: [.Clock, .Scheduler]` in that line. Each guide says it under [Add it](../../actor/README.md#add-it) |

## It stands still

**Nothing happens at all.** All workers are probably busy waiting. [`kvasir.insight`](../../insight/README.md) names the actors that they are stuck in. Look for `sleep`, `sys.ask` or a slow call in a handler. [Do slow work](recipes.md#do-slow-work) says where that belongs.

**The program does not end.** `run` returns when the first actor has ended. Somebody has to return `.Stop` there or call `shutdown`. After that, it waits for handlers that are still working.

**One actor does nothing.** It may have returned `.Await` without an open question or a timer. Then [nothing wakes it up](../../actor/README.md#waiting-for-an-answer).

**A consumer of a stream gets nothing.** Is `flow(c)` called at the end of *every* event, also of `.Started`? Are `.WatchedEnded` and `.ChildEnded` passed on with [`gone`](../../stream/README.md#how-it-ends)?

**A persistent actor does not take messages.** It is still reading its past, or its journal is missing. Return what [`flow`](../../persist/README.md#the-handler) returns, and look for `NoJournal` and `NoAnswer`.

**A cluster does not begin.** It is founded only when *all* founders are there. The [news](../../cluster/README.md#news) `WaitsFor` says who is missing, and `Differs` who has other settings.

**A test never ends.** If it calls `dbg`, remove that. It moves the test to real threads, where [pretended ones do not work](../../actor/README.md#the-whole-program).

## Messages are missing

1. Look at what `tell` answers. `.Full` and `.Stopped` give the message back, and `let _ =` throws it away.
2. Look at `discard`. What was accepted and not read ends there when an actor ends.
3. If the actor has failed, the message that it was working on is gone, also after a restart.
4. Between two programs, look at [what comes back](../../remote/README.md#what-comes-back).

If none may be missing, [`tell` is the wrong tool](designing-actors.md#tell-or-ask).

## The program ends with 101

That is a trap, and Blood prints which one before it ends. The usual ones:

- `bounds_check`: `v[i]` with an `i` that does not exist. Check it first.
- `integer_overflow`: very often `a - b` with a `b` that is larger, for numbers without a sign.
- `requires_violation`: a function got something that it does not accept.

## The store does not open

| | |
| --- | --- |
| `Locked` | Another program uses it, perhaps the last one, which has not quite ended |
| `Damaged` | Bytes have changed. Get your backup |
| `Foreign` | This is something else, or it comes from a later version |
| `Unreadable` | Your types have changed and [do not fit any more](../../persist/README.md#changing-your-types) |

All of them are in the [table of failures](../../persist/README.md#failures).

## Every order says it has proved nothing

The scene is too large, or something in it grows for ever. [Keep scenes small](testing-actors.md#keep-scenes-small).

## Still stuck?

Make it as small as you can, ideally a test with a `Rehearsal`, and open an [issue](https://github.com/sisekipp/kvasir-blood/issues) with it, with the versions of Blood and Kvasir and with what you expected.
