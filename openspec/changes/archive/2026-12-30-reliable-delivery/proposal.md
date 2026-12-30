# Proposal

## Why

A message can get lost in Kvasir, and the sender does not always learn it. It lies in a mailbox when its actor ends, or its receiver fails while it works on it, or the other program is gone and nobody can say whether the message has arrived. Today each application has to number its messages, keep them and recognise repetitions itself, as the example `town` does. The cluster will move actors from machine to machine, and then this happens every day.

## What Changes

- A new package, `kvasir.delivery`. A sender keeps each message until the receiver has **finished** with it, and sends it again if necessary. The receiver recognises what it has had already.
- **Finished means processed, or stored** if the receiver is persistent. Lying in a mailbox is not enough.
- **On request, the messages are stored.** They are a part of the state of the sender. So an event such as "paid" and the message that follows from it are stored together, or not at all.
- **If both sides store, each message has its effect exactly once**, whatever fails: actors, connections, or programs. If only one side does, the guide says exactly what can happen.
- **The receiver sets the pace.** Messages travel together, and only a limited number is on its way. A slow receiver does not get a full mailbox.
- **A message at which the receiver fails every time does not stop the others.** The receiver sees how often it has failed, and can refuse the message. Then the sender gets it back.
- It works in one program and over links in the same way, with every store, and needs neither of them.

The concept comes from Apache Pekko: [Reliable Delivery](https://pekko.apache.org/docs/pekko/current/typed/reliable-delivery.html). No Pekko code is ported.

**Out of scope**

- The cluster, and spreading actors over machines. That is the next change. It can build on this one, because a message then waits until its receiver lives somewhere again.
- Several receivers that share the work of one sender, which Pekko calls work pulling. For actors in one program, [streams](../../../../stream/README.md#sharing-the-work) do that.
- One sender for very many receivers at once. An actor can have an outbox for each, and sharding will show what else is needed.
- Cutting large messages into pieces.
- An order between messages of different senders.
- Making every `tell` reliable. It stays what it is, and costs what it costs.

## Capabilities

### New Capabilities

- `actor-delivery`: messages that are kept until they are processed or stored, repetition without a second effect, refusal, and what holds when the sender, the receiver or their programs fail

### Modified Capabilities

None. Telling, asking, links and persistence stay as they are.

## Impact

- A new package `delivery` in the workspace. It depends on `kvasir.actor` only, and needs nothing but the clock
- An example with two persistent actors in two programs, a guide, and a benchmark
- `checks/kill.py` and `checks/cut.py` also run with it, and kill both programs
