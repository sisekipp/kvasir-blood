# Proposal

## Why

A program with a hundred thousand actors can be in trouble without anybody noticing. One actor is slow and its mailbox fills up, another fails and starts again all day, a third has been stuck in a call for a minute. Today Kvasir counts the restarts and the discarded messages, but says so only when the run has ended. Whoever wants to know more has to build it into their own actors.

## What Changes

- A running program can be looked at from outside: for each actor what kind it is, how many messages wait, how much it has done, how many messages it has refused, how often it was started again and what it is doing right now.
- A new package turns these looks into a short report and four kinds of findings: a mailbox is **full**, an actor is **behind**, **slow**, or keeps **failing**. A finding is reported once when it begins and once when it ends.
- A second package offers the same numbers to [Prometheus](https://prometheus.io/docs/instrumenting/exposition_formats/), so that they can be drawn and trigger alarms.
- Rehearsals can be looked at in the same way, so a test can check that no mailbox comes close to its limit.
- `first-version` moves to the archive, since the version is published.

Looking works also when every worker is stuck, because the observer has a thread of its own. The actors do not measure any time themselves: this would make a message up to half as slow again ([measured](design.md#8-performance)).

**Out of scope**

- The way of one message through several actors (tracing).
- Exact times for each message, and how they are distributed.
- One picture of a whole cluster. Each program reports for itself, and Prometheus collects from all of them.
- A web page or a dashboard. The report is text, and the example shows how to offer the numbers over HTTP.
- Doing something about a finding, such as stopping an actor. That is up to the application.

**In Pekko**

Pekko itself writes [dead letters](https://pekko.apache.org/docs/pekko/current/typed/logging.html#logging-of-dead-letters) to the log. Numbers for mailboxes and times come from others, for example [micrometer-pekko](https://github.com/pjfanning/micrometer-pekko), which needs a Java agent to be attached to the program. Kvasir brings this along, and nothing has to be attached.

## Capabilities

### New Capabilities

- `actor-insight`: see what the actors of a running program are doing, and be told when something is wrong

### Modified Capabilities

None.

## Impact

- `actor`: 8 more bytes for each place, two small notes for each turn of a worker, and functions to look
- New packages `kvasir.insight`, without dependencies outside of Kvasir, and `kvasir.insight.metrics`, which uses Blood's `metrics`
- `cluster`: its own actors can say what kind they are
- `examples`: one more. Existing programs do not change
