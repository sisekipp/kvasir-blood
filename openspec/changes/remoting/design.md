# Design

## Context

See `proposal.md` for the motivation. In one program, `tell` hands a message to a mailbox or returns it, a question has exactly one outcome, and whoever watches an actor hears of its end once. This change asks what of that can hold between two programs, and builds it.

Checked with a prototype against **Blood 0.0.26** on Linux x86-64: two programs with real actors over TCP, and a small session on the simulated network. The Blood documentation this relies on: [effects](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/effects.md), [concurrency](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/concurrency.md), [testing](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/testing.md), [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify), and the network and its simulation in [`std`](https://github.com/anomalyco/blood/tree/HEAD/std).

## The decisions that need a look

| | Recommended | Decision |
| --- | --- | --- |
| **What if the connection breaks?** | Nobody notices, as long as it is back in time. Unconfirmed messages are sent again, and none arrives twice | [2](#2-a-session-outlives-its-connections) |
| **When is the other program gone?** | After 30 seconds without a word, or at once if it says goodbye or was started again. Then it is final | [3](#3-a-verdict-is-final) |
| **Who can be reached?** | Only actors that are offered under a name | [4](#4-names-instead-of-addresses) |
| **How is a message written down?** | As JSON, as events are already. It takes a small part of the time | [5](#5-messages-are-written-as-json) |
| **How safe is it?** | Both sides prove that they know a key. Nothing is encrypted yet, so it is only for networks that you trust | [7](#7-a-key-and-no-encryption-yet) |

## Goals / Non-Goals

**Goals:**

- What holds in one program holds between two, or the application is told that it does not.
- A link is an actor like any other: supervised, restarted and tested without a network.
- Nobody who has no link pays anything.

**Non-Goals:**

- To hide that something is far away. The type says so, and the time limits are in plain sight.
- More than two programs in one agreement. That is the cluster.

## Decisions

### 1. The link is an actor, and a thread only moves bytes

```blood
let link = c.spawn(Actor.Link(kvasir.remote.Link.to("10.0.0.2:7700", key).offer("bank", bank)))
let bank: kvasir.remote.Far<BankMsg> = kvasir.remote.far(link, "bank")
let _ = bank.tell(c, BankMsg.PaidIn { cents: 25 })
let _ = bank.ask(c, std.time.seconds(5), BankMsg.HowMuch)
```

As with the journal, the application spawns the link and hands it its events. All decisions are made in this actor: numbers, repetitions, limits, verdicts. Next to the system runs one thread for all links, `kvasir.remote.serve`, which waits for the network, connects, and hands over what it has read. It knows nothing about messages.

- A link can be rehearsed. In a test, two links hand each other their bytes, and the test decides when and how many.
- A failing link is a case for supervision, with `Backoff` as always.
- The link writes to its connection itself, without waiting. Only what does not fit is left to the thread. This saves a change of threads for each batch.
- The thread hands over the next piece only after the link has dealt with the one before. So a slow link slows down the network, and not its own mailbox.

Writing together works as in the journal: as long as others arrive, the link waits for them, and then writes everything at once. In the prototype this put thousands of messages into one write under load, and a single one still went out at once.

*Different from Pekko:* there the network is a part of the actor system, and is switched on by its configuration. Here it is a package, and a program that does not use it cannot open a connection. The compiler holds it to that.

*Alternative: one thread for each link.* Simpler, but a hundred links would need a hundred threads.

### 2. A session outlives its connections

A connection is only a wire, and a new one can replace it. What counts is the **session** between two running programs:

- Each side numbers what it sends, and keeps it until the other one has confirmed it. A confirmation names the last number, so one is enough for many messages.
- After a new connection both say what they have, and the rest is sent again. What is there already is skipped.
- A message is confirmed when it lies in the mailbox of its receiver, or when it is on its way back. It does not mean that it was processed. Whoever needs that asks.

So a break of some seconds costs time, and nothing else.

*Different from Pekko:* [ordinary messages there arrive at most once and are not sent again](https://pekko.apache.org/docs/pekko/1.1/remoting-artery.html), so some can be missing after a break without a word. Only system messages, for example for watching, are confirmed and repeated. Here it is the same for all. The price is the memory for what is not confirmed, which is limited, and one small confirmation for each piece that arrives.

*Tried:* a small session on Blood's simulated network, with reads and writes that are cut, delays, resets and connections that time out. In 1,000 random courses all 200 numbers arrived once and in order. Without sending again, the first course already lost some. The prototype also showed a trap: a listener can hand out a connection that its other end has given up long ago. So the newest one counts, and an older one is closed.

### 3. A verdict is final

Nobody can tell a slow program from a dead one. So after some time somebody has to decide, and then both sides have to agree on the consequences:

- If nothing is said, each side sends a sign of life every second. After 5 seconds without a word, the link gives up the connection and makes a new one.
- After 30 seconds, or what the application chooses, the other program is **gone**. It is also gone if it says goodbye, or if somebody else answers under its address: each start of a program has a random number of its own.
- Then the session ends. Watchers are told, questions have no answer, and what was not confirmed comes back.
- If the program was only cut off and returns, it hears that its session is over, and ends it on its side as well. Both begin anew.

What comes back is marked: `NotSent` if it never went out, and `Unknown` if it did and was not confirmed. A payment that is `Unknown` must not simply be repeated, and the guide says so.

*Different from Pekko:* there a program that was regarded as gone is put into [quarantine, and only starting one of the two again](https://pekko.apache.org/docs/pekko/1.1/remoting-artery.html) helps. Here they may talk again, because the new session has nothing in common with the old one. Pekko also estimates from earlier signs of life when a silence is suspicious. A fixed time is easier to understand and to test. For the cluster, which has to decide faster, an estimate can follow.

### 4. Names instead of addresses

A `Ref` is a place in the memory of one program, and says nothing in another one. A link gets a list of names, and `Far<P>` is a link with a name.

- Only what is offered can be reached. A mistake in one program cannot send something to any actor of the other.
- A name still leads to the actor after its restart, and `offer` can give it to another one later.
- `P` is the type of the messages that this actor accepts. Nobody can check that both programs mean the same by a name, so what does not fit comes back as `NotUnderstood`.

Messages that come back go to the handler of the link, with the sender's `Id`. The application decides there what to do. Who wants to know about each single message asks.

*Alternative: the paths of Pekko*, which reach every actor of the other system. That is convenient, and was the reason for its [untrusted mode](https://pekko.apache.org/docs/pekko/1.1/remoting-artery.html).

### 5. Messages are written as JSON

With `std.Json`, which Blood derives, as for events. For a message with two numbers this takes 44 ns, and reading it 34 ns, against about 600 ns for the whole way. A format of our own could save a tenth. JSON can be read by a person, fields can be added, and the rules are the same as for stored events.

A type that contains a `Ref`, a `Reply` or something owned has no JSON, so the compiler refuses to send it.

The sender writes, and not the link. So with many senders the work is spread over all workers, and a message that is too large, 16 MiB, comes back at once.

*Alternative: `msgpack` or `cbor`.* Blood has both, but marks them as early, and neither can be derived for a type. A trait for an own format can follow without changing anything else.

### 6. Asking and watching use what is there

- **Asking:** the asker asks its link, and the link of the other side asks the actor there. Both are ordinary questions with ordinary time limits, so the promise "exactly one outcome" is the one that is already proved. The link only has to remember which number belongs to which `Reply`.
- **Watching:** the link of the other side watches the actor and sends its end as a numbered message, so it arrives once. If the other program is gone, the link tells all watchers itself.

### 7. A key, and no encryption yet

Both sides get the same key, from a file or a variable. When they connect, each sends random bytes, and the other one answers with an HMAC-SHA256 over both of them, the names and the roles. So the key never goes over the wire, and a recorded greeting is worth nothing. Before that, a stranger may send at most 256 bytes and has 5 seconds.

This keeps out programs that do not belong there, above all the test system that connects to the wrong place. **It does not protect against somebody who can read or change the traffic.** Blood's cryptography is unaudited, and this holds for HMAC as well. So the guide says: one machine, a private network, or a tunnel such as WireGuard. A link listens on the machine itself only, unless another address is given.

*Alternative: TLS with Blood's `tls` now.* It is unaudited too, and would promise more than it can keep. Because the thread only moves bytes, it can be put in between later.

### 8. Performance

Measured with the prototype: two programs with 2 workers each, on one machine with 4 cores, over TCP to the machine itself. It has frames, JSON and questions, but no confirmations yet.

| | |
| --- | --- |
| One way, 4 senders | 1.5 million messages per second, 1.9 million with 3 workers each |
| One way, 100 senders | 1.1 million |
| Questions, 1,000 at the same time | 350,000 per second |
| Questions, 100 at the same time | 200,000 per second |
| One question after the other | 0.10 ms for each with one worker, 0.14 ms with two. The way through TCP alone takes 0.03 ms |

| Target for the finished package, on the same machine | |
| --- | --- |
| One way, 4 senders | At least 1 million messages per second |
| Questions, 1,000 at the same time | At least 250,000 per second |
| One question after the other | At most 0.2 ms |
| An idle link | No measurable work, apart from one sign of life per second |
| Programs without a link | No difference |

### 9. Tests and Blood features

| Feature | Use |
| --- | --- |
| `verify`: `explore`, `liveness` | Two links and a network that loses connections, with a restart and a verdict. No message arrives twice, out of order or after a verdict, and each has an outcome |
| `breaks` | Planted mistakes: confirmed before it is delivered, a repetition that is not skipped, numbers that go on in a new session, an old connection that wins, a verdict that only one side knows |
| `conform` | The code of the link against the model |
| `kvasir.testkit` | Two systems with a question, a watch and a tell in every order, with a broken connection at any point |
| `std.sim`: simulated network, clock and random numbers | The thread and whole programs, with short reads and writes, delays, resets, and cuts between the two |
| `verify.property`, `--fuzz`, seed sweeps | Random courses compared with lists, and arbitrary bytes instead of a greeting or a frame |
| `checks/kill.py` | Real programs that are killed or stopped, and a proxy that cuts the connection |
| `std.sys.Net`, `std.sys.Poll` as services | The network can be replaced in a test, and the effect says who may use it |
| `linear` | A connection has to be closed. The compiler checks each way out |
| `std.Json`, `Protocol` | What can be sent, and to whom |
| `--tsan`, `--asan`, `--release` | The thread and the link on real threads |

Left out: `quic` and `grpc`, which are early or bring more than two programs of the same kind need. UDP, because order and repetition would have to be built for it.

### 10. What a restart means

- **A link that is started again** keeps its session if it keeps its state: `renewed()` gives up only the connection. With a new state it is a new program for the other side, and everything from before is over.
- **An offered actor that is started again** keeps its name and its mailbox, so nobody over there notices.
- **An actor that asks or watches** and is started again loses its questions and watches, as in one program.

## Risks / Trade-offs

- [An application repeats a payment that is `Unknown`] → The name says it, and the guide shows how to give each payment a number that the receiver remembers.
- [One link is one actor, and one core is its limit] → About a million messages per second. Two programs can have several links, each with an order of its own.
- [A large message holds up the small ones behind it] → One order means one queue. The guide recommends a second link for large things.
- [30 seconds are too long for some, and too short for others] → It is a setting. Shorter means more false verdicts, and after each one both sides have to begin anew.
- [Both programs are cut off and each regards the other as gone] → Both go on working. Whoever must not do that needs an agreement of more than two, which is the cluster.
- [No encryption] → Decision 7. It is said wherever a link is explained.

## Open Questions

None that hold up the start. The estimate for a faster verdict and a format of one's own wait for somebody who needs them.
