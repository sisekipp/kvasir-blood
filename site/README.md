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
| One seat is left | A box office from [`live/office.blood`](live/office.blood). The number that both change is only drawn, because Kvasir does not let you write that. |
| It fails, full, questions, a timer | The box office with supervision and a mailbox for three, questions with a time limit, and a seat with a timer |
| Streams | A source, a stage and a sink that pull |
| In every order | `every_order` of the testkit, with two or three buyers |
| Pull the plug | A box office that stores what it sells. Its journal is in the memory of the page. |
| Several programs | A drawing. A page cannot start a second program. |

If a browser has no WebAssembly, the texts and the code are still there. Whoever asks their system for less motion gets still pictures.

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
