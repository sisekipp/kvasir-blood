# Proposal

## Why

All actors of Kvasir live in one program. If the work gets too much for one machine, or one machine must not take everything down with it, an application needs several programs that talk to each other. Today each one would have to write that itself: connections that break, answers that never come, and the question whether the other side has got a message or not.

## What Changes

- A new package, `kvasir.remote`. A **link** connects two programs. It has a connection for control and several lanes for messages, so signs of life never wait behind work, and more cores give more messages.
- **Messages are written as Protobuf**, from a `.proto` file. Two versions of a program can talk to each other, and other formats are possible.
- A program **offers** actors under a name. The other one gets an address for this name, and can tell, ask and watch the actor behind it.
- **A connection that breaks for a moment is not noticed.** The link connects again and sends what has not been confirmed. Each message arrives at most once and in order.
- **If the other program stays away, everybody is told.** Questions end without an answer, watchers hear of it, and messages that were not confirmed come back. For each of them the link says whether it was never sent, or whether nobody can know.
- **Nothing fills up without limit.** If the other side is slower, or a mailbox there is full, the message comes back, as it does in one program.
- Both programs prove that they know the same key before anything else is said.

The concept comes from Apache Pekko: [Artery Remoting](https://pekko.apache.org/docs/pekko/1.1/remoting-artery.html). No Pekko code is ported.

**Out of scope**

- Groups of machines that find each other, elect somebody or agree on who is alive. That is the cluster, the next change, and it will use links.
- Spreading actors over machines by their name, and moving them.
- Starting actors on another machine. An actor there can be asked to do that.
- Encryption. Blood calls its own [unaudited and not for production](https://github.com/anomalyco/blood/blob/v0.0.26/pkg/README.md). Decision 8 says what to do meanwhile.
- Messages that survive the end of both programs. A persistent actor can store them.
- Talking to programs of Pekko or Akka.
- gRPC for other systems and languages. That can be a package of its own, with the same `.proto` files.

## Capabilities

### New Capabilities

- `actor-remoting`: links, names, telling, asking and watching across programs, and what holds when a connection or a program fails

### Modified Capabilities

None. Programs without a link do not change.

## Impact

- A new package `remote` in the workspace. It is the first one of ours that needs the network itself, and only programs that use it have to grant that. It uses Blood's `proto`
- `kvasir.actor` gets four small additions that a link needs, see decision 12 of the design. `kvasir.testkit` can say until when time passes in a scene
- `kvasir.remote.gen` makes the types for a `.proto` file
- An example with two programs, a guide of its own, and a benchmark
