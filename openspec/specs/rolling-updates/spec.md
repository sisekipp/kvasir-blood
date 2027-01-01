# rolling-updates Specification

## Purpose

Programs of a cluster are replaced one after the other while the rest goes on, also if the new ones store or send something that the old ones do not know. There is a way back until somebody decides otherwise.

## Requirements

### Requirement: Levels of a program
Each program SHALL be able to say which levels it understands, from an oldest to a newest one. A program that says nothing SHALL understand only the first level. This SHALL include programs with a version of Kvasir that does not know levels.

#### Scenario: Nothing said
- **GIVEN** a cluster whose programs say nothing about levels
- **WHEN** it is founded
- **THEN** its level is the first one, and it behaves as before

### Requirement: One level for the cluster
The cluster SHALL have one level that every member and every voter understands, also those voters that are away. It SHALL rise by itself as soon as all of them understand a higher one and none of them holds it back. It SHALL never fall, also if all programs are ended and started again.

#### Scenario: The last old node
- **GIVEN** three nodes, two of which understand level 2, and the third only level 1
- **WHEN** the third one is replaced by a program that understands level 2
- **THEN** the cluster has level 2 a moment later, without anybody having to do something

#### Scenario: A voter is away
- **GIVEN** a voter with the old program that has crashed, while all others understand level 2
- **WHEN** it stays away
- **THEN** the level does not rise until it is back with a new program, or is no voter any more

#### Scenario: A full stop
- **GIVEN** a cluster with level 2
- **WHEN** all of its programs are ended and started again
- **THEN** its level is still 2

### Requirement: Who can join
A program SHALL be refused as a member if the level of the cluster is not one of its own. It SHALL be told whether it is too old or too new, and which level the cluster has. A program that is too old SHALL not take part in decisions of the cluster either, not even with a version of Kvasir that does not know levels.

#### Scenario: Back to the old program too late
- **GIVEN** a cluster with level 2
- **WHEN** a program joins that only understands level 1
- **THEN** it is refused as too old, none of its actors start, and the others go on

#### Scenario: A version was left out
- **GIVEN** a cluster with level 1
- **WHEN** a program joins that understands only levels 2 and 3
- **THEN** it is refused as too new

### Requirement: Actors know the level
An actor of the cluster SHALL learn the level when it is started, and when it rises. A node that gets a slot SHALL know at least the level under which an earlier owner has written. So an actor SHALL never find something stored that is above its own level.

#### Scenario: A move at the same moment
- **GIVEN** an actor that writes something in the way of level 2 as soon as it learns of it
- **WHEN** its node crashes right after that and another one takes it over
- **THEN** the other node knows level 2 before it starts the actor

#### Scenario: Crowded
- **WHEN** the level rises while the mailbox of an actor is full
- **THEN** the actor learns it later, and no message is lost for that

### Requirement: A way back
A node SHALL be able to hold the level back. As long as one does, every program that understands the present level SHALL be able to join and to read everything that was stored, provided that programs write in the way of the level. The hold SHALL be released while the program runs.

#### Scenario: The new version is bad
- **GIVEN** a cluster whose nodes were all replaced, and which holds level 1
- **WHEN** they are replaced by the old program again
- **THEN** they join, and every actor goes on with what it had

#### Scenario: The new version is good
- **WHEN** the last node releases its hold
- **THEN** the level rises

### Requirement: When the next one can go
The cluster SHALL say when it is calm: all of its voters are present and have answered recently, every slot has its owner, and none is on its way. Each node SHALL report this for itself when it has joined and the cluster is calm.

#### Scenario: One after the other
- **GIVEN** three founders that are replaced one after the other, each when the one before has reported calm
- **WHEN** messages for all actors arrive meanwhile
- **THEN** the cluster has its majority all the time, and every message is answered

#### Scenario: A voter is missing
- **WHEN** a voter is away
- **THEN** no node reports calm

### Requirement: Check what was stored
A test SHALL be able to compare a type with samples that an earlier version has written. It SHALL name each sample that the type cannot read, or reads and writes back with less. For a value of today it SHALL say whether the earlier version would understand it and keep all of it.

#### Scenario: A field was renamed
- **GIVEN** a sample with the field `cents`
- **WHEN** it is compared with a type that calls this field `amount`
- **THEN** the check names the sample and the field

#### Scenario: A new field before its time
- **GIVEN** samples of level 1, and a value with a new field `fee` that is not empty
- **WHEN** the value is compared with the samples
- **THEN** the check says that the earlier version would lose `fee`

#### Scenario: A new field that is still empty
- **GIVEN** the same samples, and a value whose new field has its default
- **WHEN** it is compared with them
- **THEN** the check finds nothing wrong

### Requirement: Versions of Kvasir side by side
Two programs with neighbouring released versions of Kvasir SHALL be able to have a link and to belong to the same cluster. A version SHALL write something in a new way only if every receiver has said that it understands it, or if the version before could already read it.

#### Scenario: From the version before
- **GIVEN** a cluster whose programs use the last release of Kvasir
- **WHEN** they are replaced one after the other by programs with the next one, and back again
- **THEN** every payment of their shops has arrived exactly once

#### Scenario: An old node leads
- **GIVEN** a cluster with old and new nodes, led by an old one
- **WHEN** it changes something about the members
- **THEN** what the new nodes have said about their levels is kept
