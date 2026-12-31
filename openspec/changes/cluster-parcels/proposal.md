# Proposal

## Why

A message to an actor in another program is much slower than it has to be. The [cluster](../archive/2026-12-31-cluster/design.md#13-what-came-out) set itself 1.3 million per second between two nodes and reached 0.9 to 1.0. The measurements say why: every message passes four mailboxes, two on each side, and each one is an own turn with an own wake-up.

## What Changes

- Messages that wait for the same part of the names travel together. One that is alone still leaves at once, so nobody waits for company.
- The receiving side hands them to their actors without copying them first.
- An actor can ask whether more messages wait for it: `Context.has_more`. Every actor can use this to do work in batches, for example one write for many messages.
- The cluster specification moves to the archive, since the cluster is finished.

**Out of scope**

- Questions. They travel alone, as before.
- Messages by name within one program. They do not pass a connection.
- Nodes with different versions in one cluster. Nothing has been released, so nobody has an older one.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `actor-messaging`: an actor can find out whether more messages wait
- `actor-sharding`: messages may travel together, and what holds for each of them stays the same

## Impact

- `actor`: one new function. `remote`: a link takes bytes that are already written
- `cluster`: the message `Parcel` between two nodes has one more field
- Programs without a cluster do not change
