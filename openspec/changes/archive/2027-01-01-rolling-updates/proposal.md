# Proposal

## Why

To bring out a new version of a program, one node of the cluster after the other is replaced. For a few minutes, old and new programs work side by side. The cluster can do that today: we replaced nodes of version 0.1.0 and of today twelve times in both directions, and each of 3,360 payments arrived once.

But nobody watches over what is **stored**. A new program writes a field that the old one does not know. Then its actor moves to an old node, because the new one has crashed. The old program reads the state without an error, leaves the field out, and writes the state back without it. We have tried it: the field is gone, and nobody notices. With a new kind of event, the actor does not start at all on the old node.

Whoever knows this splits every update into two releases, one that can read and one that writes. That is easy to forget, and nothing checks it.

## What Changes

- Each program says which **levels** it understands, for example 1 to 2. The cluster agrees on the highest level that all of its nodes understand. It only ever rises.
- Every actor of the cluster knows the level. A new program writes in the old way until the last old one is gone, and then in the new way, by itself. **One release is enough.**
- A program that is too old for the level, or too new, cannot join, and is told why.
- The level can be held back. As long as it is, you can go back to the old version.
- The cluster says when the next node can be replaced.
- A test compares today's types with what an earlier version has stored, and names everything that the earlier one would lose or not understand.
- Kvasir treats its own messages in the same way. Each version is tested side by side with the one before.

**Out of scope**

- **Handing over memory.** An actor that stores nothing begins anew on its next node, as today.
- **Changing code in a running program.** Each node is ended and started.
- **Starting and ending the programs.** That is up to you, or to Kubernetes, for which the guide gets a section.
- **Levels for links without a cluster.** Two programs with a link are usually not released together. Protobuf stays the means there.
- **Changing the number of slots** or the names of the founders. Both still need a full stop.
- **Updates from a version of Blood to another one that stores JSON differently.**

**In Pekko**

Pekko describes [rolling updates](https://pekko.apache.org/docs/pekko/1.0/additional/rolling-updates.html) in detail. Its nodes carry an `app-version`, so that shards do not move to old nodes during an update. Changing what is stored takes two releases there, and the application has to think of it. Our levels come from databases, such as [CockroachDB](https://www.cockroachlabs.com/docs/v24.2/upgrade-cockroach-version) and [Kafka](https://kafka.apache.org/40/getting-started/upgrade/).

## Capabilities

### New Capabilities

- `rolling-updates`: replace the programs of a cluster one after the other, without losing anything that they have stored, and with a way back

### Modified Capabilities

None. What the cluster promises about [leaving](../../../specs/actor-cluster/spec.md) stays as it is.

## Impact

- `cluster`: new fields on the page and in letters, a setting, three news and a function for the level
- `remote`: the greeting says which versions of it a program understands. Programs with Kvasir 0.1.0 and 0.2.0 can still connect
- `persist`: a check for tests
- `examples/market`: gets a field that only a new version knows
- `checks/roll.py`: runs with the previous release as well
- Existing programs do not change. Whoever says nothing understands level 1
