# Proposal

## Why

Nobody can use Kvasir in a program of their own yet. It has no license, and `blood pkg add` refuses every package except the core, which then does not compile either. The tests did not notice, because inside this repository the packages find each other.

## What Changes

- Kvasir gets the Apache License 2.0, like Pekko.
- Every package can be added from GitHub, with a version.
- The guides say how, and a check does exactly what they say in a new project.
- A changelog, beginning with 0.1.0.

**Out of scope**

- A promise that the API stays the same. That needs a Blood with such a promise first.

## Capabilities

### New Capabilities

- `packages`: adding Kvasir to a program

### Modified Capabilities

None.

## Impact

- All `package.blood`: packages name each other without a path, and say which capabilities they need at most
- No code changes. Whoever has a copy of Kvasir in their workspace has to grant `.Clock` and `.Scheduler` to its packages
