# actor-projections Specification

## Purpose

Lets actors read the events of all persistent actors of a store in one order, and keep a state that follows from them, without missing an event or counting one twice.

## Requirements

### Requirement: One order for all events
If the application asks for a log, every event that is stored SHALL get a position in it, together with the event itself: either both are stored or neither. The order SHALL be the same for every reader and after every start. The events of one actor SHALL appear in the order in which that actor stored them. An event SHALL be in the log even if a whole state has taken its place for the recovery of its actor.

#### Scenario: Two readers
- **GIVEN** three actors that store events at the same time
- **WHEN** two readers read all of them, one now and one after the next start of the program
- **THEN** both get the same events in the same order

#### Scenario: Replaced by a whole state
- **GIVEN** an actor that stores its whole state after every few events
- **WHEN** a reader starts later
- **THEN** it gets every single event

#### Scenario: Off by default
- **WHEN** an application does not ask for a log
- **THEN** nothing more is stored than before

### Requirement: Nothing unsafe is shown
A reader SHALL only get events that are stored safely. An event that a reader has seen SHALL still be there after a crash, at the same position.

#### Scenario: A batch fails
- **GIVEN** a reader that waits for news
- **WHEN** storing an event fails, or its outcome is unknown
- **THEN** the reader does not get this event until the store has been opened again and shows it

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

### Requirement: The reader sets the pace
A reader SHALL only get as much as it has asked for. A slow reader, or one that has ended, SHALL NOT hold up the actors that store events, and what waits for it in memory SHALL be limited.

#### Scenario: A slow reader
- **GIVEN** a reader that needs a second for each event
- **WHEN** other actors store thousands of events
- **THEN** they are confirmed as fast as without the reader

### Requirement: Views
An actor SHALL be able to keep a state that follows from the events of the log. Its state and its position SHALL be stored together. After a restart, an end of the program or a crash, it SHALL have the state that results from applying every event of the log once, in order.

#### Scenario: Crash of a view
- **GIVEN** a view that adds up all payments
- **WHEN** the program is killed at any moment and starts again
- **THEN** the sum is that of all confirmed payments, each counted once

#### Scenario: A new view
- **GIVEN** a log that is kept from the beginning
- **WHEN** a later version of the application adds another view
- **THEN** it begins with the first event and catches up

#### Scenario: Read what is up to date
- **WHEN** a view is asked whether it has caught up
- **THEN** it says whether it has seen everything that was stored when it last heard from the journal

### Requirement: Effects outside
A reader SHALL be able to store its position after it has done something with an event. After a crash it SHALL go on after the last stored position, so an effect can happen again but is never left out. Each event SHALL come with its position and with the name and number under which its actor stored it, so that a receiver can recognise a repetition.

#### Scenario: Crash between effect and position
- **GIVEN** a reader that sends each event to another system
- **WHEN** the program crashes after sending and before the position is stored
- **THEN** after the next start the same event is sent again, with the same position

### Requirement: How long the log is kept
The application SHALL choose whether the log is kept for ever or until all readers that it names have stored a position behind it. What is not needed any more SHALL be removed while the program is running. A reader that asks for something that was removed SHALL be told, and SHALL NOT go on with a gap.

#### Scenario: Until everybody has read it
- **GIVEN** two named readers, one of which is far behind
- **WHEN** the other one goes on
- **THEN** nothing is removed that the slow one still needs
- **AND** once it has caught up, the space is used again

#### Scenario: Too late
- **WHEN** a reader starts at the beginning, but the beginning was removed
- **THEN** it fails with this reason

### Requirement: No silent gaps in the log
If a store has events that are not in its log, because the log was turned on later or was off in between, the application SHALL be told when the journal starts, and SHALL be able to decide that the log begins now.

#### Scenario: Turned on later
- **GIVEN** a store with events and without a log
- **WHEN** the application asks for a log
- **THEN** the journal fails with this reason, unless the application has said that the log may begin now

### Requirement: Forgetting
If an actor forgets everything under its name, the log SHALL say so at that position, so that views can do the same.

#### Scenario: A customer leaves
- **GIVEN** a view with a list of all customers
- **WHEN** one of them forgets everything
- **THEN** the view learns the name, and can take it from the list

### Requirement: Failures and shutdown
If the journal fails or does not answer, its readers SHALL be able to go on after it has started again, without a gap or a repetition in their state. If an event cannot be read, the reader SHALL be told the position. A shutdown SHALL NOT wait for readers to catch up.

#### Scenario: The journal starts again
- **GIVEN** a reader that waits for news
- **WHEN** the journal fails and is started again
- **THEN** the reader gets the next event without being started again itself

#### Scenario: Shutdown far behind
- **WHEN** the system shuts down while a view is reading a long history
- **THEN** the system returns, and the view goes on at the next start

### Requirement: Testing
Readers and views SHALL work in rehearsals and in every order, with a journal in memory.

#### Scenario: Every order
- **GIVEN** two accounts and a view that adds up their payments
- **WHEN** this is explored in every order, with a failure of the view or the journal at any point
- **THEN** it is proved that the view ends with the sum of all confirmed payments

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
