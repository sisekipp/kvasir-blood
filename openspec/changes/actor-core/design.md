# Design

## Context

See `proposal.md` for motivation and the three specs for the guarantees. The repository has no Blood code yet.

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
| Can the worker loop run under the deterministic scheduler? | Yes. A test with two workers passed in the VM with eight different cases. |

The programs did not cover stopping of subtrees, child notifications, bounded mailboxes or generations.

## Goals / Non-Goals

**Goals:**

- Safe Blood only: no `Unsafe` and no FFI.
- A core that `ask-pattern`, `supervision` and `testkit` can extend without changing its guarantees.

**Non-Goals:**

- Matching the throughput of Pekko or Bloom. Benchmarks come later.
- Work stealing, dispatcher selection or pinning actors to threads.
- WebAssembly, where tasks run one after another.

## Decisions

### 1. One scope for the system, and the hierarchy is data

`run` opens a single scope, forks a fixed number of workers in it and returns when the root's tree has ended. That scope owns every actor. An actor is a record in the system's table: state, mailbox, parent, children and status. Workers take the next ready actor, run a few of its messages and put it back. "No actor outlives its parent" is enforced by the stop protocol in decision 6, not by nested scopes.

*Alternative: a scope and a task per actor.* This was the first idea, with each actor giving its children their own scope. It maps neatly onto structured concurrency, but every waiting actor holds a thread with a reserved 8 MiB stack, so a system stalls at roughly 250 actors.

*Different from Pekko:* a Pekko `ActorSystem` runs in the background until it is terminated. Here `run` blocks, and a caller that wants to do something else forks it in a scope of its own.

### 2. One actor type and one message type per system, with typed references on top

A system is generic over the application's state type `A`, message type `M` and failure type `F`. With several kinds of actors, `A` and `M` are enums. A `Ref<P, M>` accepts only the protocol `P` of its actor and carries a non-capturing function that wraps `P` into `M`:

```blood
enum Msg { Cart(CartMsg), Payment(PaymentMsg) }
```

*Alternative: one system per actor type.* Fully typed, but actors of different kinds could not share a hierarchy. *Alternative: erase types with `Unsafe`.* Rejected, because it gives up the checks that make Blood attractive here.

*Different from Pekko:* a Pekko system is open, and a library can add its own actors. Here the application lists its kinds of actors. The wrapping is boilerplate that a later `@derive` could generate.

### 3. The handler is a closure passed to `run`

`run` takes one handler that receives the actor's state, an event and a context, and returns `Result<Next, F>`, where `Next` is `Continue` or `Stop`. The application matches on its state enum and calls ordinary functions. Because the closure is passed directly to a call, effects stay visible in the caller's `needs`, and tests can replace services as in any Blood code.

*Alternative: a trait with a `receive` method.* Blood keeps trait methods pure, as [blood-actor's README](https://github.com/logres-io/blood-actor#blood-actor-experimental) points out, so handlers could not perform I/O. *Alternative: a handler that `fails`.* The worker cannot catch an open failure row. Application functions can still use `fails`; the handler converts with `try`.

*Different from Pekko:* behaviour changes by changing the state, not by returning a new behaviour.

### 4. Events: messages and notifications in one handler

```blood
enum Event<M, F> { Started, Message(M), ChildEnded { child: Id, exit: Exit<F> }, Stopping }
```

Notifications have their own queue and run before messages, so a full mailbox cannot hold them up. That queue is bounded by the number of children plus two. These correspond to Pekko's signals `Terminated` and `PostStop`.

### 5. Bounded mailboxes, and refused messages come back

Mailboxes are bounded, with a default of 1,024 messages that `run`'s configuration can change. `tell` returns `Result<(), Refused<P>>`, which contains the original message. There is no waiting variant: if handlers waited for each other's mailboxes, all workers could block each other.

Messages must be `Portable`, `Storable` and discardable, because stopping an actor discards its queue. Linear messages are left for a later change.

*Different from Pekko:* mailboxes there are unbounded by default, and undeliverable messages go to dead letters. In Blood the sender still has a use for a value that was not taken, and ignoring the result is a visible choice.

### 6. Stopping happens in two phases

1. The actor becomes `Stopping`: sends and spawns are refused, its queue is discarded and counted, and its children are told to stop.
2. When the last child has ended, the actor handles `Stopping`, its slot is freed and its parent gets `ChildEnded`.

A failure takes the same path with a different `Exit`. Shutdown is a stop of the root. When the surrounding scope is cancelled, waiting workers wake up and the thread that called `run` completes the stop protocol before returning, since cancelled channels can no longer schedule it.

### 7. A fixed table with generations

`max_actors` slots are created at the start, each behind its own `Mutex`. An `Id` is a slot number and a generation. Freeing a slot increases its generation, so an old reference is recognised and refused. References are therefore plain copyable values. A worker takes the state out of the slot for its turn, so no lock is held while a handler runs.

*Alternative: reference-counted handles.* `Shared` is linear in Blood, so every copy of a reference would need an explicit release. *Alternative: a growing table.* It would need a lock around the whole table on every send.

### 8. Fairness by a message budget

A worker processes at most 16 messages of an actor per turn, then puts it at the end of the queue. The number is configurable.

## Risks / Trade-offs

- [A handler that blocks occupies a worker, and enough of them stall the system] → The documentation says so. The number of workers is configurable, and slow work belongs in the caller's own tasks, which report back through a reference.
- [A trap in any handler ends the process, so Kvasir cannot offer Erlang-style "let it crash" for defects] → The specs state it, and `supervision` will only cover typed failures. Handlers should use checked operations on untrusted input.
- [The application-wide enums become unwieldy] → Accepted for now. To be reviewed with the first real example, before the API is called stable.
- [`max_actors` reserves memory up front] → Small default, measured in the tasks.
- [Blood changes incompatibly before 1.0] → Pin the toolchain version in the package and keep Blood syntax out of the specs.
- [Stopping, sending and spawning at the same time is easy to get wrong] → The protocol is model-checked before it is implemented, and deliberate mistakes must be caught.

## Open Questions

- Default values for the number of workers, `max_actors` and the message budget. They are configurable, so measurements can settle them later.
