# Design

Checked against Blood 0.0.28, its [standard library](https://github.com/anomalyco/blood/tree/v0.0.28), and the cluster of Kvasir 0.4.0.

## Context

The nodes of a cluster know each other, and each has a link to every other one. A link keeps the order, sends nothing twice, and tells when it ends. Each program has one hall, which knows the members, and one gate, which keeps the links.

## Goals and non-goals

Goals: no list to maintain for the application, one message for each program and not for each subscriber, no waiting for a slow one, and nothing to do after a failure. Non-goals are in the [proposal](proposal.md).

## Decisions

### 1. One board in each program

`join` starts one more part, the board. It knows the subscribers of its own program, and which topics the other programs want to hear.

```rust
let bread: Topic<Price, Msg> = town.topic("price", "bread")
bread.subscribe(c)
bread.publish(c, Price { cents: 249 })
```

A topic has a kind and a name, like an actor of the cluster, and `Carries.read` gets the kind to know what the bytes are. Like an actor, it is there without being created.

Alternatives:

- *An ordinary actor of the cluster for each topic.* This is possible today. But then every message takes a way over the program in which the topic lives, also between two neighbours. If this program crashes, everything is silent for 17 seconds, and the list of subscribers is gone.
- *An actor for each topic in each program*, as in Pekko. It divides the work of many topics among the cores. But each topic costs memory in every program that publishes there, and a start during which messages are lost. [Measuring](#speed) has shown that one board is enough. Should it ever be the limit, several boards can share the topics by their names, as the places do with the actors. Nothing changes for the application then.

### 2. The boards tell each other what they want to hear

When two programs get a link, each board sends the other one its list of topics with a number. Later it only sends what has changed, with the next number: the first subscriber of a topic has come, or the last one has gone. A board that misses a number asks for the whole list. When a program cannot be reached, its list is thrown away, and a new one comes when it is back. As long as one board is not sure that the other one has read everything, it asks again, after 2 seconds and then less and less often, at most every 32 seconds. When both know everything, nothing is sent and no timer runs.

Each list has a number of its own, which is never used again. So a board notices if something from an old link comes late and brings the other one back to an old list. The model found that this was missing in the first version.

The topics do not go through [Raft](https://raft.github.io). Agreeing would mean writing to the disk of every voter each time when a subscriber comes, and nobody needs agreement here. So there is a short moment after subscribing in which another program does not know it yet.

### 3. What arrives

- **At most once.** Each publisher sends over one link, and a link repeats nothing that has arrived.
- **In order.** What one actor publishes in one topic arrives in this order at each subscriber. Between two publishers there is no order, and two subscribers can see them differently.
- **Until something breaks.** If a program crashes or a link ends, the messages on their way are lost in silence. `publish` cannot say who has got something, because that would need an answer from everybody.

### 4. Nobody waits

The mailboxes of Kvasir have a limit. If that of a subscriber is full, it misses the message, and the board counts it. The news `Missed` says which topic and how many, at most once in a second for each topic. If the mailbox of the board itself is full, `publish` is refused and gives the message back, as `tell` does.

Waiting for the slowest one would be wrong here: one actor that hangs would stop a topic in the whole cluster. Who needs that wants a [stream](../../../../stream/README.md).

### 5. Bytes once, for everybody

`publish` writes the message once, and every subscriber gets one of its own, read from these bytes, also in the same program. So messages need not be copied by the application, a message means the same near and far, and there is only one way to test. It costs reading once for each subscriber. Handing out copies in the own program could be quicker, but would ask for `Clone` from every message type. With millions of deliveries per second there is no need for that.

A message can have 99,000 bytes together with the name of its topic, like others between programs on the quick way.

## Speed

These numbers are [measured already](../../../../cluster/README.md#how-fast), with 4 virtual cores, and are the upper limit for a board:

| | |
| --- | --- |
| Messages to an actor in the same program | 17 to 21 million per second |
| Messages to another program | 2.3 to 3.0 million per second |

The limit that we had set: below 1 million deliveries per second in one program, several boards would share the topics from the start. `cluster_bench` measures it with the jobs `crowd` and `chime`:

| Subscribers | In one program, 4 workers | In another program, 2 workers each |
| --- | --- | --- |
| 1 | 0.84 million deliveries per second | 0.56 million |
| 10 | 2.5 million | 3.2 million |
| 1,000 | 3.0 to 4.6 million | 5.2 to 5.8 million |

A message and an answer in another topic take 1.1 µs in one program, and 90 µs to another one and back. So there is one board.

A subscriber takes 3.3 KB in its program, nearly all of it because it is watched: the sets in which `kvasir.actor` keeps who watches whom are large from the first entry on. 100,000 topics with a subscriber each take 7.8 MB in another program, and it knows all of them within a second. A board first had a `Map` for each topic, and that took another 500 bytes.

With a single subscriber the way over the board costs more than handing out, and then `tell` is the better choice anyway.

## Restarts

- **A subscriber that is restarted** has the same address and stays subscribed. `subscribe` again does no harm, so it can stand in `Started`.
- **A subscriber that ends** is forgotten, because the board watches it.
- **A board that fails** keeps its subscribers, watches them again, and exchanges the lists again. What is in its mailbox stays there.
- **A program that leaves** needs no farewell. The others drop its list when its link ends.
- **An actor of the cluster that moves** is a new actor in another program. It subscribes again in `Started`, and misses what was published in between.

## Updating from 0.4

A program with 0.4 has no board. The link answers that there is nobody with this name, and the other boards take this as an empty list. So the level of the cluster need not rise. Actors in old programs cannot subscribe, and hear nothing until theirs is replaced.

## Blood features

Used: generic types and traits, so that a topic only takes its own type, `verify` for the exchange of the lists, `verify.property` for random courses with links that break, rehearsals in which three programs run in one test, and planted mistakes. Left out: `linear struct` for a subscription, because it would have to be ended by hand, and an actor that ends does that already. `comptime`, because topics are only known while running.

## Risks

- **Somebody uses topics for payments.** The guide says at the beginning what can get lost, and where to go instead.
- **Many topics that live for a moment.** Each first subscriber is one small message to every other program. Measure with 100,000 topics, and state the limit.
- **The board is a bottleneck.** See [Speed](#speed).
