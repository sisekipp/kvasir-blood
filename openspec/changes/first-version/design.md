# Design

## Context

A package that comes from somewhere else has to follow stricter rules in Blood than one in the same workspace. A trial in an empty project showed two problems:

- `external package dependencies must use locked names, not paths`: a package from elsewhere cannot point to its neighbour with `.Path`.
- `kvasir.actor` said `caps: []`. In a workspace that is fine, because effects come from the caller. A package from elsewhere may only name effects such as `std.sys.Clock` if it has the capability.

## Decisions

### 1. Neighbours by name

`Dep { name: "kvasir.actor" }` without a source. In the workspace, Blood finds the member. From elsewhere, it takes the package that the program itself has added. So a program lists each package of Kvasir that it needs, also those that it needs only through another one. All of them must have the same version.

### 2. The capabilities that are really needed

All packages get `.Clock` and `.Scheduler`. That does not open a file or a socket. Files and network stay with the packages that had them.

### 3. One version for all packages

A tag of the repository, `v0.1.0`, is the version of all packages. They are built and tested together.

### 4. A check instead of trust

`checks/use.py` takes every `package.blood` from the guides, puts it into a new project and compiles and runs a program with it. It uses the last commit instead of GitHub, so it finds a mistake before a version is published. In its first run it found that no guide allowed the program to print anything.

## Risks / Trade-offs

- [The guides name a version that exists only after the tag is set] → The tag follows directly after the merge.
