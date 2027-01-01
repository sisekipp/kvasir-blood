# kvasir.insight

See what the actors of a running program are doing, and be told when something is wrong. This is the guide. The
[design](../openspec/changes/archive/2027-01-01-insight/design.md) explains why it is built this way. You should know [actors](../actor/README.md) first.

[What you see](#what-you-see) · [Add it](#add-it) · [Watch a program](#watch-a-program) · [Findings](#findings) ·
[Prometheus](#prometheus) · [Look yourself](#look-yourself) · [Testing](#testing) · [What it costs](#what-it-costs) · [Limits](#limits)

An observer runs beside the actors and looks at them from outside. The actors do not measure anything themselves.

- **Four findings.** A mailbox is full, an actor is behind, it is stuck, or it keeps failing. Each is told once when it begins and once
  when it ends.
- **Works when nothing else does.** The observer has a thread of its own. It names the actors that all workers are stuck in.
- **Nothing to attach.** No agent and no configuration file: a function of yours says what kind of actor a state belongs to.
- **For Prometheus as well**, in a second package.

## What you see

[`examples_insight`](../examples_insight/main.blood) is a shop in which everything goes wrong. `blood run kvasir.examples.insight.main`
prints lines such as these:

```text
failing: actor 2 (Mailer), 5 failures in a row, starts again in 1.1 s
slow: actor 3 (Printer), for 1.0 s without a break
full: actor 1 (Orders), 200 of 200 messages wait, 111 refused
behind: actor 2 (Mailer), 34 messages wait, about 34 s
```

And `curl localhost:9095` shows all actors by kind:

```text
kind     actors  waiting  longest  events/s  refused  restarts    time
?             0        0        0         0        0         0   0.0 %
Orders        1      199      199       123      156         0  33.3 %
Mailer        1       73       73         1        0         1   0.0 %
Printer       1        0        0         0        0         0  25.0 %
Shop          1        0        0       210        0         0   0.0 %
failing: actor 2 (Mailer), 7 failures in a row, starts again in 3.3 s
slow: actor 3 (Printer), for 1.4 s without a break
full: actor 1 (Orders), 199 of 200 messages wait, 156 refused
behind: actor 2 (Mailer), 73 messages wait, about 73 s
```

`time` is the share of all workers together that this kind takes. The line with `?` counts the actors whose kind is not known yet, and
the time of workers that had one of them.

## Add it

It is part of Kvasir from version 0.2.0 on.

```rust
Package {
    name: "my.app"
    deps: [
        Dep { name: "kvasir.actor", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.2.0", path: "actor" }, caps: [.Clock, .Scheduler] },
        Dep { name: "kvasir.insight", source: .Git { url: "https://github.com/sisekipp/kvasir-blood.git", tag: "v0.2.0", path: "insight" }, caps: [.Clock, .Scheduler] },
    ]
    caps: [.Scheduler, .Clock, .Stdio]
}
```

## Watch a program

Say what kinds of actors there are. An enum with few values is best:

```rust
@derive(Copy, Eq, Show) enum Kind { Shop, Orders, Mailer, Printer }
```

```rust
fn kind_of(s: State) -> Kind { match s { .Shop { .. } => .Shop, .Orders => .Orders, .Mailer => .Mailer, .Printer => .Printer } }
```

Then call `observe` in the last closure of `run_beside` or `run_supervised`. It returns when the actors have ended:

```rust
            // A printer is allowed to need a second.
            let eye: kvasir.insight.Watch<Kind> = kvasir.insight.Watch.new()
            eye.rules_for(.Printer, .{ slow: std.time.seconds(1) })
            kvasir.insight.observe(sys, mut eye, .{ look: std.time.seconds(2) }, kind_of,
```

After these come two closures. The first gets a `Report` with every look, and the second gets the `News`: what begins and what ends. Both
have a `text()`. Where it goes is up to you: Kvasir writes no log by itself. The closures run in the observer's thread, so the actors do not wait
for them.

`observe` **glances** at the workers every 10 ms, which finds stuck actors and shows where the time goes. It **looks** at all actors every 10 s.
`Pace` changes both.

> [!IMPORTANT]
> `kind_of` runs while the actor is held up. It should do no more than look at a field.

If you have your own thread for such things, call `Watch.glance` and `Watch.look` yourself. They need nothing but the time.

## Findings

| | When | Change it with |
| --- | --- | --- |
| `Full` | It has refused a message since the last look, or 80 % of its mailbox is taken | `Rules.full` |
| `Behind` | At its pace, the messages that wait need more than 5 s | `Rules.behind` |
| `Slow` | A worker has been running it for 100 ms without a break | `Rules.slow` |
| `Failing` | 5 failures in a row, counted as for [supervision](../actor/README.md#supervision) | `Rules.failing` |

- `Watch.new` takes rules for everybody, and `rules_for` those for one kind.
- **Behind is a time, not a number.** A thousand messages are nothing for one actor and a disaster for another. The pace counts only if messages
  waited at both looks.
- **A break is the end of a turn.** One turn takes up to 16 events (`Config.budget`), so 16 events of 7 ms count as slow. For the others it
  is the same: the worker is away.
- A finding ends when one whole look has found no reason for it, or when its actor has ended.
- 100 findings are kept one by one. `Report.more` counts the others.

What to do about it: an actor that is `Behind` or `Full` needs [several workers](../stream/README.md) or less work, or its sender has to go
slower. One that is `Slow` does something in its handler that belongs [beside the actors](../actor/README.md). For one that is
`Failing`, look at what it fails with.

## Prometheus

`kvasir.insight.metrics` puts the numbers of each report into a registry of Blood's package `metrics`. It is in the folder
`insight_metrics`:

```rust
                    let _ = try numbers.take(r)
                    pages.with { mut p => p = Pages { report: r.text(), metrics: registry.export_prometheus() } }
```

| Name | Labels | |
| --- | --- | --- |
| `kvasir_actors` | `kind` | Living actors |
| `kvasir_mailbox_messages` | `kind` | Messages that wait |
| `kvasir_mailbox_longest_messages` | `kind` | In the longest mailbox |
| `kvasir_events_total` | `kind` | What handlers have got |
| `kvasir_refused_messages_total` | `kind` | Sent back because a mailbox was full |
| `kvasir_restarts_total` | `kind` | Started again after a failure |
| `kvasir_busy_ratio` | `kind` | Share of the time of all workers |
| `kvasir_findings` | `kind`, `finding` | Actors with this trouble now |
| `kvasir_discarded_messages_total` | | Accepted, and not processed any more |

No label names an actor, because Prometheus keeps [a series for each value](https://prometheus.io/docs/practices/naming/#labels). An alarm for
everything that is wrong is `sum by (kind, finding) (kvasir_findings) > 0`.

The package opens no port. The example shows how to offer the text with Blood's `http`. In a cluster, each program reports for itself.

## Look yourself

Both packages use four functions of `kvasir.actor`, which you can call as well: `System.look` for the actor in one place, `System.places`,
`System.workers` for what the workers are running, and `System.discarded` and `System.restarts`. Actors that belong to Kvasir, such as links,
appear like your own. For those of a [cluster](../cluster/README.md), `Part.role` says what they do.

## Testing

`Rehearsal.system` lends a test the system of a [rehearsal](../actor/README.md#testing). So a test can check that no mailbox gets close to its
limit, with the same numbers every time:

```rust
    let r = works(3, 10)
    let w: Watch<Kind> = Watch.new()
    let a: kvasir.actor.Ref<Job> = r.start(Worker { kind: .Order })
    for i in 0..7u64 { let _ = r.me().tell(a, Job.Note(i)) }
    assert look(mut w, r).open.len() == 0
```

## What it costs

Measured on 4 virtual Xeon cores at 2.1 GHz with `blood run kvasir.bench.main -- watched` and `crowd`:

- **For the actors:** 8 bytes for each, and a few counters, also if nobody looks. In 25 alternating runs, a message took between 1% less and 4% more
  time than before, and such runs differ by more than that among themselves.
- **For a look:** about 0.07 µs for each place. That is 0.15 ms for 2,000 busy actors and 61 ms for a million. With one look every ten seconds, a
  million actors take 0.6% of one core.
- **For a glance:** 2 to 5 µs, a hundred times per second.
- **For the observer:** 64 bytes for each place.

With 2,000 actors that send as fast as they can, even a look every 10 ms makes no difference that we could measure.

## Limits

- **One slow message can slip through** if it is over before the second glance. If it happens often, the share of the time shows it.
- A look is not one moment. While it goes through the actors, others go on, so sums can be off by what was on its way.
- What an actor does after the last look before its end is missing under its kind.
- An actor that has been running at every look and glance so far has no kind yet. A finding about it names the kind of its parent.
- 64 kinds are told apart. All further ones count as unknown.
- `max_actors` far above what you need makes every look longer, because empty places are visited too.
