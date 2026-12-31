---
title: Your first actor
description: Build a box office that never sells a seat twice, line by line.
section: Start here
order: 3
---

We build a box office with a few seats. Whoever wants some asks, and gets either the seats or the news that there are not enough. The
whole program is [`examples/seats.blood`](../../examples/seats.blood):

```sh
$ blood run kvasir.examples.seats.main
2 sold, 3 left
4 are too many, 3 left
3 sold, 0 left
```

An actor is three things: what it **knows**, what it can be **told**, and what it **does** with that.

## What it knows

```rust
/// What the actor knows. Nobody else can see or change it.
struct Office { free: u64 }
```

This is an ordinary struct. What makes it safe is that only the actor ever has it in its hands.

## What it can be told

```rust
/// What it can be told, and what it answers.
enum Msg {
    Buy { seats: u64, reply: kvasir.actor.Reply<Msg> },
    Bought { left: u64 },
    SoldOut { left: u64 },
}
impl kvasir.actor.Protocol<Msg> for Msg { fn wrap(move m: Self) -> Msg { move m } }
```

`Buy` is a question. Whoever sends it puts a `Reply` into it, which is the right to answer, like an envelope with an address on it. The
other two variants are the answers.

The last line says that `Msg` is the type for messages in this program. It looks superfluous here. With [several actors](several-actors.md)
each kind has messages of its own, and then this is where they come together.

## What it does

```rust
/// What it does with one message. The next one waits until this has returned.
fn handle(mut o: Office, move e: kvasir.actor.Event<Msg, ()>, c: kvasir.actor.Context<Office, Msg, ()>) -> kvasir.actor.Next {
    if move e is .Message(.Buy { seats, reply }) {
        if seats <= o.free {
            o.free -= seats
            let _ = c.answer(move reply, Msg.Bought { left: o.free })
        } else {
            let _ = c.answer(move reply, Msg.SoldOut { left: o.free })
        }
    }
    .Continue
}
```

This function is the **handler**. Kvasir calls it for everything that happens to the actor, and never twice at the same time. So between
`seats <= o.free` and `o.free -= seats`, nobody can come in between. That is the whole trick.

- `mut o` is the state. What you change in it is there the next time.
- `move e` is what has happened. Most of the time it is a `.Message`. There are [others](../../actor/README.md#life-cycle), for example when the actor
  starts or when a child of it has ended.
- `c` is what the actor can do: answer, send, start other actors, set a timer.
- `.Continue` means "I wait for the next message", and `.Stop` ends the actor.

> [!TIP]
> New to Blood? `mut` means that a function may change something, and `move` that it gets it for good. You write both where you call it as well,
> so you see at once what happens to your value. `let _ =` says that you do not need a result. More is in Blood's
> [guide to the language](https://github.com/anomalyco/blood/blob/v0.0.28/docs/guide/language.md).

## Starting it

```rust
/// Opens the office and buys, one wish after the other. Answers with a line for each.
fn sell(free: u64, wishes: Vec<u64>) -> Vec<str> needs { std.tasks.Tasks, std.sys.Clock } {
    let lines: std.sync.Mutex<Vec<str>> = std.sync.Mutex.new([])
    let _ = kvasir.actor.run_beside<Office, Msg, ()>(Office { free }, .{ workers: 2 },
        { (mut o: Office, move e: kvasir.actor.Event<Msg, ()>, c: kvasir.actor.Context<Office, Msg, ()>) -> Result<kvasir.actor.Next, ()> => .Ok(handle(mut o, move e, c)) },
        { (move _o: Office, _why: kvasir.actor.Exit<()>) -> Result<(), ()> => .Ok(()) },
        { move _m: Msg => () },
        { sys: kvasir.actor.System<Office, Msg, ()> =>
            let office: kvasir.actor.Ref<Msg> = sys.root()
            for seats in wishes {
                let line = match move sys.ask(office, std.time.seconds(1), { move reply: kvasir.actor.Reply<Msg> => Msg.Buy { seats, reply: move reply } }) {
                    .Ok(.Bought { left }) => "$seats sold, $left left"
                    .Ok(.SoldOut { left }) => "$seats are too many, $left left"
                    _ => "no answer"
                }
                lines.with { mut l => l.push(line.clone()) }
            }
            sys.shutdown()
        })
    lines.into_inner()
}
```

`run_beside` starts the actor and gets five things: its first state, some settings, and then what is to be done

1. with each event. That is our handler,
2. with the state when the actor has ended,
3. with messages that nobody reads any more, because the actor has ended before,
4. in the meantime, in this thread.

The fourth one is our customer. `sys.root()` is the address of the first actor, and `sys.ask` sends it a question and waits for the answer, here for
at most a second. **There is always an outcome:** the answer, or that there was none.

`sys.shutdown()` ends everything. `run_beside` only returns when every actor has ended, so nothing goes on behind your back.

## The main function

```rust
pub fn main() -> u8 needs { std.sys.Stdio, std.sys.Clock } {
    let lines = provide { std.tasks.PoolTasks } { sell(5, [2, 4, 3]) }
    for l in lines { std.sys.Stdio.eprintln(l) }
    0
}
```

`needs` says what a function uses from outside: here the terminal and the clock. `provide` puts something in its place. `PoolTasks` are real
threads. A test provides [pretended ones](testing-actors.md#the-whole-program) and pretended time, and nothing else changes.

## Try it

- Let ten customers buy at the same time. Is a seat ever sold twice?
- Add a message `Return { seats: u64 }` that gives seats back. It needs no answer, so `sys.tell` is enough. It sends something and does not wait.
- Let the handler return `.Stop` when the last seat is sold. What does the next customer get?

One actor is nice. It gets interesting with [several](several-actors.md).
