# Design

Checked against Blood 0.0.28: [`std.crypto`](https://github.com/anomalyco/blood/tree/v0.0.28/std), [`std.sys.Dns`](https://github.com/anomalyco/blood/tree/v0.0.28/std) and [`pkg/tls`](https://github.com/anomalyco/blood/blob/v0.0.28/pkg/README.md).

## Context

The greeting of a link has three parts: the one who calls says something, the other one answers and proves the key, and the caller proves it as well. The proofs are HMAC-SHA256 over everything that was said before. Since 0.3, both sides say which version of the language they speak, and use the smaller one.

One thread does everything with sockets, for all links. It must never wait.

## Goals and non-goals

Goals: nobody on the network can read or change messages, no setting, no certificates, an update from 0.3 without a stop, less than 15 % fewer messages per second (measured: no difference that we can see). Non-goals are in the [proposal](proposal.md).

## Decisions

### 1. X25519 in the greeting, then ChaCha20-Poly1305

Both sides add a fresh X25519 key to their part of the greeting. The proofs cover it, because they cover everything. Then

```text
shared = X25519(my secret, your share)
root   = HKDF-Extract(salt: the key of the link, shared)
keys   = HKDF-Expand(root, "kvasir.remote.seal" + HMAC(key, label + both greetings), 64 bytes)
```

The first half is for what the caller sends, and the second one for the other direction. This is the same idea as [PSK with (EC)DHE in TLS 1.3](https://www.rfc-editor.org/rfc/rfc8446#section-2.2) and the `psk` patterns of [Noise](https://noiseprotocol.org/noise.html#pre-shared-symmetric-keys). To read a recorded connection, somebody needs one of the two secrets, and those are forgotten.

After that, everything goes in records: 4 bytes with the length, then the encrypted bytes and a tag of 16 bytes. The nonce is the number of the record, and is not sent. So a record that is changed, missing, repeated or moved does not open. Then the connection is closed, and the session goes on over the next one as after any other break.

- **Why not `pkg/tls`?** It wants certificates and has no shared keys (`UnsupportedPsk`). Somebody would have to make certificates, hand them out and replace them.
- **Why ChaCha20-Poly1305?** It needs 110 ns for 40 bytes and does 2.5 GB/s here. AES-256-GCM is twice as fast with help from the processor, and very slow without. A link writes many messages in one record, so the difference is hardly visible. One cipher means nothing to negotiate.
- **Why no switch to turn it off?** A switch that weakens a link gets used, and both sides would have to agree.

Blood says that its cryptography is unaudited. That stays true, and the guide goes on saying it.

### 2. Version 3 of the language

Whoever speaks 3 sends a share. If both speak 3, everything after the greeting is sealed, and a missing share breaks the connection. With an older program there is none. Somebody in between who removes the share or lowers the version changes what the proofs cover, and both sides refuse.

### 3. A hub does not seal

A `Hub` connects programs inside of one test, and nothing leaves the process. The tests in every order would only become slower. The sealing has tests over the simulated network.

### 4. Names are looked up in a thread of their own

`getaddrinfo` can wait for many seconds. So `serve` starts a second task for that. The network thread hands it the names, and gets addresses back in the same way as all its orders. Lines that want the same name at the same time share one answer.

There is no cache. The system and the name server have one, and another one would make a moved program harder to find.

If a name has several addresses, the thread tries one after the other, and waits a second for each.

*Alternatives:* looking up in `Cable.call` would block a worker of the actors. A DNS client of our own would not block, but would have to understand `/etc/hosts`, search domains and everything else that Kubernetes relies on.

*Cost:* when a program ends while a name server is silent, it waits for that answer. That takes as long as the system is set to, usually 5 to 10 seconds.

### 5. `Address` next to `SocketAddr`

`call` keeps taking a `SocketAddr`. `call_at` takes an `Address`, which is a number or a name with a port. The cluster reads its texts with `Address.parse`. Whoever waits still needs a number, such as `0.0.0.0:7700`.

### 6. The check starts its own Kubernetes

`checks/kube.py` starts [k3s](https://k3s.io) in Docker, loads the image of the market, applies the manifest from `examples/kubernetes`, and disturbs it. It is the same on a developer's machine and in CI. The manifest in the guide is the one that is checked.

## Measured

Two programs with two workers each, on the machine with 4 virtual cores that all our numbers come from. 0.3.0, and then this change:

| | 0.3.0 | Sealed |
| --- | --- | --- |
| One way, one lane, million messages per second | 1.87 | 1.86 |
| Two lanes | 2.16 | 2.18 |
| Four lanes | 2.86 | 2.83 |
| 1,000 questions at the same time, million per second | 0.68 | 0.68 |
| One question after the other | 92 µs | 98 µs |

A new connection needs about 0.1 ms more on each side, for two operations with X25519 and the keys.

## Restarts

The keys belong to a connection, and not to a session. A control or a lane that is started again makes a new connection, with new keys, and its session goes on as before.

## Blood features

Used: `shareable service` and layers for the network and for names, `std.sys.Dns.Memory` and `std.sim` in tests, `scope` and `fork`, `verify.property` and planted mistakes, test vectors. Left out: `std.os.ktls`, which would let the kernel encrypt, because it only knows TLS records and only works on Linux. `Secret` is left out as well, because states of actors are cloned and compared in tests. The type of our keys does not show them.

## Risks

- **A mistake in the protocol.** Reduced by well-known parts, by test vectors from a second implementation in Python, and by tests that change every single byte.
- **Weak keys.** Somebody who listens can guess a short key offline, as before. The guide asks for a long random one.
- **DNS that lies.** It can lead a link to the wrong place, but nobody there can prove the key.
