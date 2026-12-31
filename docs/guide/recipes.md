---
title: Recipes
description: Short answers to common tasks, each with code that runs.
section: Build
order: 12
---

Each recipe comes from a program in [`examples`](../../examples) that you can run, and that is tested.

## Get a result out of the system

You want to have something in your hands when everything has ended. The state of every actor comes by in the second function of `run_beside`. Put it into a `Mutex` that lies outside:

```rust
        // The state of the shop is the result of the day, so `finish` puts it where the caller sees it.
        { (move a: Actor, _x: kvasir.actor.Exit<Failure>) -> Result<(), Failure> => {
            if a is .Shop { earned, lost, .. } { day.with { mut d => d = Day { earned, lost } } }
            .Ok(())
        } },
```

Afterwards, `day.into_inner()` has it. The whole program is [`examples/shop.blood`](../../examples/shop.blood). If you only need one answer, [ask from outside](first-actor.md#starting-it).

## Do something regularly

Set a repeating timer when the actor starts. It has a number, and rings as `.Timer { key }`:

```rust
        .Started => {
            let _ = c.set_timer(IDLE, std.time.millis(s.patience))
            let _ = c.set_ticks(REPORT, std.time.millis(s.every))
        }
```

`set_ticks` comes again and again and does not drift. `set_timer` comes once, and setting it again replaces the old one. So a session that ends after a time of silence only needs to set
its timer with each message. From [`examples/session.blood`](../../examples/session.blood).

## Try again after a failure

Let the actor fail, and let it start again with a pause that grows. `Backoff` does the arithmetic:

```rust
fn decide(a: Actor, past: kvasir.actor.Past) -> kvasir.actor.Directive {
    match a {
        .Link { .. } => kvasir.actor.Backoff.new(std.time.millis(100), std.time.seconds(5), 5).next(past)
        .Hub { .. } => .Stop
    }
}
```

That is 0.1 seconds, then 0.2, 0.4, up to 5 seconds, and it gives up when five restarts in a row have not helped. The messages wait meanwhile. Do not write a loop with `sleep`: it would hold up a worker.
From [`examples/link.blood`](../../examples/link.blood), and explained under [supervision](../../actor/README.md#supervision).

## Ask several and take the best

Ask all of them at once, and keep the number of each question:

```rust
    for to in suppliers {
        match c.ask(to, std.time.millis(100), { move reply: kvasir.actor.Reply<Price> => SupplierMsg.PriceOf { item, reply: move reply } }) {
            .Ok(id) => s.open.push(id)
            .Err(_) => s.silent += 1
        }
    }
```

Each question has exactly one outcome, an answer or none, so you know when the last one is there. Whoever is slow or dead costs you the time limit and nothing more.
From [`examples/offers.blood`](../../examples/offers.blood).

## Do slow work

An actor that reads a large file or calls another service holds a worker while it does that. Give such work its own actors, and have **more workers than such actors**:

```text
workers = 4 for everything else + 1 for each actor that blocks
```

`workers` goes up to 254, and a worker that waits costs nothing but its memory. Kvasir's own [journal](../../persist/README.md#the-journal) works like this: one actor writes to the disk, and all others go on.

If a thread outside of the actors does the work, it reports with `sys.tell`. If it only has to wake somebody up, `c.bell(key)` makes a [bell](../../actor/README.md#timers) that rings like a timer.

If there is much to do, share it: with a [stream](../../stream/README.md#sharing-the-work) each piece goes to whoever is free. [`examples/words.blood`](../../examples/words.blood) has three
actors that count words.

## Answer web requests

Blood has a [web server](https://github.com/anomalyco/blood/tree/v0.0.28/pkg/http). Let it run beside the actors, and turn each request into a question.
[`examples_http/main.blood`](../../examples_http/main.blood) sells seats over HTTP:

```sh
$ blood run kvasir.examples.http.main
$ curl localhost:8080/seats -d '{"seats": 2}'
{"left":98}
```

```rust
/// Answers one request. Whatever changes something is a question to the actor.
fn respond(sys: kvasir.actor.System<Office, Msg, ()>, method: http.Method, path: str, body: str) -> http.Response {
    if path != "/seats" { return http.Response.status(404) }
    let office: kvasir.actor.Ref<Msg> = sys.root()
    let outcome = match method {
        .Get => sys.ask(office, std.time.seconds(1), { move reply: kvasir.actor.Reply<Msg> => Msg.Look(move reply) })
        .Post => {
            let .Ok(wish) = try std.json.decode<Wish>(body) else { return http.Response.status(400) }
            sys.ask(office, std.time.seconds(1), { move reply: kvasir.actor.Reply<Msg> => Msg.Buy { seats: wish.seats, reply: move reply } })
        }
        _ => { return http.Response.status(405) }
    }
    match move outcome {
        .Ok(.Left(left)) => http.Response.json(200, Left { left })
        .Ok(.SoldOut) => http.Response.status(409)
        // Too much to do, or the program is about to end.
        _ => http.Response.status(503)
    }
}
```

Note the last case. An actor that does not answer in time becomes a 503, and not a visitor who waits for ever.

`respond` knows nothing about the network, so [its test](../../examples_http/http_tests.blood) needs none. The rest of the program connects it with the server. The server answers one request after the other, and the
time in which the actor works on it counts. For long work, answer at once and let the visitor ask again later.

> [!NOTE]
> A program with `http` needs one more permission in its `workspace.blood`. [This one](../../workspace.blood) has it.

## End properly with Ctrl-C

When somebody presses Ctrl-C, or a service manager sends `SIGTERM`, the actors should finish what they are doing. Wait for the signal beside them, and cancel the work:

```rust
/// Everything there is, until Ctrl-C or `SIGTERM`.
fn work(signals: std.sys.SignalWatcher) needs { std.tasks.Tasks, std.sys.Net, std.sys.Poll, std.sys.Clock, std.sys.Signals, std.sys.Stdio } {
    scope {
        let office = fork { open_office(100, { sys => try { serve(sys)? } catch { e => std.sys.Stdio.eprintln("the server has failed: $e") } }) }
        while !office.is_finished() { if (try std.sys.Signals.wait(signals, .Some(200_000_000))) is .Ok(.Some(_)) { break } }
        // The server stops, and the actor finishes what it is doing.
        office.cancel()
    }
}
```

A cancelled system shuts down like one that you have told to: each actor finishes its message, and each state goes through `finish`. Open the signals [before anything else](../../examples_http/main.blood) in `main`, or a thread that
already exists ends the program at once.

A node of a cluster should [leave first](../../cluster/README.md#leaving), so that others take over without a pause.

## Limit how long everything may take

Put `with_timeout` around it. The system ends in an orderly way when the time is over, and what it has done so far is there:

```rust
    let _ = try { with_timeout(limit) {
        let _ = kvasir.actor.run_beside<u64, Msg, u64>(0u64, .{ workers: 2 },
```

From [`examples/beside.blood`](../../examples/beside.blood).

## Remember something

Do not write to a file by yourself. Store what has happened, and answer when it is safe:

```rust
        .Message(.PayIn { cents, reply }) => {
            p.saved.save(Event.PaidIn { cents })
            p.saved.when_saved(Answer { to: move reply, cents: p.saved.state().cents })
        }
```

At the next start, the events happen again and the actor is where it was. [`examples/piggy.blood`](../../examples/piggy.blood) is a small program that you can kill whenever you like, and
[the guide](../../persist/README.md) explains each line.

## Count each payment once

A question without an answer leaves you in doubt: was it done or not? If you ask again, it may happen twice. Two ways out:

- **Give it a number,** and let the receiver remember which ones it has seen. That is enough for a few things.
- **Use [`kvasir.delivery`](../../delivery/README.md).** It keeps each message until the receiver is finished with it, and recognises what comes twice. If both sides store, that holds through every crash.
