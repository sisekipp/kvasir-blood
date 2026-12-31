# packages Specification

## Purpose

Lets anybody add Kvasir to their own project with the few lines of a guide, and grants no more than each package needs.

## Requirements

### Requirement: Adding Kvasir
Each package that a guide describes SHALL be usable from the public repository under the version that the guide names, with the compiler of that version. The lines in the guide SHALL be enough, without a copy of this repository.

#### Scenario: A new project
- **WHEN** somebody puts the lines of a guide into the `package.blood` of a new project and runs `blood pkg lock`
- **THEN** a program with an actor compiles and runs

### Requirement: Only what is needed
Each package SHALL name the capabilities that it can use at most. A package without a store SHALL NOT ask for files, and one that does not connect programs or databases SHALL NOT ask for the network.

#### Scenario: Actors alone
- **WHEN** a program only uses `kvasir.actor`
- **THEN** it grants a clock and threads, and neither files nor a network
