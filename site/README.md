# The website

<https://sisekipp.github.io/kvasir-blood/> is built from this folder and from the guides in the repository.

```sh
site/build.sh && python3 -m http.server -d site/dist
```

It needs Blood 0.0.28, `clang` and `wasm-ld`. Every change on `main` is published by [a workflow](../.github/workflows/site.yml), and a
pull request that breaks the website or a link in the guides fails there.

## The scenes are not a film

Kvasir itself runs in them. [`live`](live) is a program that uses Kvasir as any other program does. It is compiled to WebAssembly, and
the page presses its buttons and draws what it says.

| Scene | What runs |
| --- | --- |
| 25,000 batteries | [`live/fleet.blood`](live/fleet.blood): an actor for each battery, a hundred regions that supervise and add up, and a plant. They run in a worker of the browser. Small screens get 10,000. |
| They only talk by message | The same actors. The number is what the regions have counted in the last second, and a light leaves a battery when its message has arrived. Whoever touches a battery asks its region about it. At full speed the worker no longer waits between two seconds of the plant, for four seconds, and the page divides what has arrived by the time it took. That is one thread with the clock of the testkit, so it says nothing about the speed of a program. |
| Storm, silence, a region fails, the plant gives | Messages to the same actors, and one region that really fails and is started again. The homes, their charge and the storm are made up. |
| Three programs | A drawing. A page cannot start a second program. |
| Two report at once | The region from [`live/sum.blood`](live/sum.blood). The number that both change is only drawn, because Kvasir does not let you write that. |
| In every order | `every_order` of the testkit, with two or three homes |
| Pull the plug | A stored actor, [`live/given.blood`](live/given.blood). Its journal is in the memory of the page. |
| Give back, ask, notice silence, keep the pace | A mailbox for three, an ask with a time limit, a timer, and a stream that pulls |

The example is inspired by a public talk, [Tesla's Virtual Power Plant](https://www.infoq.com/presentations/tesla-energy-platform/), which
describes a system built with Akka. That system does not use Kvasir, and its makers have nothing to do with this project.

The film in the [README](../README.md) uses the same batteries. [`docs/film/grid.js`](../docs/film/grid.js) records this page picture by picture,
and [`docs/film/main.blood`](../docs/film/main.blood) adds the words, the other scenes and the sound. After a change of how the batteries look,
[`docs/film/render.sh`](../docs/film/render.sh) makes a new one.

If a browser has no WebAssembly or no WebGL, the texts and the code are still there. Whoever asks their system for less motion gets still pictures.

## What is where

- [`live`](live): the scenes in Blood, and their tests
- [`builder`](builder): makes the pages from Markdown, colours the code, draws the diagrams, and checks every link
- [`web`](web): the start page, the styles and what draws the scenes. No framework, and nothing is loaded from elsewhere.

The documentation is what is in [`docs/guide`](../docs/guide), if it is there, and the guides of the packages, such as
[`actor/README.md`](../actor/README.md). A page of `docs/guide` begins with its `title`, `description`, `section` and `order`:

```
---
title: Your first actor
description: Write an actor, send it a message, and get an answer.
section: Start here
order: 10
---
```

The fonts are Anton, Familjen Grotesk and JetBrains Mono, all under the [Open Font License](web/fonts).
