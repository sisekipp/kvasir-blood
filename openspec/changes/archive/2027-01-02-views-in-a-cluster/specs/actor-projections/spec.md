# Spec Delta

## ADDED Requirements

### Requirement: One log for several programs
If several programs store in the same place, they SHALL be able to keep one log together. Everything that holds for the log of one program SHALL hold for it: one order for all readers, an event and its place in the log are stored together, and the events of an actor are in the order in which it stored them, also if the actor has moved to another program in between.

#### Scenario: Three programs
- **GIVEN** three programs whose actors store at the same time
- **WHEN** a reader in each of them reads the whole log
- **THEN** all three get the events of all programs, in the same order, each once

#### Scenario: An actor moves
- **WHEN** an actor stores events in one program, is replaced, and stores more in another one
- **THEN** the log has all events of the second program behind those of the first one

#### Scenario: Late events
- **GIVEN** a reader that has seen an event
- **WHEN** another program finishes storing at the same moment
- **THEN** its events get a place behind what the reader has seen, and never one before

#### Scenario: A frozen program
- **WHEN** a program stops for a minute in the middle of storing
- **THEN** the others go on storing, and readers go on reading

### Requirement: Hearing of events of other programs
A reader SHALL hear of events of its own program at once. It SHALL hear of events of other programs within a time that the application can choose, and a tenth of a second if it does not choose.

#### Scenario: From another program
- **GIVEN** a reader that has read everything
- **WHEN** another program stores an event
- **THEN** the reader gets it within the chosen time, without any message between the programs

### Requirement: All or none write the log
In a shared store the log SHALL belong to the store. Once one program has turned it on, all events of all programs SHALL be in it, also those of programs that were started without it. A program that cannot do that SHALL be refused, and SHALL NOT store events that are missing in the log.

#### Scenario: Turned on one after the other
- **GIVEN** three programs without a log
- **WHEN** one of them is replaced by one that asks for a log
- **THEN** from this moment on, the events of the other two are in the log as well

#### Scenario: A program that is too old
- **WHEN** a program with a version of Kvasir that does not know shared logs wants to store in a store with one
- **THEN** it cannot, and the log has no gap

#### Scenario: An old one is still there
- **WHEN** a program asks for a log while one of these old versions is running
- **THEN** it is told so, and the old one is not disturbed

### Requirement: Who needs the log
In a shared store the names of those who need the log SHALL be stored in the store. Starting a program SHALL only add names. A name SHALL only be removed if the application says so.

#### Scenario: A new view during an update
- **GIVEN** a program of today with one view, and a newer one with two
- **WHEN** both run side by side, and the second view has just begun
- **THEN** neither of them removes what the second view has not read

#### Scenario: A view that is gone
- **WHEN** the application says that a name is not needed any more
- **THEN** nobody waits for it, and the space is used again

### Requirement: Views with an owner
In a shared store, a view or a reader with a name SHALL belong to somebody, in the same way as an actor that stores. Whoever was replaced SHALL NOT be able to store a state or a position any more.

#### Scenario: Two at once
- **GIVEN** a view whose program is frozen, and that was started in another one
- **WHEN** the frozen one wakes up and wants to store its state
- **THEN** it is refused, and the state of the new one stays

## MODIFIED Requirements

### Requirement: Old and new without a gap
A reader SHALL get all events after the position with which it starts, first those that are stored already and then every new one, each exactly once in one life of the reader. It SHALL hear of a new event of its own program without asking the store regularly.

#### Scenario: Caught up
- **GIVEN** a reader that is reading a long history
- **WHEN** actors store new events meanwhile
- **THEN** it gets the history and then the new events, without a gap and without a repetition

#### Scenario: News
- **GIVEN** a reader that has read everything
- **WHEN** an event is stored by an actor of the same program
- **THEN** the reader gets it at once

#### Scenario: Start in the middle
- **WHEN** a reader starts with a position that it has kept
- **THEN** the first event it gets is the one after this position
