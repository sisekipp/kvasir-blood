# kvasir.remote

Actors in different programs, also on different machines. This is the guide. The
[design](../openspec/changes/archive/2026-12-30-remoting/design.md) explains why it is built this way. You should know [actors](../actor/README.md)
first.

[What holds](#what-holds) · [Add it](#add-it) · [Messages](#messages) · [Opening a link](#opening-a-link) · [Telling and asking](#telling-and-asking) ·
[What comes back](#what-comes-back) · [Watching](#watching) · [When is the other one gone?](#when-is-the-other-one-gone) · [Failures](#failures) ·
[Which networks are safe enough](#which-networks-are-safe-enough) · [How fast](#how-fast) · [Settings](#settings) · [Testing](#testing) · [Limits](#limits)

A link connects two programs. Each one offers some of its actors under a name, and the other one can tell, ask and watch them.

- **A short break costs time, and nothing else.** The link connects again and goes on where it was. Every message arrives once
  and in order.
- **A message is never lost in silence.** If it cannot be delivered it comes back, with the reason. If nobody can know, it says
  that as well.
- **Questions and watches end, whatever happens over there.** The outcome comes exactly once.
- **Signs of life never wait behind work.** Control, messages and large messages have connections of their own.
- **More cores give more messages.** Two lanes carry 1.6 million messages per second between two programs on one machine, and four
  carry 2.2 million.
- **You see that something is far away.** `Far` is another type than `Ref`.

## What holds

| | In one program | Between two |
| --- | --- | --- |
| Order of messages to one actor | Yes | Yes, as long as the programs regard each other as alive |
| A message arrives twice | Never | Never |
| Mailbox full | `tell` returns the message | `tell` returns it if too much waits here, and later it comes back if the mailbox over there is full |
| A question has exactly one outcome | Yes | Yes |
| Confirmed means | It lies in the mailbox | It lies in the mailbox over there. If that program crashes, its mailboxes are gone |

## Add it

```rust
Package {
    name: "my.app"
    deps: [
        Dep { name: "kvasir.actor", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "actor" }, caps: [.Clock, .Scheduler] },
        Dep { name: "kvasir.remote", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.4.0", path: "remote" }, caps: [.Clock, .Net, .Random, .Scheduler] },
        Dep { name: "proto", source: .Blood },
    ]
    caps: [.Scheduler, .Clock, .Net, .Random, .Stdio]
}
```

A program that does not use this package does not get the network, and the compiler checks that.

This guide builds a bank and a shop that pays into it. [`examples/town.blood`](../examples/town.blood) has both. Start them in two
terminals, in any order:

```sh
blood run kvasir.examples.town.main -- bank
blood run kvasir.examples.town.main -- shop
```

## Messages

What goes from one program to another is described in a `.proto` file, here in [`examples/town.proto`](../examples/town.proto):

```proto
syntax = "proto3";
package kvasir.examples.town;

// What a shop can say to the bank.
message Deal {
  oneof what {
    Payment paid_in = 1;
    Empty how_much = 2;
  }
}
message Payment {
  // Each payment has a number of its own, so that the bank recognises one that comes twice.
  uint64 number = 1;
  uint64 cents = 2;
}
message Empty {}

// What the bank answers.
message Sum {
  uint64 cents = 1;
}
```

`kvasir.remote.gen` makes the types from it, with Blood's `proto.gen`. A `oneof` becomes an enum:

```sh
blood run kvasir.remote.gen.main -- examples/town.proto > examples/town_proto.blood
```

Then say that these types can go over the wire:

```rust
/// Two lines for each type that goes over the wire.
impl kvasir.remote.Wire for Deal {
    fn write(p: Self, mut out: std.bytes.Bytes) { out.push_bytes(p.encode().view_of()) }
    fn read(b: [u8]) -> Option<Self> { (try Deal.decode(b, proto.Options.standard())).ok() }
}
```

**Two versions can talk to each other**, because every field has a number. A field that the other side does not know is left out,
and a missing one is zero. A new variant of a `oneof` arrives as `.None`, so decide what an old program does then.
[A test](../examples/town_tests.blood) compares the file with its first version and says what would break.

For a quick start, `kvasir.remote.write_json` and `read_json` do the same for any type with `std.Json`, without a `.proto` file.
That is slower, and larger, and it cannot change as easily.

The address of a local actor, a `Reply` or a connection has no `Wire`, so the compiler refuses to send it.

The actors of the application still have one type for everything they get. Links need one variant in it, and each offered kind of
actor another one:

```rust
/// Everything that arrives at an actor of these programs.
enum Msg {
    /// What links say, for all of them.
    Link(kvasir.remote.Word<Msg>),
    /// For the bank, from another program.
    Bank(kvasir.remote.Mail<Deal, Sum>),
    /// What a link has to tell.
    News(kvasir.remote.Notice),
}
```

`Carries` says which one is for links, and how a message for a name is read:

```rust
impl kvasir.remote.Carries for Msg {
    fn carry(move w: kvasir.remote.Word<Self>) -> Self { .Link(move w) }
    fn open(move m: Self) -> Option<kvasir.remote.Word<Self>> { match move m { .Link(w) => .Some(move w), _ => .None } }
    /// Which name takes which messages.
    fn read(name: str, body: [u8], reply: Option<kvasir.actor.Reply<kvasir.remote.Raw>>) -> Option<Self> {
        if name != "bank" { return .None }
        let m: Option<kvasir.remote.Mail<Deal, Sum>> = kvasir.remote.mail(body, reply)
        match move m { .Some(x) => .Some(.Bank(move x)), .None => .None }
    }
}
```

`Mail` is the message, and the right to answer if somebody asks.

## Opening a link

One side calls and the other one waits. It does not matter which:

```rust
/// Opens the link to the other program.
fn meet(c: kvasir.actor.Context<Actor, Msg, Wrong>, way: Way, calls: bool, offers: Vec<kvasir.remote.Offer<Msg>>) -> Option<kvasir.remote.Peer<Msg>> {
    let boss: kvasir.actor.Ref<Msg> = c.self_ref()
    let (me, peer) = if calls { ("shop", "bank") } else { ("bank", "shop") }
    // A real program reads the key from a file or a variable.
    let setup = kvasir.remote.Setup { me, peer, key: kvasir.remote.Key.new("only for this example") }
    match way {
        .Net { at } => if calls { kvasir.remote.call(c, setup, at, offers, { move l: kvasir.remote.Link<Msg> => Actor.Link { link: move l, boss } }).ok() }
            else { kvasir.remote.wait(c, setup, at, offers, { move l: kvasir.remote.Link<Msg> => Actor.Link { link: move l, boss } }).ok() }
        .Hub { hub } => kvasir.remote.plug(c, setup, hub, calls, offers, { move l: kvasir.remote.Link<Msg> => Actor.Link { link: move l, boss } }).ok()
    }
}
```

A link consists of several actors: one for control, one for each lane and one for large messages. They are children of the actor
that opens the link, so it decides what follows if one of them fails. You give each a state, and hand over its events:

```rust
/// The link and its lanes. Everything they have to tell goes to the first actor.
fn link_step(mut l: kvasir.remote.Link<Msg>, boss: kvasir.actor.Ref<Msg>, move e: kvasir.actor.Event<Msg, Wrong>, c: kvasir.actor.Context<Actor, Msg, Wrong>) -> Result<kvasir.actor.Next, Wrong> needs { kvasir.remote.Cable, std.sys.Clock } {
    let next = l.handle(move e, c)
    while l.next() is .Some(news) { let _ = c.tell(boss, Msg.News(news)) }
    match next { .Ok(n) => .Ok(n), .Err(t) => .Err(.Link(t)) }
}
```

One thread waits for the network, for all links of the program. It belongs into the last closure of `run_supervised`:

```rust
        // The one thread that waits for the network, for all links.
        { sys: kvasir.actor.System<Actor, Msg, Wrong> => let _ = try kvasir.remote.serve(sys) }).exit
```

`main` provides the network, around everything:

```rust
    let end = provide { std.tasks.PoolTasks, kvasir.remote.Switch, kvasir.remote.Sockets } { play(move first) }
```

Several links can wait at the same address, because everybody who connects says first where they want to go.

**The other program can have a name.** `kvasir.remote.call_at` takes an `Address`, and `Address.parse("bank.example:7700")` makes one. The
name is looked up again for each new connection, so the program behind it can move. If there are several addresses, they are tried one after
the other. Nobody waits for a slow name server, except the end of the program: it can take the 5 to 10 seconds that your system allows it.

## Telling and asking

`peer.far("bank")` is the address of an actor over there. It can be copied and sent to others in the same program. `tell`
and `ask` do what they do for a `Ref`. The bank answers with `Answer.give`:

```rust
fn bank_step(mut b: Bank, m: kvasir.remote.Mail<Deal, Sum>, c: kvasir.actor.Context<Actor, Msg, Wrong>) {
    match m.msg.what {
        // The shop sends a payment again if it cannot know whether it has arrived.
        .Some(.PaidIn(p)) => if !b.seen.contains(p.number) { b.seen.push(p.number); b.cents += p.cents }
        .Some(.HowMuch(_)) => if m.reply is .Some(r) { let _ = r.give(c, Sum { cents: b.cents }) }
        // A newer shop can say things that this bank does not know yet.
        .None => {}
    }
}
```

The answer to a question comes as `.Answered`, and `Word.answer` reads it. If it is `.Unanswered`, nobody knows whether the
question has arrived.

A name leads to the same actor after its restart. `peer.offer` offers one more later, or another one under the same name.

**Large messages** have a way of their own, `peer.far_large("bank")`, so that they do not hold up others. There is no order
between the two ways, so choose one for each actor.

## What comes back

`Link.next` has the news of a link. A message that did not reach its receiver is one of them:

| | What has happened |
| --- | --- |
| `Full` | The mailbox of the receiver was full |
| `Stopped` | The receiver has ended |
| `NoSuchName` | Nobody is offered under this name |
| `NotUnderstood` | The receiver could not read it |
| `NotSent` | The other program was gone before this went out |
| `Moved` | Only in a [cluster](../cluster/README.md): nobody had the receiver for too long, so nobody has processed it |
| `Unknown` | It went out, and then the other program was gone. **Perhaps it has arrived, and perhaps not** |

> [!CAUTION]
> Whoever simply repeats an `Unknown` payment may pay twice. Give each message a number that the receiver remembers. Then it can be
> repeated as often as you like. [`kvasir.delivery`](../delivery/README.md) does all of that.

So the shop sends everything again, and the bank looks at the number:

```rust
        // A payment has come back. Whatever the reason is, it is sent again, because the bank would
        // recognise it.
        .Message(.News(.Back(b))) => {
            let d: Option<Deal> = b.read()
            if d is .Some(x) { s.unpaid.push(x) }
            let _ = c.set_timer(AGAIN, std.time.millis(100))
        }
```

If you have to know whether something was done, and not only that it lies in a mailbox, ask instead of telling.

## Watching

`far.watch(c)` asks to be told when this actor ends, like `watch` in one program. The outcome is an `.Answered`, and `Word.ended`
reads it: `Actor`, `Program` if the whole program is regarded as gone, or `NoSuchName`. A restart is not an end.

## When is the other one gone?

Nobody can tell a slow program from a dead one, so at some point somebody has to decide. A program is gone

- when nothing was heard of it for 30 seconds,
- when it has said goodbye, with `peer.close(c)`,
- or when it was started again. That is noticed as soon as it connects.

This is final for everything from before: watchers are told, and what was not confirmed comes back. If the program was only cut off,
it hears of the verdict when it is back, and both begin anew. No message from before turns up after that. `Link.next` tells you
with `Parted` and `Met`.

A shorter time finds a failure earlier, and is wrong more often.

Both programs can regard each other as gone and go on working. If that must not happen, two programs are not enough. With three,
a [cluster](../cluster/README.md) can decide who goes on.

## Failures

```rust
/// A link that fails begins again with its session, and nothing is lost.
fn decide(a: Actor, past: kvasir.actor.Past) -> kvasir.actor.Directive { if a is .Link { .. } && past.failures < 5 { .Restart { after: std.time.seconds(1) } } else { .Stop } }
fn renew(move a: Actor) -> Actor { match move a { .Link { link, boss } => .Link { link: link.renewed(), boss }, other => move other } }
```

`renewed` keeps the session, so nobody over there notices that a link has failed, and no message is lost. If you open a new
link instead, this is a new program for the other side.

If the address is taken, the link fails with `CannotListen`. Trying again later can help.

## Which networks are safe enough

**Everything behind the greeting is encrypted**, and you need not switch anything on. Nobody on the way can read a message or change
one without being noticed. Each connection has keys of its own, so somebody who records the traffic and learns your key later can
still not read it. This is [X25519](https://www.rfc-editor.org/rfc/rfc7748) and
[ChaCha20-Poly1305](https://www.rfc-editor.org/rfc/rfc8439), as in TLS 1.3. The
[design](../openspec/changes/archive/2027-01-01-safe-links-and-names/design.md) has the details.

There are no certificates. Both sides prove that they know the same key, without sending it, and whoever knows it belongs there.
Somebody who has not proved it can send 256 bytes, has 5 seconds, and never reaches an actor.

- **Take a long random key**, for example from `openssl rand -hex 32`, and read it from a file or a variable. Somebody who
  listens can try out a short one.
- **Still to be seen** are the names of the two programs, how much they send, and when.
- **Kvasir 0.3 and before does not encrypt.** With such a program a link goes on without encryption, so that you can replace one after
  the other. Nobody without the key can bring two newer programs to do that.

> [!WARNING]
> Blood calls its own cryptography [unaudited](https://github.com/anomalyco/blood/blob/v0.0.28/pkg/README.md). So do not lead a link
> straight through the internet. Use a private network, or a tunnel such as [WireGuard](https://www.wireguard.com).

## How fast

Two programs with two workers each, on one machine with 4 virtual Xeon cores at 2.1 GHz, over TCP:

| | One lane | Two | Four |
| --- | --- | --- | --- |
| One way, million messages per second | 1.25 | 1.62 | 2.20 |
| 1,000 questions at the same time, million per second | 0.38 | 0.51 | 0.50 |

One question after the other takes 0.1 ms. While the other lane carries 400 MB of large messages, it is 0.14 ms, and the slowest took 7 ms.
A link without work uses no measurable time. [`remote_bench`](../remote_bench/main.blood) is the program.

## Settings

`Setup` has them. Both sides need the same key and the same number of lanes.

| | | Unless you say otherwise |
| --- | --- | --- |
| `lanes` | Connections that share the messages. A name always takes the same one | 2 |
| `patience` | The other program is gone after so long without a word | 30 s |
| `silence` | The connection is made again after so long without a word | 5 s |
| `pulse` | How often a sign of life is sent | 1 s |
| `room` | How much may wait in each lane | 8 MiB |
| `longest`, `largest` | The longest message for `far` and for `far_large` | 256 KiB, 16 MiB |

## Testing

In a [rehearsal](../actor/README.md#testing), an actor called `Hub` takes the place of the network. Both programs then
live in one test, with `kvasir.remote.plug` instead of `call` and `wait`. `cut`, `down` and `up` break the connections whenever you want,
and the time is yours as well. [`examples/town_tests.blood`](../examples/town_tests.blood) breaks them at random moments, sometimes
for so long that both sides give up, and in the end the shop has paid everything exactly once.

This also works in every order, with [`kvasir.testkit`](../actor/README.md#every-order). Links set timers again and again, so say with
`time_passes` until when the time goes on.

## Limits

- Messages to two different actors have no order between them, as in one program.
- One actor that gets everything has one lane, however many there are.
- Between more than two programs, each pair needs a link of its own. A [cluster](../cluster/README.md) opens and closes them for you.
- A link that is stopped directly, without `peer.close`, tells nobody here who watches over it. Close it.
- What lies in a mailbox does not survive the end of its program. For messages that have to, there is [reliable delivery](../delivery/README.md).
