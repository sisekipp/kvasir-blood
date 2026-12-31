# Design

## Context

See `proposal.md` for the motivation. The way of a message by name is described in the [design of the cluster](../archive/2026-12-31-cluster/design.md): the sender gives it to the *place* of its slot, this one to the *link*, and on the other side the link gives it to the place there, which gives it to the actor.

A profile of both programs under load shows no single expensive part. The time goes into turns: taking a slot, waking a worker, one allocation for each envelope. So it does not help to make one step faster. Fewer steps help.

## Goals / Non-Goals

**Goals:** at least 1.3 million messages per second between two nodes with two workers each, without making a single message or a question slower, and without weaker promises.

**Non-Goals:** a faster link for messages with an address, and parcels across several slots.

## Decisions

### 1. The place puts messages together

It knows for which slot they are, and all of them have the same receiver and the same term. The link could do it as well, but it has already spent a turn for each message then, and that is what costs.

### 2. Nobody waits for company

A timer that waits a moment for more messages is the usual way, as in [Pekko's Artery](https://pekko.apache.org/docs/pekko/current/remoting-artery.html) or [Nagle's algorithm](https://www.rfc-editor.org/rfc/rfc896). It makes every single message slower. Here the place looks into its own mailbox: if something else already waits, it goes on, and otherwise it sends. So a pack only grows while the place is behind anyway.

For this, `Context.has_more` is new. It is public, because it is useful for every actor that writes something. It is only a hint, and no promise depends on it.

A pack leaves at 8 KiB at the latest. A larger message goes alone.

### 3. The order stays

Before the place does anything else, it sends the pack: before a question, before a large message, and before every event that is not a message. If the link takes nothing, the pack is taken apart again, and its messages wait in the line like all others.

### 4. One more field

`Parcel` gets `repeated Piece more`, and the first message stays where it was. So a single message has the same bytes as before.

A node with an older version would ignore the new field and lose messages without a word. Nothing has been released, so there is none. After the first release, such a change needs a new version of the protocol between two nodes, which refuses the other one.

### 5. The receiver reads where the bytes lie

The place reads the fields of the parcel directly and hands each piece to its actor. Before, it made an object for the parcel and one for the body. A test compares this reader with the one of Protobuf, also with arbitrary bytes. If an actor is not there, or the term is newer, a message takes the long way as before.

## Results

Two programs on one machine with four cores at 2.1 GHz, two workers each, 16 senders, small messages. `cluster_bench` is the program. At the end it now asks each actor how many messages it has received, and fails if one is missing. Each number comes from three runs, taken in turns with the old program:

| | Before | Now | Target |
| --- | --- | --- | --- |
| 100 names | 0.94 to 1.00 million per second | 2.3 to 2.6 | 1.3 |
| 200 names | 0.98 to 1.07 | 2.4 to 2.6 | 1.3 |
| 1,000 names | 1.03 to 1.09 | 2.7 to 3.0 | 1.3 |
| 2,000 names | 1.05 to 1.07 | 2.5 to 2.9 | 1.3 |
| A question, two runs | 86 and 90 µs | 87 and 91 µs | Not slower |
| By name in one program, 4 workers | 7.8 to 8.0 | 7.6 to 8.1 | Not slower |

- With 5,000 names, 16 senders flood the mailboxes until messages come back. The benchmark reports this as a failure now, with both programs it measured nothing before.

- **This only makes many messages faster.** One that is alone passes the same four mailboxes as before.

The tests noticed each mistake that was planted: a pack that stays behind, a question or a large message that overtakes it, messages that are lost when the link has ended, and messages that come back only in part.

**Found by the way.** The example `family` failed about once in 1,000 courses, and also without this change. The simulated disk can lose a part in the middle of a file and keep what follows. `kv` refuses such a file, which the tests of `kvasir.persist.files` knew, but this one did not. Nothing that was safe has been lost.

## Risks / Trade-offs

- [A parcel is lost with its connection, and now several messages with it] → A message that is told was never safe on its way. What must arrive needs `kvasir.delivery`.
- [A place that is always behind sends only packs of 8 KiB] → That is the intention. A question does not wait for a pack to be full.
- [Reading by hand can go wrong] → The comparison with Protobuf, arbitrary bytes, `--asan`.
