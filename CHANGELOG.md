# Changelog

While the first number is 0, a new second number can change the API. Blood itself is early pre-alpha, so each version works with the one
version of Blood that is named here.

## Not released yet

- New: [topics](cluster/README.md#topics). Actors publish messages there, and everybody in the cluster who has subscribed gets them, without knowing each other. The news `Missed` is new, and so is `Role.Board`
- New: several programs that share a PostgreSQL database can keep [one log together](persist/README.md#a-log-of-several-programs), so a [view in a cluster](cluster/README.md#views-over-everybody)
  follows the events of all of them. If its program is killed, it goes on in another one
- `View.new` and `Reader.named` take a title. They need it in a shared store, as every actor that stores
- A cluster can go from 0.4.0 to this version one program after the other. Turn on the log only when no program has 0.4 any more. After that, the store refuses these older ones
- Fixed: if several programs opened an empty database at the same moment, creating the table could fail in one of them, and it had to try again
- `StoreError` has a new case `Older`, and `Change` has `Next`, for those who have written a store that several programs share. `check_store` tries it

## 0.4.0

- New: links and clusters [encrypt](remote/README.md#which-networks-are-safe-enough) everything that they send. There is nothing to switch on. A program with 0.3 still connects, without
  encryption, so you can replace one after the other
- New: an address can be a name, such as `market-0.market:7700`, in `at` and `founders` of a cluster and with `kvasir.remote.call_at`. Use names only when no program has 0.3 any more, which does not know them
- New: the market runs [in Kubernetes](docs/guide/running.md#with-kubernetes), with an image and a manifest that are tried for each change
- `kvasir.remote.serve` needs `std.sys.Dns` and `std.tasks.Tasks` as well. If a function of yours calls it and names its `needs`, add them there
- A cluster can go from 0.3.0 to this version one program after the other, and that was tried. Coming from an older one, take 0.3.0 first
- `Cable.call` and `Exchange` have changed, for those who have written their own

## 0.3.0

- New: programs of a cluster can be replaced [one after the other](cluster/README.md#updating), also if the new ones store or send something that the old ones do not know. The cluster has a
  level for that, which rises when the last old program is gone. Your message type names it in `Settles.level`
- The news `Calm` says when the next node can be replaced
- `Samples` in `kvasir.persist` finds out in a test what an older version would not understand, or would lose
- The programs of a cluster no longer need the same version of Kvasir. Two versions that follow each other work together. This was tried with 0.2.0 and this one
- Fixed: a node that was started again and led at once needed up to 11 seconds until it had its actors back
- `News` and `Map` have more in them, so a `match` without `_` over the news needs the new ones

## 0.2.0

- New: [`kvasir.insight`](insight/README.md) looks at the actors of a running program. It tells when a mailbox is full, and when an actor is
  behind, stuck or keeps failing. `kvasir.insight.metrics` has the numbers for Prometheus
- `System.look`, `System.workers` and others show single actors from outside, and `Rehearsal.system` does it in a test
- `Part.role` says what an actor of a cluster does
- An idle actor takes 8 bytes more

## 0.1.0

The first version. It needs Blood 0.0.28.

- [`kvasir.actor`](actor/README.md): typed actors with mailboxes that have a limit, questions with a time limit, timers, watching and supervision
- [`kvasir.testkit`](actor/README.md#testing): rehearse actors by hand, or play a scene in every order that is possible
- [`kvasir.stream`](stream/README.md): many elements from actor to actor, at the pace of the slower one
- [`kvasir.persist`](persist/README.md): state that survives the end of the program, and views over the events of all actors. It stores in files, SQLite,
  PostgreSQL or a store of your own
- [`kvasir.remote`](remote/README.md): tell, ask and watch actors in another program
- [`kvasir.delivery`](delivery/README.md): messages that are kept until they are finished
- [`kvasir.cluster`](cluster/README.md): several programs that share the actors, and take over for each other

**Known limits**

- A trap, such as an index out of bounds, ends the whole process.
- All programs of a cluster need the same version of Kvasir.
- The encryption for PostgreSQL comes from Blood, and nobody has audited it yet.
