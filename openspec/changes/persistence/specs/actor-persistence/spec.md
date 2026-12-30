# Actor Persistence

## Purpose

Lets the state of an actor survive its own failures, the end of the program and a crash of the machine, and guarantees that whatever it has confirmed is still true afterwards.

## ADDED Requirements

### Requirement: What was confirmed is stored
An actor SHALL be able to store events under a name. It SHALL be able to tie an effect, such as an answer, to everything that it has stored so far. The effect SHALL be released only when all of this is on the disk, exactly once, and in the order in which it was requested. If there is nothing left to store, it SHALL be released at once.

#### Scenario: An answer waits
- **GIVEN** an actor that stores an event and wants to confirm it
- **WHEN** the event is not on the disk yet
- **THEN** nobody has got the confirmation

#### Scenario: Reading must wait as well
- **GIVEN** an actor whose latest event is not on the disk yet
- **WHEN** somebody asks for its state, and the answer is tied like any other effect
- **THEN** the answer is given after that event is stored

#### Scenario: Work goes on
- **GIVEN** an actor that waits for the disk
- **WHEN** ten more messages arrive that each store an event
- **THEN** it processes all of them meanwhile, and their events are stored together

### Requirement: Recovery
A starting actor SHALL get back the state that results from all of its confirmed events, in their order, before it sees its first message. This SHALL be the same after a restart by supervision, a normal end of the program and a crash. Messages that arrive earlier SHALL wait in its mailbox.

#### Scenario: Next start of the program
- **GIVEN** an account with 5 that has stored a payment of 100
- **WHEN** the program ends and starts again
- **THEN** the account has 105

#### Scenario: Message during recovery
- **GIVEN** an actor with thousands of events that is just starting
- **WHEN** it gets a message
- **THEN** it processes the message with the complete state

#### Scenario: First start
- **WHEN** an actor starts under a name for which nothing is stored
- **THEN** it begins with its initial state

### Requirement: Crashes
If the program or the machine stops at any moment, every confirmed event SHALL be there afterwards. An event that was not confirmed SHALL be there completely or not at all, and events that were stored together SHALL share the same fate. No event SHALL be there unless all earlier ones of the same actor are.

#### Scenario: Cut off
- **GIVEN** a crash while events are being written, so that only a part of them has reached the disk
- **WHEN** the program starts again
- **THEN** every actor has all confirmed events, and nothing of the part that was cut off
- **AND** new events can be stored

#### Scenario: A crash during recovery
- **WHEN** the machine stops again while the program is starting after a crash
- **THEN** the next start still finds everything that was confirmed

### Requirement: Failures of the disk
If storing fails or its outcome is unknown, no effect tied to it SHALL be released. The actors concerned SHALL be told, and SHALL NOT go on with a state that may not be stored. The journal SHALL NOT take a later success as proof that an earlier failed write is on the disk. Supervision SHALL decide what follows.

#### Scenario: Full disk
- **GIVEN** a disk without space
- **WHEN** an actor stores an event
- **THEN** it is told that this has failed, and nothing is confirmed
- **AND** once there is space and the journal has been started again, it recovers what was confirmed and can store again

#### Scenario: No outcome in time
- **WHEN** the disk does not answer within the time limit
- **THEN** the actor fails, and learns from its recovery whether the event was stored

### Requirement: One owner for each name
If two living actors store under the same name, their events SHALL NOT get mixed. The one that does not know the latest event SHALL be refused and told so. A second program SHALL NOT be able to use a directory that is in use.

#### Scenario: The same name twice
- **GIVEN** two actors that have recovered under the same name
- **WHEN** both store an event
- **THEN** one succeeds, and the other one is refused

#### Scenario: Second program
- **WHEN** a second program opens the same directory
- **THEN** it is refused, and the first one is not disturbed

### Requirement: Whole states
An actor SHALL be able to store its whole state from time to time, which then takes the place of all its earlier events. Recovery SHALL begin with the latest whole state. An actor SHALL be able to forget everything under its name, and then begins as if nothing had ever been stored.

#### Scenario: Fast start
- **GIVEN** an actor with a million events that stores its whole state after every thousand
- **WHEN** it starts
- **THEN** it reads one whole state and at most a thousand events

#### Scenario: Forgotten
- **WHEN** an actor forgets everything, and the program crashes after this was confirmed
- **THEN** the next start under this name begins with the initial state, whatever was cleaned up before or after

### Requirement: Space comes back
What is not needed any more SHALL be removed while the program is running, without touching anything else and without stopping the actors for longer than one write. A crash during this SHALL NOT lose or bring back anything.

#### Scenario: A counter that never stops
- **GIVEN** an actor that stores events forever, and its whole state regularly
- **WHEN** it has written many times the size of its state
- **THEN** the files take a limited multiple of what is needed

#### Scenario: One that is rarely used
- **GIVEN** an actor whose only event is in the oldest file
- **WHEN** others fill many files
- **THEN** the oldest file is removed all the same, and the event is still there

### Requirement: Damage is noticed
If stored data was changed or removed from outside, or the disk returns something wrong, opening SHALL fail and say where. It SHALL NOT be mistaken for a write that was cut off, unless nothing that was stored later is left.

#### Scenario: A wrong byte
- **GIVEN** files with confirmed events
- **WHEN** a byte in the middle has changed
- **THEN** opening fails and names the file and the place

#### Scenario: A missing file
- **WHEN** one of the files in the middle is missing
- **THEN** opening fails

### Requirement: Events outlive the program that wrote them
Stored events SHALL still be readable after the application has added fields that may be missing, or new kinds of events. If an event cannot be read, the actor SHALL be told, and SHALL NOT start with a part of its state.

#### Scenario: A new field
- **GIVEN** events of an older version without a field that may be missing
- **WHEN** the new version starts
- **THEN** it recovers, and the field is missing

#### Scenario: Unreadable
- **WHEN** a stored event does not fit the type of the application
- **THEN** the actor fails with this reason before it sees a message

### Requirement: Shutdown
When the system shuts down, whatever has reached the journal before it stops SHALL be stored completely or not at all, and the directory SHALL be free for the next program after the system has returned. Effects that were not released SHALL be dropped.

#### Scenario: End in the middle
- **GIVEN** actors that are storing events
- **WHEN** the system shuts down
- **THEN** it returns, and the next start finds everything that was confirmed

### Requirement: Testing without a disk
Actors that store events SHALL be able to run in tests with a journal in memory, in rehearsals and in every order.

#### Scenario: Every order
- **GIVEN** an account with a journal in memory, and two payments
- **WHEN** it is explored in every order, with a failure of the account at any point
- **THEN** it is proved that every confirmed payment is in the final state
