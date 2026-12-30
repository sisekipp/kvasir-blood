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
| **How is the traffic divided?** | One connection for control, two lanes for messages and one for large things, as Pekko does. No actor does everything | [1](#1-a-node-has-a-control-connection-and-lanes) |
| **How is a message written down?** | As Protobuf. Half the size of JSON, and written four times as fast | [5](#5-messages-are-written-as-protobuf) |
| **Why not gRPC between the nodes?** | It costs about seven times as much for each message, and does not give what a session needs. It is right for talking to other systems | [6](#6-tcp-and-frames-of-our-own-and-not-grpc) |
| **How safe is it?** | Both sides prove that they know a key. Nothing is encrypted yet, so it is only for networks that you trust | [8](#8-a-key-and-no-encryption-yet) |

## Goals / Non-Goals

**Goals:**

- What holds in one program holds between two, or the application is told that it does not.
- A link is supervised, restarted and tested without a network, like everything else.
- More cores give more messages.
- Nobody who has no link pays anything.

**Non-Goals:**

- To hide that something is far away. The type says so, and the time limits are in plain sight.
- More than two programs in one agreement. That is the cluster.

## Decisions

### 1. A node has a control connection and lanes

The first draft had one connection and one actor for each other program. That is simple and has two flaws. This actor is the limit for everything, however many cores there are. And signs of life wait behind messages: a large one, or many small ones, can make a healthy program look dead.

Pekko has solved this for a long time. In its [source](https://github.com/apache/pekko/blob/main/remote/src/main/scala/org/apache/pekko/remote/artery/Association.scala), each other system has separate queues for control, ordinary and large messages, and the ordinary ones can be divided into lanes. With TCP, [each of these streams has a connection of its own](https://github.com/apache/pekko/blob/main/remote/src/main/scala/org/apache/pekko/remote/artery/tcp/ArteryTcpTransport.scala). We take over this division:

| Part | Its own connection carries | Actor |
| --- | --- | --- |
| **Control** | The greeting, signs of life, the verdict, watches | `Link`, the parent of the others |
| **Lanes**, two unless chosen otherwise | Messages, questions and answers. The name of the receiver decides on the lane | One each |
| **Large** | All messages of actors that are offered for large ones. The other lanes refuse more than 256 KiB | One, started when it is needed |

```blood
let link = c.spawn(Actor.Link(kvasir.remote.Link.to("10.0.0.2:7700", key).offer("bank", bank)))
let bank: kvasir.remote.Far<BankMsg> = kvasir.remote.far(link, "bank")
let _ = bank.tell(c, BankMsg.PaidIn { cents: 25 })
let _ = bank.ask(c, std.time.seconds(5), BankMsg.HowMuch)
```

- A sender writes its message down itself, and hands it to the lane directly. The control actor never sees it.
- What goes to one receiver goes through one lane, so it stays in order. If size alone decided, a small message could overtake a large one to the same actor. So an actor is offered for large messages as a whole, as in Pekko, and then all of its messages take that way.
- As long as others arrive, a lane waits for them, and then writes everything at once. In the prototype this put thousands of messages into one write under load, and a single one still went out at once.

**Why still actors?** A lane needs a queue, somebody who works through it alone, a limit, a restart and a way to be tested. That is an actor, and Pekko builds the same out of a queue and a stream. What was wrong was that there was only one.

| Prototype, 4 cores for both programs together | One lane | Two | Four |
| --- | --- | --- | --- |
| One way, million messages per second | 1.6 to 1.9 | 2.3 to 2.6 | 2.4 to 3.2 |
| 1,000 questions at the same time, million per second | 0.42 | 0.74 | 0.83 |

Next to the system runs one thread for all links, `kvasir.remote.serve`, which waits for the network, connects, and hands over what it has read. It knows nothing about messages. It hands over the next piece only after a lane has dealt with the one before, so a slow lane slows down the network, and not its own mailbox. The lanes in the prototype had a thread each. If one for all turns out to be the limit, there can be several.

*Different from Pekko:* there the network is a part of the actor system, and is switched on by its configuration. Here it is a package, and a program that does not use it cannot open a connection. The compiler holds it to that.

### 2. A session outlives its connections

A connection is only a wire, and a new one can replace it. What counts is the **session** between two running programs. The control connection begins and ends it, and each lane belongs to it:

- Each side numbers what it sends in a lane, and keeps it until the other one has confirmed it. A confirmation names the last number, so one is enough for many messages.
- After a new connection both say what they have, and the rest is sent again. What is there already is skipped.
- A message is confirmed when it lies in the mailbox of its receiver, or when it is on its way back. It does not mean that it was processed. Whoever needs that asks.

So a break of some seconds costs time, and nothing else.

*Different from Pekko:* [ordinary messages there arrive at most once and are not sent again](https://pekko.apache.org/docs/pekko/1.1/remoting-artery.html), so some can be missing after a break without a word. Only system messages, for example for watching, are confirmed and repeated. Here it is the same for all. The price is the memory for what is not confirmed, which is limited, and one small confirmation for each piece that arrives.

*Tried:* a small session with one lane on Blood's simulated network, with reads and writes that are cut, delays, resets and connections that time out. In 1,000 random courses all 200 numbers arrived once and in order. Without sending again, the first course already lost some. The prototype also showed a trap: a listener can hand out a connection that its other end has given up long ago. So the newest one counts, and an older one is closed.

### 3. A verdict is final

Nobody can tell a slow program from a dead one. So after some time somebody has to decide, and then both sides have to agree on the consequences:

- If nothing is said, each side sends a sign of life every second. After 5 seconds without a word, the link gives up the connection and makes a new one.
- After 30 seconds, or what the application chooses, the other program is **gone**. It is also gone if it says goodbye, or if somebody else answers under its address: each start of a program has a random number of its own.
- Then the session ends, in all lanes at once. Watchers are told, questions have no answer, and what was not confirmed comes back.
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

### 5. Messages are written as Protobuf

The first draft had JSON, because events are stored that way, and because it is hardly noticeable for a message with two numbers. For larger ones it is. Median of three runs with Blood's `proto` and `std.Json`:

| | Size | Write | Read |
| --- | --- | --- | --- |
| Two numbers, JSON | 28 bytes | 38 ns | 32 ns |
| Two numbers, Protobuf | 6 bytes | 15 ns | 32 ns |
| Order with ten lines, JSON | 632 bytes | 670 ns | 480 ns |
| Order with ten lines, Protobuf | 301 bytes | 160 ns | 420 ns |
| The same with 1,000 bytes of data, JSON | 4,197 bytes | 8,000 ns | 5,500 ns |
| The same with 1,000 bytes of data, Protobuf | 1,304 bytes | 220 ns | 600 ns |

- **The messages of an actor are described in a `.proto` file.** Blood's [`proto.gen`](https://github.com/anomalyco/blood/blob/v0.0.26/pkg/README.md) makes types from it. A `oneof` becomes an ordinary `enum`, so an actor can match it like any other message. The generator puts it into a struct that also keeps unknown fields, and `Wire` takes it out again.
- **Two versions can talk to each other**, because fields have numbers. `proto.gen` can also compare a file with the one before, and say what would break. The example has a test for that.
- **Other formats stay possible.** A message only has to say how it is written and read, with the trait `Wire`. An implementation with `std.Json` comes with it, for a quick start without a `.proto` file.
- A type that contains a `Ref`, a `Reply` or something owned has no `Wire`, so the compiler refuses to send it.

What the links say to each other, such as the greeting, is Protobuf as well. Only the head of each message is not: length, kind, number and receiver, a few bytes in fixed places. A name is sent once and then replaced by a number.

Stored events stay JSON. They are read by people, and a store must not change its format without need.

*Pekko* does it in the same way: [Protobuf for its own messages](https://pekko.apache.org/docs/pekko/1.1/serialization.html), a head of its own, and a choice for the application. For that it recommends Jackson, as JSON or CBOR, and Protobuf for more control over how messages change.

*Alternatives:* `msgpack` and `cbor` are marked as early in Blood, and have no generator. `arrow` is for tables.

### 6. TCP and frames of our own, and not gRPC

gRPC is Protobuf over HTTP/2. Measured with Blood's `grpc` between two threads, without any actor:

| | gRPC | Prototype with actors, one lane |
| --- | --- | --- |
| One stream of small messages | 4,100 ns for each | 530 to 620 ns for each |
| One question after the other | 0.05 ms | 0.10 to 0.14 ms |

A single call is faster there, because no actor has to be woken. Under load it is the other way round, because each message is framed and sent on its own. More important is what is missing: gRPC does not know whether a message has arrived when a stream breaks. So numbers, confirmations, sessions and verdicts would have to be built on top of it all the same.

It is the right choice for **other systems**, in other languages or of other teams. Pekko draws the same line: remoting between the nodes, and [Pekko gRPC](https://pekko.apache.org/docs/pekko-grpc/1.1/whygrpc.html) as a package of its own, because its protocol stays stable for years. The same `.proto` files could serve both. A package for it can follow.

**QUIC** would be interesting: several streams that do not hold up each other, with encryption, over one connection. Blood's `quic` is early and needs OpenSSL and ngtcp2. As the thread only moves bytes, it can take the place of TCP later. Pekko also uses TCP by default, and offers Aeron over UDP for the lowest latency.

### 7. Asking and watching use what is there

- **Asking:** the asker asks its lane, and the lane of the other side asks the actor there. Both are ordinary questions with ordinary time limits, so the promise "exactly one outcome" is the one that is already proved. A lane only has to remember which number belongs to which `Reply`.
- **Watching:** the link of the other side watches the actor and sends its end as a numbered message, so it arrives once. If the other program is gone, the link tells all watchers itself.

### 8. A key, and no encryption yet

Both sides get the same key, from a file or a variable. When they connect, each sends random bytes, and the other one answers with an HMAC-SHA256 over both of them, the names and the roles. Each lane proves it in the same way, and names its session. So the key never goes over the wire, and a recorded greeting is worth nothing. Before that, a stranger may send at most 256 bytes and has 5 seconds.

This keeps out programs that do not belong there, above all the test system that connects to the wrong place. **It does not protect against somebody who can read or change the traffic.** Blood's cryptography is unaudited, and this holds for HMAC as well. So the guide says: one machine, a private network, or a tunnel such as WireGuard. A link listens on the machine itself only, unless another address is given.

*Alternative: TLS with Blood's `tls` now.* It is unaudited too, and would promise more than it can keep. Because the thread only moves bytes, it can be put in between later.

### 9. Performance

Measured with the prototype: two programs with 2 or 3 workers each, on one machine with 4 cores, over TCP to the machine itself. It has frames, lanes, JSON and questions, but no confirmations yet. The numbers with several lanes are in decision 1.

| Target for the finished package, on the same machine | |
| --- | --- |
| One way, two lanes | At least 1.5 million messages per second |
| Questions, 1,000 at the same time, two lanes | At least 500,000 per second |
| Two lanes instead of one | At least 1.3 times as many messages |
| One question after the other | At most 0.2 ms. The way through TCP alone takes 0.03 ms |
| Signs of life while large messages are sent | No later than usual by more than 50 ms |
| An idle link | No measurable work, apart from one sign of life per second |
| Programs without a link | No difference |

### 10. Tests and Blood features

| Feature | Use |
| --- | --- |
| `verify`: `explore`, `liveness` | Two links with a control connection and two lanes, and a network that loses any of them, with a restart and a verdict. No message arrives twice, out of order or after a verdict, and each has an outcome |
| `breaks` | Planted mistakes: confirmed before it is delivered, a repetition that is not skipped, numbers that go on in a new session, an old connection that wins, a verdict that only one side knows, a lane that joins a session that is over |
| `conform` | The code of the link against the model |
| `kvasir.testkit` | Two systems with a question, a watch and a tell in every order, with a broken connection at any point |
| `std.sim`: simulated network, clock and random numbers | The thread and whole programs, with short reads and writes, delays, resets, and cuts between the two |
| `verify.property`, `--fuzz`, seed sweeps | Random courses compared with lists, and arbitrary bytes instead of a greeting or a frame |
| `checks/kill.py` | Real programs that are killed or stopped, and a proxy that cuts the connection |
| `std.sys.Net`, `std.sys.Poll` as services | The network can be replaced in a test, and the effect says who may use it |
| `linear` | A connection has to be closed. The compiler checks each way out |
| `proto`, `proto.gen` | Messages, their types, and the check whether a new version still fits |
| `Protocol`, `Wire` | What can be sent, and to whom |
| `--tsan`, `--asan`, `--release` | The thread and the link on real threads |

Left out: `grpc` and `quic`, see decision 6. UDP, because order and repetition would have to be built for it.

### 11. What a restart means

- **A lane that is started again** keeps its numbers, and only makes a new connection.
- **A link that is started again** keeps its session if it keeps its state: `renewed()` gives up only the connection. With a new state it is a new program for the other side, and everything from before is over.
- **An offered actor that is started again** keeps its name and its mailbox, so nobody over there notices.
- **An actor that asks or watches** and is started again loses its questions and watches, as in one program.

## Risks / Trade-offs

- [An application repeats a payment that is `Unknown`] → The name says it, and the guide shows how to give each payment a number that the receiver remembers.
- [Several connections can fail one by one] → Each lane has its own numbers, and only the control connection decides about life and death. The model covers it.
- [Messages to two different actors have no order between them] → As in one program, where each has a mailbox of its own. The guide says it.
- [One actor that gets everything still has one lane] → It also has only one mailbox, so it is the limit anyway.
- [A `.proto` file is one more step] → JSON for the beginning, and the guide shows the way from one to the other.
- [30 seconds are too long for some, and too short for others] → It is a setting. Shorter means more false verdicts, and after each one both sides have to begin anew.
- [Both programs are cut off and each regards the other as gone] → Both go on working. Whoever must not do that needs an agreement of more than two, which is the cluster.
- [No encryption] → Decision 7. It is said wherever a link is explained.

## Open Questions

None that hold up the start. The estimate for a faster verdict waits for somebody who needs it.
