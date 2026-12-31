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

The installer brings the latest version. Kvasir names the one it needs, and Blood then takes that one.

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

Kvasir becomes a folder in your own workspace. Blood wants all folders of a workspace inside of it, so add the repository as a Git submodule:

```sh
mkdir my-project && cd my-project && git init
git submodule add https://github.com/sisekipp/kvasir-blood kvasir
mkdir app
```

Name the packages that you use in `workspace.blood`:

```rust
Workspace {
    members: ["app", "kvasir/actor", "kvasir/testkit"]
    toolchain: "0.0.28"
}
```

And in `app/package.blood`, say that your program may use them:

```rust
Package {
    name: "app"
    entry: "app.main"
    deps: [Dep { name: "kvasir.actor", source: .Path { path: "../kvasir/actor" }, caps: [] }]
    test_deps: [Dep { name: "kvasir.testkit", source: .Path { path: "../kvasir/testkit" }, caps: [] }]
    caps: [.Scheduler, .Clock, .Stdio]
}
```

`caps` is what your program is allowed to do. Actors need threads (`.Scheduler`) and the time (`.Clock`), and `.Stdio` lets you print
something. A package with `caps: []` gets nothing by itself. It cannot open a file or a connection, and the compiler checks that.

Copy [`examples/seats.blood`](../../examples/seats.blood) to `app/main.blood`, and change its line `namespace kvasir.examples.seats` to `namespace app`. Then:

```sh
blood pkg lock     # writes down the exact versions of everything
blood check        # does it compile?
blood run app.main
```

```text
2 sold, 3 left
4 are too many, 3 left
3 sold, 0 left
```

That is [your first actor](first-actor.md).

> [!NOTE]
> `blood pkg add github:…` does not work for Kvasir yet. Its packages refer to each other by folder, and Blood 0.0.28 refuses that in a package it
> has downloaded.

## More packages

Every other package works the same way: one more folder in `members`, one more line in `deps`, and `blood pkg lock`. If it needs something from
outside, you allow it in its line and in your own `caps`.

| Package | Folder | Also needs these folders | `caps` in its line |
| --- | --- | --- | --- |
| `kvasir.stream` | `stream` | `actor` | `[]` |
| `kvasir.persist` | `persist` | `actor` | `[]` |
| `kvasir.persist.files` | `persist_files` | `persist` | `[.Fs]` |
| `kvasir.remote` | `remote` | `actor` | `[.Clock, .Net, .Random]` |
| `kvasir.delivery` | `delivery` | `actor` | `[.Clock]` |

Each [guide](index.md#the-packages) has the whole entry under "Add it", also for SQLite, PostgreSQL and the cluster.

## Update

```sh
git -C kvasir pull origin main
blood pkg lock && blood check && blood test
```

Read what has changed before you do that. As long as there is no version 1.0, a new version can break your program.
