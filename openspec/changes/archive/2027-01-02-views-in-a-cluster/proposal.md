# Proposal

## Why

How much money is in all accounts together? With one program, a [view](../../../../persist/README.md#the-events-of-all-actors) knows that, because the journal keeps a log of the events of all actors. In a cluster there is no such log: each program would only write down its own events. So whoever grows from one program to three loses all views.

## What Changes

- Several programs that store in the same PostgreSQL database can keep **one log together**, with one order for all events. Readers and views work with it as they do today.
- A view can be an actor of the cluster. It runs once, moves to another program when its own one fails, and goes on with the state that it has stored. Somebody who was replaced cannot overwrite it.
- Events of the own program arrive at once, as today, and events of the others after a tenth of a second at most. That time can be changed.
- The log belongs to the store. When one program turns it on, all of them write it. A program that does not know about it is refused instead of leaving a gap.
- The list of readers that need the log belongs to the store as well, so an old program cannot remove what a new view still needs.
- The market example gets a view with the turnover of all shops, and the checks compare it with the payments.
- **BREAKING** for those who have written their own store that several programs share: it also gives out the numbers of the log. A `match` over `StoreError` or `Change` has one more case.

**Out of scope**

- **Splitting one view** over several programs. One view reads on one core. Two different views can run on two programs.
- **A store other than PostgreSQL** for several programs.
- **Pushing events** from one program to the other, to be faster than a tenth of a second.
- **Waiting for a view**, so that an answer certainly contains the own payment.
- **Turning the log off again.** It stays on for this store.
- **Publish and subscribe** between actors without a store.

**In Pekko**

[Pekko Projection](https://pekko.apache.org/docs/pekko-projection/current/) reads events and stores an offset, and a [Sharded Daemon Process](https://pekko.apache.org/docs/pekko/current/typed/cluster-sharded-daemon-process.html) spreads its parts over the cluster. Below that, [`eventsBySlices`](https://pekko.apache.org/docs/pekko-persistence-r2dbc/current/query.html) orders events by the time at which a transaction started. So a later event can show up first, and the plugin reads the last ones again and sorts out what comes twice. We give out a number when the events become visible, so nothing comes too late and nothing comes twice.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `actor-projections`: one log for several programs, who writes it, who needs it, and how soon others hear of an event
- `actor-cluster`: views that run once in the cluster and move

## Impact

- `persist`: the journal keeps a log in a shared store, `View.new` and `Reader.named` take a title, `Change` has `Next`, `check_store` checks more
- `persist_postgres`: `Shared` gives out the numbers of the log
- `cluster`: nothing in the code, a view is an actor in `Settings.always`. The guide shows it
- `examples/market`, `checks/roll.py`, `checks/town.py`, `checks/kube.py`: a view of the turnover
- A shared store without a log stays as fast as it is
