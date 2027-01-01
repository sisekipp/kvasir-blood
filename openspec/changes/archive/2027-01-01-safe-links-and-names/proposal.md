# Proposal

## Why

Three things keep a cluster of Kvasir out of a normal data center today:

- **Everybody on the network can read along.** Both sides of a link prove that they know the same key, but the messages behind that go over the network as they are. Whoever can change the traffic can also change messages.
- **Addresses are numbers.** A founder must keep its IP address for ever. In Kubernetes a pod gets a new one at each start, so each founder needs a Service of its own.
- **We have only described Kubernetes, and never tried it.**

## What Changes

- Links encrypt everything behind the greeting. Nobody has to switch it on, and there is no switch to turn it off. Each connection has keys of its own, so whoever learns the key later cannot read what was recorded before.
- A program with Kvasir 0.3 still connects, without encryption, so that a cluster can be updated one node after the other. Nobody without the key can force that.
- An address can be a name, such as `market-0.market:7700`. It is looked up again for each new connection, so the other program can move.
- The market example runs in Kubernetes, with an image and a manifest. A check starts a small real Kubernetes, kills pods and replaces all of them while payments go on, and runs for each change in CI.

**Out of scope**

- **Certificates.** Everybody in a cluster trusts everybody, and one shared key says who belongs there.
- **Changing the key of a running cluster.** It still needs a full stop.
- **Hiding who talks to whom.** The names of the programs, the sizes and the times stay visible.
- **Finding the founders by itself.** They are still listed in the settings, now by name.
- **New keys within a connection.** A connection keeps its keys until it ends.
- **An operator or a Helm chart.**

**In Pekko**

Pekko encrypts with [TLS and certificates](https://pekko.apache.org/docs/pekko/current/remote-security.html), which have to be made and replaced. It is off at first, and is an alternative to plain TCP. Names are normal there, and [Pekko Management](https://pekko.apache.org/docs/pekko-management/current/bootstrap/kubernetes-api.html) finds the members through the API of Kubernetes. We keep a fixed list of founders, because it says what a majority is.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `actor-remoting`: what goes over a link is encrypted, and the other side can have a name as its address
- `actor-cluster`: members can move to another address and keep their name

## Impact

- `remote`: the greeting has one more field, and the language between links gets version 3. `serve` needs `std.sys.Dns` and `std.tasks.Tasks` as well, so programs name them in `needs`
- `cluster`: `at` and `founders` take names
- `examples/market`: takes its addresses and its key from variables, and says when it is ready
- `checks/kube.py`: new, also in CI. `checks/roll.py` uses 0.3.0 as the last release
- Messages cost a little more time, which we measure
