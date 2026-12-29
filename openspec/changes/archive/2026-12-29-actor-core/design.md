# Design

## Context

See `proposal.md` for motivation and the three specs for the guarantees. The code is in `actor/`, the measurements in `bench/`.

The decisions below were made with prototypes. Where building the real thing changed one, it says so under *Changed while building*.
This design was checked against **Blood 0.0.26** (`#9278c48e`) on Linux x86-64, using small throwaway programs that are not part of this change. The relevant documentation is [concurrency](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/concurrency.md), [effects](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/effects.md), [ownership](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/ownership.md), [language](https://github.com/anomalyco/blood/blob/HEAD/docs/guide/language.md), [`std/tasks.blood`](https://github.com/anomalyco/blood/blob/HEAD/std/tasks.blood) and [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify).

| Question | Result with 0.0.26 |
| --- | --- |
| Can every actor be a task that waits on its own channel? | Only up to a limit. With 254 threads available, 253 of 300 and 253 of 1,000 such tasks had started after 1.5 s. The rest did not run until others ended. |
| Can a few workers run many actors that are plain data? | Yes. Four workers ran 100,001 actors, almost all spawned by a running handler, in about 1.3 s including start-up. |
| Can a handler passed as a closure perform effects? | Yes. A handler wrote to stderr under its caller's `needs`. |
| Can one collection hold different actor or message types? | No. Blood has no trait objects ([Bloom's experiment](https://github.com/dl-alexandre/bloom/tree/HEAD/experiments/no_trait_objects), on 0.0.22), and stored functions cannot capture. |
| Can a worker catch whatever a generic handler `fails` with? | No, `check` refuses it. A handler that returns a `Result` works. |
| What does a trap in a task do? | It ends the process with exit code 101. |
| Does cancelling a scope wake a waiting receiver? | Yes. |
| Can messages and states be `linear`, so that the compiler refuses to lose them? | Yes. A refused message came back, queued ones went to a discard function, and the state went to a finish function. |
| Can limits be refined types? | Yes. `check` refuses a literal of 0 workers. |
| Can `verify` handle the stop protocol? | Yes, for a chain of three actors: 15 states, safe, and every stop of the root leads to the end. A planted mistake (parent ends early) was caught. |
| Can the worker loop run under the deterministic scheduler? | Yes. A test with two workers passed in the VM with eight different cases. |

The programs did not cover the implementation of subtree stops, child notifications or generations, or these parts working together.

## Goals / Non-Goals

**Goals:**

- Safe Blood only: no `Unsafe` and no FFI.
- A core that `ask-pattern`, `supervision` and `testkit` can extend without changing its guarantees.

**Non-Goals:**

- Matching the throughput of Pekko or Bloom. Benchmarks come later.
- Lock-free work stealing, dispatcher selection or pinning actors to threads.
- WebAssembly, where tasks run one after another.

## Decisions

### 1. One scope for the system, and the hierarchy is data

`run` opens a single scope, forks a fixed number of workers in it and returns when the root's tree has ended. That scope owns every actor. An actor is a record in the system's table: state, mailbox, parent, children and status. Workers take the next ready actor, run a few of its messages and put it back. "No actor outlives its parent" is enforced by the stop protocol in decision 6, not by nested scopes.

*Alternative: a scope and a task per actor.* This was the first idea, with each actor giving its children their own scope. It maps neatly onto structured concurrency, but every waiting actor holds a thread with a reserved 8 MiB stack, so a system stalls at roughly 250 actors.

*Different from Pekko:* a Pekko `ActorSystem` runs in the background until it is terminated. Here `run` blocks, and a caller that wants to do something else forks it in a scope of its own.

### 1a. Each worker has its own queue of ready actors

When a handler wakes another actor, that actor goes to the end of the running worker's own queue. One more queue takes actors that were woken from outside. Every 61st turn a worker looks at that one first, so that nothing starves there. A worker without work takes half of another worker's queue.

Measured on 4 virtual Xeon cores at 2.1 GHz with `--opt 3`; two further runs of the 4-worker cases differed by at most 20%:

| Messages per second | 1 worker | 4 workers |
| --- | --- | --- |
| Task and channel per actor, 100 pairs playing ping-pong | - | 0.7 million (whole pool) |
| Workers with one shared queue, 1,000 pairs | 6.4 million | 1.4 million |
| Workers with one queue each and fixed actors, 1,000 pairs | 6.3 million | 4.0 million |
| **Workers with a local queue first, 1,000 pairs** | **11.5 million** | **25 million** |
| Local queue first, 100 actors flooding a single one | 31 million | 9 million |

A single shared queue gets slower with every worker, so this is part of the design from the start and not a later optimisation. The last row is the known weak spot: one very busy actor does not get faster with more workers, because all senders meet at its lock.

Memory per actor, for 1 million actors with 16 bytes of state on the same machine. The Kvasir prototype's slot already has the planned fields for generation, parent, children and notifications:

| | Idle | After its first message |
| --- | --- | --- |
| Kvasir prototype, resident memory | 151 bytes (120-byte slot) | 216 bytes |
| Pekko 2.1.0, live heap | 742 bytes | 844 bytes |
| Akka 2.8.8, live heap | 750 bytes | 852 bytes |

Akka was only run for comparison. The Pekko and Akka rows are for class-based typed actors on Java 21 with compressed pointers; the Java heap needs extra room for the garbage collector on top. With 10 million actors the prototype took 123 bytes each when idle and 219 after a message. The growth after the first message is memory the allocator keeps.

The measured programs had no mailbox limit and did not use generations or a hierarchy, so the real implementation will be slower. Proposed targets on the same machine, checked with `blood bench`: at least 5 million messages per second with one worker and 15 million with four in the 1,000-pair case, and at most 200 bytes per idle actor with 16 bytes of state.

*Changed while building: stealing with a lock per queue, instead of overflow and handover.* The plan was that a worker hands work over when others wait. A worker whose handler blocks cannot do that, and the actors behind it would wait although other workers are free. So idle workers take work themselves. A lock per queue is enough, because each worker nearly always uses its own. An idle worker sleeps. A push wakes one only if nobody is already looking for work, and a worker that finds more than it needs wakes the next. While at least one worker runs, one of the sleeping ones looks around every millisecond, which bounds how long an actor can wait behind a handler that blocks.

`verify` explored this protocol with two workers and a thread outside (29,361 states) and found two mistakes in the first version, before any test did: a push could rely on a searching worker that then found something else and told nobody, and two workers could pass a wake-up back and forth forever. Both are fixed, and similar mistakes are planted in the tests to show that the model catches them.

The finished library, on the same machine with `--opt 3` (`blood build kvasir.bench.main --opt 3`):

| Messages per second | 1 worker | 2 workers | 4 workers |
| --- | --- | --- | --- |
| 1,000 pairs | 6.1 to 6.6 million | 12 to 13 million | 23 to 24 million |
| One pair | 6.6 million | 6.2 million | 6.2 million |
| 100 actors flooding a single one | 9.5 million | 3.9 million | 3.8 million |
| Spawn and stop, actors per second | 1.4 million | 0.56 million | 0.47 million |

| Memory per actor, 1 million with 16 bytes of state | Idle | After its first message |
| --- | --- | --- |
| Peak resident memory above an empty system | 157 to 175 bytes | 287 to 312 bytes |

All targets are met. Limits, generations and the hierarchy cost about half the throughput of the prototype with one worker and almost nothing with four. Two cases get slower with more workers: many senders to one actor, which meet at its lock, and one actor that starts very many short-lived children, which meet at the lock of their parent. Both are the first candidates for later work.

### 2. One actor type and one message type per system, with typed references on top

A system is generic over the application's state type `A`, message type `M` and failure type `F`. With several kinds of actors, `A` and `M` are enums. A `Ref<P>` accepts only the protocol `P` of its actor. A trait says how `P` becomes a message of the application:

```blood
enum Msg { Cart(CartMsg), Payment(PaymentMsg) }
impl kvasir.actor.Protocol<Msg> for CartMsg { fn wrap(move m: Self) -> Msg { .Cart(move m) } }
```

*Changed while building:* the plan was a `Ref<P, M>` that carries a function for the wrapping. Blood does not let a value with a stored function cross into another task, so such a reference could not be sent in a message. With the trait, a `Ref` is only an `Id`, 8 bytes, and the wrapping is chosen by the compiler.

The enum costs little. With one worker, 16 more message kinds made no measurable difference (84 ns per message), and growing the largest message from 16 to 256 bytes cost about 10 to 15% (92 to 100 ns). Memory matters more: every slot is as large as the largest state, so rare large states and messages belong in a `Box`. The documentation says so.

*Alternative: one system per actor type.* Fully typed, but actors of different kinds could not share a hierarchy. *Alternative: erase types with `Unsafe`.* Rejected, because it gives up the checks that make Blood attractive here.

*Different from Pekko:* a Pekko system is open, and a library can add its own actors. Here the application lists its kinds of actors. The wrapping is boilerplate that a later `@derive` could generate.

### 3. Three closures passed to `run`

- `handle` receives the actor's state, an event and a context, and returns `Result<Next, F>`, where `Next` is `Continue` or `Stop`.
- `finish` takes ownership of the state when the actor ends, and learns why it ended. It returns `Result<(), F>`, because releasing something can fail as well.
- `discard` takes ownership of each accepted message that is no longer processed.

The application matches on its state enum and calls ordinary functions. Because the closures are passed directly to a call, effects stay visible in the caller's `needs`, and tests can replace services as in any Blood code.

*Limit of Blood 0.0.26:* the closures run on several workers, so a service they use must be declared `shareable`. The compiler refuses others.

*Alternative: a trait with a `receive` method.* Blood keeps trait methods pure, as [blood-actor's README](https://github.com/logres-io/blood-actor#blood-actor-experimental) points out, so handlers could not perform I/O. *Alternative: a handler that `fails`.* The worker cannot catch an open failure row. Application functions can still use `fails`; the handler converts with `try`.

*Different from Pekko:* behaviour changes by changing the state, not by returning a new behaviour.

### 4. Events: messages and notifications in one handler

```blood
enum Event<M, F> { Started, Message(M), ChildEnded { child: Id, exit: Exit<F> } }
```

Notifications have their own queue and run before messages, so a full mailbox cannot hold them up. That queue is bounded by the number of children plus one. The stop notification is the call of `finish`. `ChildEnded` also reaches a parent that is stopping or has failed, so no failure of a child goes unnoticed. The two correspond to Pekko's signals `Terminated` and `PostStop`.

### 5. Bounded mailboxes, and refused messages come back

Mailboxes are bounded, with a default of 1,024 messages that `run`'s configuration can change. `tell` returns `Result<(), Refused<P>>`, which contains the original message. There is no waiting variant: if handlers waited for each other's mailboxes, all workers could block each other.

Messages and states must be `Portable` and `Storable`, but may be `linear` (`?Discard`). Kvasir's own code can then not lose one either, because the compiler refuses it. An application with ordinary messages passes a `discard` that does nothing.

*Different from Pekko:* mailboxes there are unbounded by default, and undeliverable messages go to dead letters. In Blood the sender still has a use for a value that was not taken, and ignoring the result is a visible choice.

### 6. Stopping happens in two phases

1. The actor becomes `Stopping`: sends and spawns are refused, its queue goes to `discard` and is counted, and its children are told to stop.
2. When the last child has ended, the state goes to `finish`, its slot is freed and its parent gets `ChildEnded`.

A failure takes the same path with a different `Exit`. Shutdown is a stop of the root. When the surrounding scope is cancelled, waiting workers wake up and the thread that called `run` completes the stop protocol before returning, since cancelled channels can no longer schedule it.

`run` only offers the shutdown from inside. `run_beside` also calls a closure in the caller's thread with a handle to the system, which can send to the root and shut the system down.

Checking concurrent calls on real threads with `Spec.linearizable` found two mistakes here. A spawn that was refused because its parent was stopping held a place for a moment, so another spawn could be told that the limit was reached; a spawn now checks its parent and takes the place in one step, and "stopping" is the answer when both reasons apply. And when two threads asked for a shutdown at once, the second call could return while the root still accepted messages.

### 6a. Prepared for supervision

A failed actor goes through one decision point after its children have ended and before its slot is freed. In this change the decision is always "stop". `supervision` adds "restart", which replaces the state and keeps the slot, the generation and the mailbox, so existing references stay valid as in Pekko.

This was measured too: 1 million restarts in 2 million messages lost no message. With one worker they cost about 3% throughput, with four about half when every second message failed, and nothing measurable when one in 1,000 failed.

| Kind of error | Who notices | What can continue |
| --- | --- | --- |
| Typed failure (`fails`) | Kvasir | Restart in place, other actors are not affected |
| Trap: index, overflow, division by zero, broken contract | Nobody inside the process | A second process can start the program again. This took about 1 ms for a tiny program, and all state in memory is lost |

A trap can often be turned into a typed failure: `get_cloned` instead of `v[i]`, `checked_div` instead of `/`. A test confirmed both. The documentation shows this for data from outside. A watcher process needs the right to start processes, so it would be a separate package and is left to `supervision`.

### 7. A fixed table with generations

`max_actors` slots are created at the start, each behind its own `Mutex`. An `Id` is a slot number and a generation. Freeing a slot increases its generation, so an old reference is recognised and refused. References are therefore plain copyable values. A worker takes the state out of the slot for its turn, so no lock is held while a handler runs.

*Alternative: reference-counted handles.* `Shared` is linear in Blood, so every copy of a reference would need an explicit release. *Alternative: a growing table.* It would need a lock around the whole table on every send.

### 8. Fairness by a message budget

A worker processes at most 16 messages of an actor per turn, then puts it at the end of the queue. The number is configurable.

### 9. Blood features this change uses

| Feature | Use |
| --- | --- |
| Ownership and `linear` types | Messages, states and refused sends (decisions 3 and 5) |
| Effects (`needs`, `provide`) | Handlers perform I/O under the caller's `needs`; tests replace services |
| Typed failures | `Result<Next, F>` and `Exit<F>` |
| Structured concurrency and cancellation | A scope for each worker, nested, because 0.0.26 cannot call a closure after a loop that forks; shutdown on cancellation |
| Refined types | Ranges for workers, `max_actors`, mailbox size and budget |
| Contracts (`requires`) | Internal rules, such as functions that must never be reached. Public misuse gets a typed refusal, because a broken contract ends the process |
| `@derive` | `Copy`, `Eq`, `Hash` and `Show` where they fit, and `verify.Statechart` for the lifecycle, so that the diagram in the documentation comes from the code |
| `@budget` | Tests that sending into a mailbox with reserved space does not allocate |
| Package capabilities | `caps: []`, so the package cannot open files or sockets itself |

Left out: `Unsafe` and FFI, because nothing here needs them. A `@derive` that generates message wrapping is planned for later. WebAssembly is a non-goal of this change.

### 10. What each kind of test is for

| Tool | What it checks |
| --- | --- |
| `Spec.explore` | Safety of the lifecycle and mailbox protocols in every reachable state |
| `Spec.liveness` | A stop request always leads to the end; an accepted message is eventually processed or discarded |
| `verify.breaks`, `assert_all_break` | Planted mistakes are caught, so a green model means something |
| `Spec.conform`, `Spec.refine` | The implementation follows the model step by step |
| `Spec.linearizable` | Concurrent calls of `tell`, `spawn` and stop behave as if they happened one after another |
| `verify.property`, `verify.compare` | Random actor trees and message sequences, and the mailbox against a simple reference |
| `ReachTracker` | Rare cases, such as "full" during a stop, really occur in the random tests |
| Seeded VM tests, `--fuzz`, `--replay` | Many interleavings, and failures that can be repeated exactly |
| Test layers such as `Clock.Test` and `Stdio.Capture` | Handlers with effects, without the real outside world |
| `checks/run.sh`, `checks/docs.py` | Programs that must not compile, a trap that ends the process, and documentation that shows real code |
| `--tsan`, `--asan`, `--release` | Real threads and optimised builds, which the VM does not cover |
| `blood bench`, `blood profile --heap-live` | Cost per message, and nothing left on the heap after a run |

`Spec.fold` for symmetric states is added only if the models become too large, because liveness cannot be proven on folded states. UI, SQL and network test tools do not apply.

## Risks / Trade-offs

- [A handler that blocks occupies a worker, and enough of them stall the system] → The documentation says so. The number of workers is configurable, and slow work belongs in the caller's own tasks, which report back through a reference.
- [A handler that blocks also holds up the actors in its worker's local queue] → Another worker takes them over within about a millisecond. A test covers this.
- [A trap in any handler ends the process, so Kvasir cannot offer Erlang-style "let it crash" for defects] → The specs state it, and `supervision` will only cover typed failures. Handlers should use checked operations on untrusted input.
- [The application-wide enums become unwieldy] → Accepted for now. To be reviewed with the first real example, before the API is called stable.
- [Linear types make signatures and small examples heavier] → The documentation starts with ordinary messages and shows linear ones second.
- [Models can drift away from the code] → Conformance tests tie both together and run with every `blood test`.
- [`max_actors` reserves memory up front] → Small default, measured in the tasks.
- [Blood changes incompatibly before 1.0] → Pin the toolchain version in the package and keep Blood syntax out of the specs.
- [Stopping, sending and spawning at the same time is easy to get wrong] → The protocol is model-checked before it is implemented, and deliberate mistakes must be caught.

## Open Questions

- Default values for the number of workers, `max_actors` and the message budget. They are configurable, so measurements can settle them later.
