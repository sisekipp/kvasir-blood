# Proposal

## Why

An actor can tell another one something if it knows the name. But often the one who speaks does not know who listens: a price has changed, a shop has closed, a setting is new. Whoever wants to hear that may live in any program of the cluster, and may come and go. Today the application has to keep such a list by itself, and to keep it right when programs crash.

A [log with readers](../../../../persist/README.md#a-log-of-several-programs) does this for events that are stored. Most news are not worth a database.

## What Changes

- **Topics.** An actor subscribes to a topic, such as the price of bread, and from then on gets everything that anybody in the cluster publishes there. Nothing is stored, and no database is needed.
- It works in one program alone in the same way, without a network.
- Each message goes only once to each program, however many subscribers there are in it, and not at all to programs without any.
- A subscriber that ends is forgotten. One that is restarted stays subscribed.
- A slow subscriber holds up nobody. What does not fit into its mailbox is lost for it, and the program is told so.
- The market example gets a ticker: every program can show the payments of all the others while they happen.

**Out of scope**

- **Keeping messages.** Whoever was not there has missed it, and a crash can swallow something. For everything that must arrive there are [reliable delivery](../../../../delivery/README.md) and the log.
- **One subscriber out of many**, to share work among them.
- **Patterns**, such as all topics that begin with `price/`.
- **The latest message for somebody who comes later.** An actor can hold it and answer questions.
- **Topics outside of a cluster**, between two programs that only have a link.

**In Pekko**

This is [Distributed Publish Subscribe](https://pekko.apache.org/docs/pekko/current/typed/distributed-pub-sub.html). There, each topic is an actor in every program that publishes or listens, and these find each other through the receptionist. The promise is the same: at most once. Pekko can keep messages for a moment while a topic starts. We do not need an actor for each topic, so there is no such start.

## Capabilities

### New Capabilities

- `actor-topics`: subscribing and publishing in a cluster, what arrives, and what happens when something fails

### Modified Capabilities

None.

## Impact

- `cluster`: one more part in each program, the board. `Town.topic` is new, and `Role` and `News` get one more case each, so a `match` over them without `_` needs these
- `actors_for` counts one more actor
- `examples/market`, `checks/town.py`, `checks/roll.py`: the ticker
- Programs with 0.4 can stay in the same cluster while it is updated. They have no subscribers, so nothing is sent to them
- Who uses no topics pays for one idle actor in each program
