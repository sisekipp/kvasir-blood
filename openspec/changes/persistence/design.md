# Design

## Context

See `proposal.md` for the motivation. `kvasir.actor` has questions with exactly one outcome, restarts that keep the mailbox, and rehearsals. It has nothing that touches a disk.

Checked with three prototypes against **Blood 0.0.26** on Linux x86-64: a journal actor on a real disk, the file format on Blood's simulated disk with crashes, and an actor whose messages wait. The Blood documentation this relies on: [effects](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/effects.md), [ownership](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/ownership.md), [testing](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/testing.md), the [simulated disk](https://github.com/anomalyco/blood/blob/HEAD/std/sim/fs.blood) and [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify).

| Question | Result |
| --- | --- |
| How fast is it, if every event is on the disk before it is confirmed? | 650,000 to 800,000 events per second from 1,000 actors that each wait for every single one. They share about 180 writes |
| Does the format survive crashes? | Yes. 60,000 random courses of up to five lives with crashes, failed writes and cleaning lose nothing that was confirmed |
| Did that find something? | Yes. The first version of cleaning could lose an actor's state (decision 7) |
| Can messages wait without holding up the others? | Yes. All 169 tests of `kvasir.actor` still pass |

## The decisions that need a look

These can hardly be changed once somebody has data on a disk:

| | Recommended | Decision |
| --- | --- | --- |
| **Where is it stored?** | One journal for all actors, in files of our own, in a directory on the local disk | [4](#4-one-journal-in-files-of-our-own) |
| **What does an event look like?** | JSON inside a binary frame with a checksum | [5](#5-the-format) |
| **When is it safe?** | After `fsync`. Nothing is confirmed earlier, and there is no switch for "faster but unsafe" | [6](#6-writing-together) |
| **What happens after a failed `fsync`?** | The journal starts again, and never trusts the file it was writing | [6](#6-writing-together) |

## Goals / Non-Goals

**Goals:**

- Whatever left the actor is true after a crash.
- Many actors that store a little are fast, not only one that stores a lot.
- An ordinary actor becomes persistent with a few lines, and can still be explored in every order.

**Non-Goals:**

- Replacing a database. There are no queries, and everything about the names that are in use is in memory.

## Decisions

### 1. Events change the state, and the library owns it

```blood
@derive(std.Json, Copy, Eq, Hash, Show) struct Account { cents: u64 }
@derive(std.Json, Copy, Eq, Hash, Show) enum Entry { Paid { cents: u64 }, Taken { cents: u64 } }

impl kvasir.persist.Remembers<Entry> for Account {
    fn apply(mut a: Self, e: Entry) { match e { .Paid { cents } => a.cents += cents, .Taken { cents } => a.cents -= cents } }
}
```

The actor holds a `Saved<Account, Entry, X>` in its state. It is the third pair of hands beside `Outlet` and `Inlet` of [streams](../../../stream/README.md), and is used the same way:

| | |
| --- | --- |
| `Saved.new(name, journal, first, whole_after)` | Under this name, beginning with `first`. The whole state is stored after so many events |
| `state()` | Reads the state. Only `save` can change it |
| `save(e)` | Changes the state with `e` at once, and stores `e` |
| `when_saved(x)` | Keeps `x` until everything up to now is on the disk |
| `next_saved()` | The next `x` whose time has come |
| `forget()` | Forgets everything under this name |
| `heard(...)`, `flow(c)` | For outcomes of its questions, and at the end of every event. `flow` returns the answer of the handler, or why the actor cannot go on |

As the state can only be changed through an event, nobody can forget to store a change. The compiler sees to that.

*Alternative: only the latest state*, like Pekko's [durable state](https://pekko.apache.org/docs/pekko/1.0/typed/durable-state/persistence.html). With `whole_after` 1 that is a special case of the above, so it needs no API of its own.

### 2. The state is ahead, and what leaves the actor waits

```blood
.Message(.Pay { cents, reply }) => {
    a.saved.save(.Paid { cents })
    a.saved.when_saved(Receipt { reply, balance: a.saved.state().cents })
}
.Message(.Balance { reply }) => a.saved.when_saved(Receipt { reply, balance: a.saved.state().cents })
```

```blood
while a.saved.next_saved() is .Some(r) { let _ = c.answer(r.reply, Balance { cents: r.balance }) }
```

The state changes at once, and the next message sees it. What must not happen is that somebody outside learns of something that a crash could still undo. So answers and messages wait, and not the actor. `x` is a value of the application. That is why nothing is needed that Blood does not have: a closure that captures something cannot be kept.

*Different from Pekko:* there the actor waits. The [next command does not start](https://pekko.apache.org/docs/pekko/1.0/typed/durable-state/persistence.html) before the last event is stored, and `thenRun` gets a function. That is simpler to think about, but each actor then manages one event for each write to the disk: about 8,000 per second on the fast disk of the measurement, and a few hundred on a slow one. Whoever wants the simple order gets it: a handler that answers `.Await` (decision 3) after `save` hears nothing else before the event is stored.

*What this asks of the user:* reading has to wait as well, as in the second line above. An answer that is sent directly could tell of a payment that a crash undoes. The guide says it first, and the example has a scene in every order that finds it.

### 3. Messages wait during recovery

`kvasir.actor` gets a third answer for handlers:

```blood
pub enum Next { Continue, Stop, Await }
```

After `.Await` an actor gets no messages, until a handler answers `.Continue`. Outcomes of questions, ended actors and timers still arrive. The messages stay in the mailbox, so its limit holds, and whoever sends too much gets it back as always.

A `Saved` asks the journal for its events in `.Started`, answers `.Await`, and asks again until it has all of them.

*Alternative: keep the messages in the state*, like Pekko's [stash](https://pekko.apache.org/docs/pekko/current/typed/stash.html). Then the mailbox is always empty, and its limit does not limit anything. A second limit would need a second way to refuse, after the message was already accepted.

The outcomes lie in the mailbox like messages, with a note of their places. The prototype takes them out past the waiting messages. That only happens in the rare path of an actor with news, so ordinary messages are as fast as before. Questions became 10 to 25% slower in the prototype, because it takes the lock of the actor once more after each outcome. The real version must not: the rare path has that lock anyway, and only has to remember whether the actor was waiting.

### 4. One journal, in files of our own

The journal is an ordinary actor, started by the application like any other. All persistent actors send it their events. So supervision, watching and rehearsals work for it as well.

- **Why one for all?** Each `fsync` takes about 0.1 ms on the machine of the measurement and several ms on others, and only a few can run at once. If all actors share one file, they also share the `fsync`.
- **Why files of our own?** Blood has no database and no binding to one, and calling C is something Kvasir avoids. What is needed is small: append, read by name, clean up.
- **Why an actor and not a thread beside it?** Order, limits and failures are there already.

The journal occupies a worker while it waits for the disk. The others go on, because workers take over what waits behind a busy one. **A system with a persistent actor should have at least two workers.** With one, everything waits for the disk.

The open files are `linear` in Blood, so a state that owns them could not be compared, and not be explored in every order. So the directory is opened before the system starts, and closed after it has returned:

```blood
let shelf = kvasir.persist.Shelf.open("data")?
// ... kvasir.actor.run_supervised, whose handler gets `shelf` ...
shelf.close()
```

`open` takes a lock that a second program does not get. The compiler refuses a program that forgets `close`. The state of the journal itself is plain data: which name has what, and where. For tests there is a journal that has the data itself in its state.

*Alternative: one file for each actor.* Simple, and cleaning is trivial. But 1,000 actors then need 1,000 `fsync` instead of one.

*Alternative: SQLite* through C. Mature, and others can read the file. But it needs `Unsafe`, a C library on each machine, and cannot run on Blood's simulated disk, so exactly the part that matters most could not be tested as below. It can be added later as another journal.

*Different from Pekko:* there the storage is a plugin, usually a database. The [local ones](https://pekko.apache.org/docs/pekko/1.0/persistence-plugins.html) are deprecated or meant for tests.

### 5. The format

The directory has files with increasing numbers. Each begins with a magic number and the version of the format, followed by batches:

| Batch | |
| --- | --- |
| Checksum | 4 bytes, CRC-32C over everything that follows. Blood has it in `std.hash` |
| Length | 4 bytes |
| Number | 8 bytes. **Every batch has the next number, without gaps, across all files** |
| Records | Name of the actor, number of the event, kind (event, whole state, forgotten), content |

- **A batch is what was written together.** It is there completely or not at all.
- **The numbers tell a cut from damage.** After a crash, only the last batch can be incomplete. So a broken batch is a cut if nothing with a higher number follows, and damage otherwise. The next batch with the expected number may be in the next file.
- **The content is JSON**, from `std.Json`. It can be read without the program that wrote it, for example when something has gone wrong. Checked: a field with `Option` or a default value may be missing in old events, and unknown fields are skipped. New kinds of events are no problem. A checksum and JSON are read at about 40 million small events per second with one worker, so they are not what limits a start.

*Alternative: binary content.* Smaller, perhaps by half. But then each change of a type needs care, or the file needs a description of its types. JSON is the safer beginning, and the kind of a record leaves room for another one.

*Alternative: lines of text without frames.* Could be read with any editor. But a line that was cut off can look complete, and a changed digit is not noticed.

### 6. Writing together

The journal puts what arrives into the next batch. With the first piece it sends a mark to itself. The mark lands behind everything that is already in the mailbox, so all of that gets into the same batch. When the mark arrives, the batch is written, `fsync` is called, and everybody gets an answer. What arrives meanwhile is the next batch. So nobody waits for a timer, and batches grow with the load by themselves, as in streams.

A `Saved` has at most one question open at the journal. What is added meanwhile goes with the next one. The questions of `kvasir.actor` have exactly one outcome, also with full mailboxes. If the journal's mailbox is full, the question comes back and is tried again after a millisecond.

**If a write or `fsync` fails**, the journal tells everybody who waits, and fails as well. Its supervisor decides. A second `fsync` proves nothing: some systems [report a failure once](https://wiki.postgresql.org/wiki/Fsync_Errors) and then treat the lost data as written, and [the file still shows it](https://www.usenix.org/conference/atc20/presentation/rebello) until the next crash. So:

- **Nothing is appended to an old file.** Every start of the journal begins a new one.
- **The last batch is written once more** into the new file, before anybody gets an event. It is the only one that may just seem to be there. If it is there twice, it has the same number and counts once.

**An actor that was told of a failure fails**, because its state is ahead of the disk. It recovers, and then knows. The same holds if there was no answer in time.

**Each piece says which number comes before it.** If that is not the last one the journal knows, it is refused. This is all it takes against two actors with the same name, and against late messages of an actor that has been started again.

### 7. Whole states and cleaning

After `whole_after` events a `Saved` also sends its whole state. From then on, recovery needs nothing older.

The journal knows for each file how much of it is still needed. If less than half of all bytes is, it cleans the oldest file: what is still needed goes into the current batch as a copy, with its old numbers, and after the `fsync` the file is removed. The removal is made durable as well before the next file goes. It works in slices, at most as large as a batch, so nobody waits longer than for a write.

- **The oldest file goes first**, always. So the batches stay without gaps, and a rarely used actor cannot hold on to a file.
- **A crash in between is harmless.** Then a record is there twice, with the same number.
- **"Forgotten" has to be remembered.** If the record that something was forgotten were removed before the last event it covers, that event would come back to life. It may only go when nothing else is left under this name, *neither older nor newer*, and then the numbers begin again at 1.

The last point is from the prototype. The first version only looked for older events in other files. After forgetting, new events without a whole state then had no beginning any more, and an actor with a confirmed event started empty. Random courses with crashes found it.

*Alternative: compact into a new file and exchange them*, like [Bitcask](https://docs.riak.com/riak/kv/2.0.4/setup/planning/backend/bitcask/). That needs space for both at once, and a list of which files are valid.

### 8. What a restart means

- **The persistent actor.** `renew` throws the state away and begins with `Saved.new`. After a failure this is the point of it all: the new state comes from the disk and not from the memory of an actor that has just failed. Its mailbox stays, and waits until it has recovered. Effects that were not released are dropped. Whoever had asked gets no answer in time, which is true: it is not known.
- **The journal.** It reads the directory again, in `.Started`. Actors that send something meanwhile wait, as its mailbox stays. Those that were waiting have been told.
- **A crash of the program** is the same as both together.

An event that makes `apply` fail or trap would do so again at every start. The guide says that `apply` must only calculate. What can be refused has to be refused before `save`.

*Different from Pekko:* there a failure to store [stops the actor](https://pekko.apache.org/docs/pekko/current/typed/persistence.html), unless a restart with a delay is configured just for this. Here `decide` is asked as for any other failure.

### 9. Tests and Blood features

| Feature | Use |
| --- | --- |
| `verify`: `explore`, `liveness` | A model of the journal and two actors with the same or different names, with failures of each, a failed write and a full mailbox. A second one of files, cleaning, forgetting and crashes at any point |
| `breaks` | Planted mistakes: confirmed before `fsync`, no copy of the last batch, no `fsync` of the directory, a "forgotten" that goes too early, a file that goes before its copies are safe, a refused piece that is dropped, no check of the number before |
| `conform` | The journal against the first model, and the waiting messages against the model of questions |
| Simulated disk | `std.sim.SimDisk`: crashes that lose, keep or tear whatever was not made durable, failing writes, a full disk. `sim_fs_cut_sweep` stops at every single operation |
| `kvasir.testkit` | An account with a journal in memory in every order, with failures at any point |
| `verify.property`, `--fuzz` | Random courses of several lives, compared with a list. Random bytes changed in files, which must be noticed |
| `ReachTracker` | They must contain a cut batch, an event that was there without having been confirmed, a crash during cleaning and during recovery |
| Effects | Files are a service. `kvasir.persist` needs it and nobody else, and the tests replace it |
| `linear` | The open directory |
| `std.Json`, `std.hash.crc32c` | Content and checksum |
| `--tsan`, `--asan` | Many actors and a journal on real threads |

The simulated disk also has a limit: it can lose what was written before a failed `fsync` at once, or keep it visible until the crash. The tests need both, and the mistake "no copy of the last batch" is only noticed with the second.

Left out: `std.sys.uring`, because it only exists on Linux. `mmap`, because an error of the disk would then end the program. `Unsafe` and FFI.

### 10. Performance

The prototype on 4 virtual Xeon cores at 2.1 GHz. An `fsync` takes 0.11 ms there, which is fast. Small events of about 50 bytes with everything around them:

| Case | 2 workers | 4 |
| --- | --- | --- |
| 1 actor, waits for each event | 8,500/s | 7,300/s |
| 1 actor, 100 events at a time | 670,000/s | 720,000/s |
| 1,000 actors, each waits for each event | 650,000/s | 800,000/s |
| 1,000 actors, 10 events at a time | 4.4 million/s | 5.1 million/s |
| The same without `fsync` | 6.1 million/s | 6.7 million/s |

| Target | |
| --- | --- |
| 1,000 actors, each waits for each event, 4 workers | At least 500,000/s, all of them on the disk |
| 1 actor that does not wait | At least 500,000/s |
| Recovery | At least 5 million events per second for the scan of the directory. The prototype reads 40 million/s, checksum and JSON included, when the file is already in memory |
| Memory | At most 32 bytes in the journal for each event that is still needed, and nothing for others |
| Cleaning | While it is running, at least half of the events per second |
| Actors that do not use it | No measurable difference, neither for messages nor for questions |

## Risks / Trade-offs

- [An answer is sent directly, and not with `when_saved`] → The most likely mistake. The guide begins with it, and scenes with a failure at any point find it.
- [The whole directory is read at the start] → Cleaning limits it to about twice what is needed. If that becomes too slow, a list of contents for each finished file can be added without a new format.
- [Whoever has very many names pays with memory] → Measured and written into the guide. The next step would be an index on the disk.
- [A changed byte in the very last batch looks like a cut] → Nothing later is there to tell the difference. The copy that every start writes makes this short-lived, and the guide says it.
- [`fsync` lies on some hardware] → Nobody can notice that from a program. The guide says it.
- [A whole state is large] → It is written by the actor's worker, and limits how much fits into a batch. One record may have 16 MiB at most, and is refused beyond that before anything is stored.
- [An application changes its events so that old ones cannot be read] → The actor fails with this reason and does not start empty. The guide shows how to add fields, and says to keep a few old files as a test.

## Open Questions

None that block the work. The four decisions at the top are recommendations and wait for the review.
