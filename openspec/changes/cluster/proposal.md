# Proposal

## Why

A link connects two programs, and each has to know what the other one offers. If an account shall live on one of five machines, the application has to decide on which one, tell the others, and start it somewhere else when that machine fails. That is hard to get right: a machine that only seems to be dead goes on working, and then the same account exists twice.

## What Changes

- A new package, `kvasir.cluster`. Several programs form a **cluster** and share the work. You send a message to `account 4711`, and it does not matter where that is. The actor is started when the first message for it arrives.
- **The nodes agree among themselves, with [Raft](https://raft.github.io).** Three or five of them vote, and what more than half of them have written down holds. So a cluster cannot fall apart into two halves that both go on, and it needs no database.
- **If a program fails, the others take over its actors.** If one joins or leaves, they are spread evenly again, and only as many move as necessary.
- **A stored actor can never write in two places**, not even if a program was frozen or cut off and wakes up again. The store itself refuses the old one. This does not depend on clocks.
- Several programs can store in the same PostgreSQL database at the same time.
- Actors that nobody needs are put to rest and take no memory. Others are always there, exactly once in the cluster.
- Everything works in a rehearsal, with several nodes, without a network, a disk or a database.

The concepts come from Apache Pekko: [Cluster](https://pekko.apache.org/docs/pekko/1.0/typed/cluster-membership.html), [Cluster Sharding](https://pekko.apache.org/docs/pekko/1.0/typed/cluster-sharding-concepts.html) and [Split Brain Resolver](https://pekko.apache.org/docs/pekko/1.1/split-brain-resolver.html). Pekko's cluster does not use Raft, so this part follows [etcd](https://github.com/etcd-io/raft). Raft itself is not written anew: it comes from the library [Blood Pact](https://github.com/thevilledev/blood-pact).

**Out of scope**

- Raft for the data of the application. Only who belongs to the cluster and who owns what goes through it. Events and states go to the store, as before.
- One order of the events of all actors, and views over them, if several programs store. That needs a log for each slot, and gets a change of its own. In a cluster, `Journal.logged` is refused.
- Copies of an actor on several machines, for reading or for a faster failover.
- Values that every node can change at the same time and that are merged later, which Pekko calls Distributed Data. Messages to all nodes at once.
- Different kinds of actors on different nodes. A node can only choose whether it takes part or just sends.
- Clusters over several data centres, and more than about 30 nodes, because every two of them have a link.
- Encryption. What holds for links holds here as well.

## Capabilities

### New Capabilities

- `actor-cluster`: which programs belong together, how they agree on it, founding, joining, leaving and failing, and what happens without a majority
- `actor-sharding`: actors that are found by their name wherever they live, starting on demand, moving, resting, and what holds for messages meanwhile

### Modified Capabilities

- `actor-persistence`: several programs can use one store if it can tell their owners apart, and an owner that was replaced is refused

## Impact

- **Blood 0.0.28 instead of 0.0.26**, because the library needs it. The PostgreSQL package has to be adapted for that
- The first dependency that does not come from Blood itself: `pact` and its part `pact.pb`, version 0.2.0, Apache License 2.0. Both have no access to files, network or clock
- New packages `cluster` and `cluster_files`. The first one depends on `kvasir.actor`, `kvasir.remote`, `kvasir.persist` and `pact`
- `kvasir.persist` learns terms: a step in a batch that only holds for the current owner. Every supplied store and the checks for stores of one's own have to know it, so **a store of one's own needs a small addition**
- `kvasir.persist.postgres` gets a second layer for several programs. The one that exists stays as it is
- `kvasir.remote` gets a way to pass on a question together with the right to answer
- An example that runs as three programs, a guide, a benchmark, and a check that kills nodes
