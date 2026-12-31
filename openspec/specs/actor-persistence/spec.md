# actor-persistence Specification

## Purpose

Lets the state of an actor survive its own failures, the end of the program and a crash of the machine, and guarantees that whatever it has confirmed is still true afterwards.

## Requirements

### Requirement: What was confirmed is stored
An actor SHALL be able to store events under a name. It SHALL be able to tie an effect, such as an answer, to everything that it has stored so far. The effect SHALL be released only when all of this is stored safely, exactly once, and in the order in which it was requested. If there is nothing left to store, it SHALL be released at once.

#### Scenario: An answer waits
- **GIVEN** an actor that stores an event and wants to confirm it
- **WHEN** the event is not stored yet
- **THEN** nobody has got the confirmation

#### Scenario: Reading must wait as well
- **GIVEN** an actor whose latest event is not stored yet
- **WHEN** somebody asks for its state, and the answer is tied like any other effect
- **THEN** the answer is given after that event is stored

#### Scenario: Work goes on
- **GIVEN** an actor that waits for the store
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

### Requirement: Failures of the store
If storing fails or its outcome is unknown, no effect tied to it SHALL be released. The actors concerned SHALL be told, and SHALL NOT go on with a state that may not be stored. A later success SHALL NOT count as proof that an earlier failed write is stored. Supervision SHALL decide what follows.

#### Scenario: Full disk
- **GIVEN** a disk without space
- **WHEN** an actor stores an event
- **THEN** it is told that this has failed, and nothing is confirmed
- **AND** once there is space and the journal has been started again, it recovers what was confirmed and can store again

#### Scenario: No outcome in time
- **WHEN** the store does not answer within the time limit
- **THEN** the actor fails, and learns from its recovery whether the event was stored

### Requirement: One owner for each name
If two living actors store under the same name, their events SHALL NOT get mixed. The one that does not know the latest event SHALL be refused and told so. A second program SHALL NOT be able to use a store that is in use, unless both have opened it for several programs.

#### Scenario: The same name twice
- **GIVEN** two actors that have recovered under the same name
- **WHEN** both store an event
- **THEN** one succeeds, and the other one is refused

#### Scenario: Second program
- **WHEN** a second program opens the same store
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
What is not needed any more SHALL be removed together with storing the whole state that replaces it, and its space SHALL be used again while the program is running. A crash during this SHALL NOT lose or bring back anything.

#### Scenario: A counter that never stops
- **GIVEN** an actor that stores events forever, and its whole state regularly
- **WHEN** it has written many times the size of its state
- **THEN** the store takes a limited multiple of what is needed

### Requirement: Damage is noticed
If a store in files was damaged from outside, or the disk returns something wrong, the store SHALL refuse to open or to read. Damaged data SHALL NOT reach an actor. If events of an actor are missing in the middle, it SHALL be told, whatever the store is.

#### Scenario: A wrong byte
- **GIVEN** files with confirmed events
- **WHEN** a byte in the middle has changed
- **THEN** opening the store or reading the event fails, and no actor starts with wrong data

#### Scenario: A missing file
- **WHEN** one of the files in the middle is missing
- **THEN** opening the store fails

#### Scenario: A gap
- **GIVEN** a database in which somebody has deleted one event by hand
- **WHEN** its actor recovers
- **THEN** the actor fails with this reason before it sees a message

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
When the system shuts down, whatever has reached the journal before it stops SHALL be stored completely or not at all, and the store SHALL be free for the next program after the system has returned. Effects that were not released SHALL be dropped.

#### Scenario: End in the middle
- **GIVEN** actors that are storing events
- **WHEN** the system shuts down
- **THEN** it returns, and the next start finds everything that was confirmed

### Requirement: The application chooses the store
The application SHALL choose where its data is stored when it starts, among files, SQLite, PostgreSQL and memory. Persistent actors SHALL NOT need to know the choice, and every guarantee of this specification SHALL hold for each choice, except that memory forgets everything at the end of the program. An application SHALL NOT need access to files or the network for stores that it does not use.

#### Scenario: Another store
- **GIVEN** an application that stores in files
- **WHEN** it is changed to use PostgreSQL
- **THEN** only the choice of the store changes, and its actors behave the same

#### Scenario: Lost connection
- **GIVEN** a database that becomes unreachable while events are being stored
- **WHEN** it can be reached again, and the journal has been started again
- **THEN** every confirmed event is there, and the actors know what became of the others

### Requirement: Stores of one's own
An application SHALL be able to supply a store of its own, and to check it with the same tests that the supplied ones pass.

#### Scenario: A store that promises too much
- **GIVEN** a store of the application that reports success before the data is safe
- **WHEN** it is checked with the supplied tests on a simulated disk
- **THEN** they fail and show a course in which a confirmed event is lost

### Requirement: Testing without a disk
Actors that store events SHALL be able to run in tests with a journal in memory, in rehearsals and in every order.

#### Scenario: Every order
- **GIVEN** an account with a journal in memory, and two payments
- **WHEN** it is explored in every order, with a failure of the account at any point
- **THEN** it is proved that every confirmed payment is in the final state

### Requirement: Several programs in one store
In a store that is open for several programs, each name SHALL belong to a group with a **term**. The store SHALL refuse every change of somebody whose term is older than the latest one that was claimed for this group, whatever clocks say, and SHALL tell which one that is. A change that is refused SHALL NOT hold up those of other groups.

#### Scenario: Several programs
- **GIVEN** two programs that have opened the same store for several programs
- **WHEN** each stores for the groups whose latest term it has claimed
- **THEN** both succeed, and neither has to wait for the other's groups

#### Scenario: Replaced
- **GIVEN** a program that has claimed a group with the term 3
- **WHEN** another one claims it with the term 4 and reads it, and the first one stores something after that
- **THEN** the first one is refused and told so, and its other groups are not touched

#### Scenario: One mixture of events
- **WHEN** events of a group that was lost and of one that is still owned are stored in the same step
- **THEN** those of the second one are stored

#### Scenario: A cluster that has forgotten its terms
- **GIVEN** a store that knows the term 57 for a group
- **WHEN** a cluster that was founded anew claims this group with the term 1
- **THEN** it is refused, learns the 57, and succeeds with a greater one, and nothing that was stored is lost
