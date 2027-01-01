---
title: Install Kvasir
description: Install Blood, add Kvasir to a project, and run a first program.
section: Start here
order: 2
---

You need Blood 0.0.28, Git, and Linux or macOS. Blood lists [what else it needs](https://github.com/anomalyco/blood/tree/v0.0.28#get-started), which is
mainly Clang on Linux and the Xcode Command Line Tools on macOS.

## Install Blood

```sh
curl -fsSL https://blood-lang.org/install.sh | sh
export PATH="$HOME/.blood/bin:$PATH"
blood toolchain install 0.0.28
```

The installer brings the latest version, and the last line the one that Kvasir needs.

## Look around first

The quickest way to see something is the repository itself:

```sh
git clone https://github.com/sisekipp/kvasir-blood
cd kvasir-blood
blood run kvasir.examples.tickets.main
```

```text
1 sold, 1 happy, 2 unlucky
```

The first start takes a while, because Blood compiles everything once. [Several actors](several-actors.md) explains what happened here.

## Add it to your project

Each part of Kvasir is a package of its own. For your first program you need the one with the actors:

```sh
blood new office && cd office
blood toolchain use 0.0.28
blood pkg add github:sisekipp/kvasir-blood@v0.1.0 --path actor --name kvasir.actor --caps .Clock,.Scheduler
```

The second line makes sure that this project keeps its version of Blood. `--caps` is what the package may use at most. Actors need the time (`.Clock`) and threads (`.Scheduler`). They cannot open a file or a connection, and the
compiler checks that.

For your tests, add the part that [plays them in every order](testing-actors.md#every-order):

```sh
blood pkg add github:sisekipp/kvasir-blood@v0.1.0 --path testkit --name kvasir.testkit --caps .Clock,.Scheduler --test
```

Copy [`examples/seats.blood`](../../examples/seats.blood) to `main.blood`, and change its line `namespace kvasir.examples.seats` to `namespace office`. Then:

```sh
blood run
```

```text
2 sold, 3 left
4 are too many, 3 left
3 sold, 0 left
```

That is [your first actor](first-actor.md).

## More packages

| Package | Folder | For |
| --- | --- | --- |
| `kvasir.stream` | `stream` | [Many small things between actors](../../stream/README.md#add-it) |
| `kvasir.persist` and a store | `persist`, `persist_files`, … | [State that stays](../../persist/README.md#add-it) |
| `kvasir.remote` | `remote` | [Two programs](../../remote/README.md#add-it) |
| `kvasir.delivery` | `delivery` | [Messages that are kept](../../delivery/README.md#add-it) |
| `kvasir.cluster` | `cluster` | [Several programs as one](../../cluster/README.md#add-it) |
| `kvasir.insight` | `insight` | [See what the actors do](../../insight/README.md#add-it), from version 0.2.0 on |

The links lead to what you have to write into `package.blood` for each of them. Three rules:

- **Name every package that you use**, also if another one brings it along. All of them need the same version.
- **Run `blood pkg lock`** after you have changed `package.blood` by hand. It writes down the exact versions.
- **A store needs a `Grant`** as well, because it uses a package of Blood that opens files or connections. Without it, Blood says what is missing.

## Update

Put the new version into each line of `package.blood`, and then:

```sh
blood pkg lock && blood check && blood test
```

Read the [changelog](../../CHANGELOG.md) before. Until version 1.0, a new version can break your program.
