# Design

Checked against Blood 0.0.28.

## 1. What already works, and what does not

We tried out what happens today when versions are mixed.

| | |
|---|---|
| A cluster of Kvasir 0.1.0 and today, twelve replacements in both directions, under load | Works. 3,360 payments arrived exactly once. A node needed 1.6 s to leave, at most 2.6 s, with a lease of 3 s |
| An old node passes on what it does not know | Works. Blood's `proto` [keeps unknown fields](https://github.com/anomalyco/blood/tree/HEAD/pkg/proto), so a member's new field survives a page that an old leader has written |
| The greeting of a link gets a new field | Works. The signature covers it, and an old program signs the same bytes |
| The greeting gets a new version number | Breaks. The numbers have to be equal (`remote/line.blood`) |
| An old program reads a stored state with a new field | **Loses the field in silence.** `{"cents":5,"fee":2}` becomes `{"cents":5}` |
| An old program reads a new kind of event | The actor fails with `Unreadable`, and cannot run on this node |

So messages between programs are in good shape, because of Protobuf. The dangerous part is the store, and it gets dangerous when an actor goes from a new node to an old one. During an orderly update that never happens, as [section 7](#7-what-we-do-not-build) shows. It happens if a new node crashes, and if somebody goes back to the old version.

## 2. The idea

A program does not say "I am version 2.3". It says which **levels** it understands. A level is a number that the application raises when it begins to store or to send something in a new way. Most releases do not change it.

```rust
levels: Levels { oldest: 1, newest: 2 }
```

The cluster has one level, which is the smallest `newest` of all. While old and new programs are mixed, it stays at 1, and the new ones write like the old ones. When the last old one is gone, it rises to 2.

The rule for an application is short: **read everything that you can, and write in the way of the level.**

```rust
.Message(.Pay(p)) => a.saved.save(if a.level >= 2 { Event.PaidWithFee { cents: p.cents, fee: p.fee } } else { Event.Paid(p.cents) })
```

With that one release is enough. Without levels it takes two: the first one learns to read, and the second one begins to write when the first one is everywhere.

## 3. Agreeing on the level

- Each `Member` gets `oldest` and `newest`, and the `Page` gets `level`. In both, 0 means 1. So programs of today count as level 1, and nobody has to do anything.
- Only the leader changes the page, as before. Whenever it makes a new one, it also sets the level to the smallest `newest` among **all members and all voters**, if that is more than now.
- It never falls. If nobody is there, it stays. It is on the page, and so in every notebook.
- Whoever wants to join has to understand the level. Otherwise it is not taken in. There is no new verdict for it, because an old program would not know it. The asker gets the page and sees by itself that it does not fit: `TooOld` or `TooNew`. The leader says `Refuses`.

**Why this is safe.** Who owns a slot and which level holds are on the same page, and pages have an order. An owner has written something in the way of level 2 because its page said so. The next owner becomes one by a later page, so that one says at least 2. Nobody has to wait for anybody, and no message is needed. We checked this with a model of up to three nodes that join, leave, crash, vote and learn of pages late: 2.2 million states ([`level_model_tests.blood`](../../../../cluster/level_model_tests.blood)). Ten planted mistakes are found, among them:

- The level rises as soon as one node understands it.
- Anybody can join, or an old program can still vote.
- New programs write in the new way at once.
- A new owner does not look at the level.
- The level is forgotten when everybody is gone.

Steps of the real code are compared with the model, and the random courses of the cluster now mix programs of several levels with those of Kvasir 0.2.0.

**Old voters.** A program with Kvasir 0.1.0 or 0.2.0 does not check levels. If it came back after the level had risen, it could be elected and let itself in. So from level 2 on, ballots travel in a new field of the letter, together with the level of everything that the sender has written down, and the notebook has them in a new field as well. Old programs do not see these fields. They find a damaged notebook, leave it as it is, and do not vote.

The level also waits for voters that are away. The model says that this is not needed for safety. But without it, a voter that crashed in the middle of an update could not come back with its old program, and the cluster might miss its vote.

**While a voter is being replaced**, the level waits too. The old one still decides then, and may be no member any more.

**If a voter is gone for good**, and no other node with a notebook can take its place, the level does not rise. The news says for whom it waits. That is right, because the update is not over.

## 4. What an actor sees

- `Called.level` when it is started.
- A message when the level rises. The application names it in `Settles.level`, next to `Settles.rest`. Whoever does not name one gets none.

If the mailbox is full, the message is sent again later, as with `rest`. Until then the actor writes in the old way, which everybody can read. So it does no harm if it comes late.

`Map.level` answers for everybody else, and the news `Level` says it to the application.

Actors without a cluster have no level. In a program with a single node, the cluster of one does the same job.

## 5. The way back

`newest` can be smaller than what a program can do:

```rust
levels: Levels { oldest: 1, newest: 2, hold: 1 }
```

The program counts as level 1 until `Town.release` is called. That can be a button, a command over HTTP, or a timer. While one node holds, the level stays, and the old program can come back any time. Afterwards it cannot, and is refused.

**By itself or by hand?** The level rises by itself unless somebody holds it. Kafka asks for a command, and CockroachDB has both. Whoever forgets the command stays at the old level for years. And whoever is careful sets `hold` once. This can be changed later without breaking anything.

## 6. When the next one can go

`Joined` only says that a node belongs to the cluster. Its slots may still be on their way, and its notebook may be behind. If the next founder is ended then, two of three are missing for a moment.

So there is a news `Calm`. The node has a lease, all seats belong to members, the leader has heard from each of them within half a lease, and no slot has a `next` or no owner. The leader writes this into its answers, so every node knows it without more letters. A leader with Kvasir 0.2.0 does not say it, and then only the page decides. An application uses it for a health check that Kubernetes calls [readiness](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/).

A node that wants to leave does **not** wait for calm. If all are told to end, each of them has to.

## 7. What we do not build

**Slots that prefer new nodes.** Pekko does that, to avoid that a shard moves several times, and to keep it away from old nodes. We calculated it with our way of spreading, for an update of 256 slots:

| | Moves for each slot | The fullest node has | Moves from new to old |
|---|---|---|---|
| 3 nodes, as today | 2.0 | 1.5 times its share | 0 |
| 3 nodes, new ones first | 1.8 | 2.0 times | 0 |
| 10 nodes, as today | 2.0 | 1.1 times | 0 |
| 10 nodes, new ones first | 1.6 | 2.0 times | 0 |

It saves a few moves and doubles the work of a node in the middle of an update. And nothing moves from new to old today either, unless a node crashes. The level covers that.

**Refusing unknown fields while reading.** Then an old program would fail instead of losing something. But it would also fail for every harmless new field, and the programs that are out there cannot learn it any more.

## 8. Checking what was stored

The level helps only if the application follows it. So there is a check for tests:

```rust
let old = kvasir.persist.Samples.read(std.sys.Fs.read_text("samples/level1.json")?)
assert old.misfits<Event>().len() == 0            // today's types read all of it, and keep all of it
assert old.loses(Event.Paid(5)).len() == 0        // the earlier version understands what we write at level 1
```

The samples are lines of JSON that an earlier version has written. `Samples.add` collects them in a test, and the file belongs into the repository.

It works without the old types. Both checks change something in the JSON, a field at a time, and look what the type makes of it. So they find out which fields it reads, and whether a text is the name of a variant or only data. In a trial it found a new field and a new kind of event, and did not complain about a new field with its default.

Its limit: it knows only what occurs in the samples. A field that no sample has is reported although the old version knows it. So it errs on the safe side.

For messages, Blood has such a check already: `proto.gen.check_breaking`, and [a test](../../../../examples/town_tests.blood) uses it.

## 9. Kvasir itself

- **Greeting.** The number stays 1 for ever, because 0.1.0 and 0.2.0 compare it. A new field says which version a program speaks, and both use the smaller one. Nothing uses it yet. It has to be there before it is needed.
- **Letters and the page.** New fields and new kinds of letters are possible at any time. A field whose meaning everybody has to know is used only when all members have said so. Kvasir has a level of its own for that, next to the one of the application, which works in the same way.
- **Parcels, journals and notebooks** have no one to ask. There, a release learns to read before a later one writes.
- **The test.** `checks/roll.py` builds the market of the last release from its tag, and replaces nodes in both directions while programs are killed. Our trial did that by hand.

## 10. Performance

The level is a number on a page that is there anyway. No message gets longer and no handler looks anything up. When the level rises, each living actor of the cluster gets one message, once per update. For 100,000 actors on a node that is less than 0.1 s of work at today's speed, and the places spread it over their turns.

Targets, each compared with the release before in alternating runs of `cluster_bench`:

- Messages by name are not slower than the noise of the runs.
- While one of four nodes after the other is replaced, no question waits longer than today, where it was 37 ms for a node that joins.

**Restarts.** An actor that is restarted keeps its level, because its place tells it again with `Called`. A hall that is restarted reads it from its page.

## 11. Differences from Pekko

- There, the application splits a change of stored data into two releases. Here the cluster knows when the second step is safe.
- There, a program that is too old can join. Here it is refused.
- There, `app-version` directs where shards go. Here nothing does, for the reasons in [section 7](#7-what-we-do-not-build).
- There, singletons are a reason to replace the oldest node last. We have none. Actors that are always there move like all others.

## 12. How it is tested

- **Model with `verify`**: members, voters, pages that are learned late, crashes, old voters that come back, and the hold. In every state, no owner finds something that it cannot read. Liveness: if all programs are new, present and do not hold, the level rises. At least eight planted mistakes, among them the five above.
- **Conformance**: the real `Council` is run against the model.
- **Rehearsals**: whole clusters in one test, with programs of two levels. Random courses with crashes, partitions and returns.
- **Scenes** in every order, for an actor that learns the level between two events.
- **Properties** for the check of samples: for random pairs of types, its answer is the same as that of the real old type.
- **Fuzzing**: pages and letters with arbitrary unknown fields.
- **Real programs**: the last release and today, with PostgreSQL, killed and cut off in the middle of an update, and the way back.

**Blood features used**: `proto` with unknown fields, refined numbers for levels, traits with a default, `verify` with liveness and conformance, deterministic simulation, fuzzing. **Left out**: `proto.gen` at run time, because messages are checked in tests, and atomics, because the level is on the page.

## 13. Risks

- **An application forgets to look at the level.** Then it is as bad as today. The check of samples finds it, if it is used. The guide puts both next to each other.
- **Old samples are missing.** Whoever begins now has none of the version before. The guide says how to collect them with the old program.
- **The level stays behind for long**, because a voter is gone. The news names it.
- **Two steps at once.** A program that understands only 2 and 3 cannot join a cluster with level 1. It is refused, and nothing breaks.

## 11. What building it has shown

- **An old flaw.** A node that was started again and led at once asked others for its slots before itself, and needed up to 11 seconds to get them back. Random courses with the new check for calm found it.
- **With real programs** (`checks/roll.py`): 12 replacements from 0.2.0 to today, back and forward again, with crashes. 4,800 payments arrived once, and of 1,369 fees none was lost. When shops paid the fee without waiting for the level, 262 of 3,239 were lost.
- **The next node could go** after 2.9 s, and 4.4 s at most, with a lease of 3 s.
- **Addresses.** The smaller name calls the greater one, at the address from the settings or from the page. So the address of a founder must stay the same. That matters with Kubernetes, and the guide says what to do.
- **Performance**, against 0.2.0 in alternating runs of `cluster_bench`. Messages by name in one program: 7.5 to 7.6 million per second, both the same. A question to another program: 0.09 ms, the same. While a node joins, no question waited longer than 23 ms, and 20 ms before. Messages to another program were 4% slower at first, because the compiler did not put a small function into its caller any more. That is repaired, and what is left is 2%, within the spread of the runs.
