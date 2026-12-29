# actor-lifecycle Specification

## Purpose

Defines how an actor comes into being, how it ends and who learns about it, so that resources are released and no actor outlives its parent.

## Requirements

### Requirement: Spawn child actors
An actor SHALL be able to spawn children while it processes a message. The spawn SHALL return a reference that can be used immediately.

#### Scenario: Message right after spawn
- **WHEN** a parent spawns a child and sends it a message in the same step
- **THEN** the child receives its start notification first and then the message

### Requirement: Refused spawn returns the actor
A spawn that cannot succeed SHALL be refused with a reason and SHALL give the initial state back to the caller.

#### Scenario: Limit reached
- **GIVEN** a system at its maximum of live actors
- **WHEN** an actor spawns a child
- **THEN** the spawn is refused with "limit reached", and the caller gets the initial state back

#### Scenario: Spawn while stopping
- **WHEN** an actor that is stopping tries to spawn a child
- **THEN** the spawn is refused with "stopping", also when the system is at its limit

### Requirement: Start and stop notifications
Every actor SHALL be notified exactly once before its first message, once more after every restart, and exactly once after its last message, when all of its children have stopped. The stop notification SHALL also arrive after a failure.

#### Scenario: Release a resource
- **GIVEN** an actor that acquired a resource when it started
- **WHEN** the actor stops for any reason other than the end of the process
- **THEN** it receives the stop notification and can release the resource

#### Scenario: Stopped before it ran
- **WHEN** an actor is stopped before it has processed anything
- **THEN** it receives the start notification and then the stop notification

#### Scenario: Restart
- **WHEN** an actor fails, is restarted and later stops
- **THEN** it receives the start notification twice and the stop notification once

#### Scenario: Stopped while waiting for a restart
- **WHEN** an actor is stopped while it waits for its restart
- **THEN** it receives the stop notification without another start notification

### Requirement: The state is given back
When an actor ends or is restarted, its state SHALL be handed to the application exactly once, so that an actor can own resources that must be released.

#### Scenario: Actor owns a connection
- **GIVEN** an actor whose state owns an open connection
- **WHEN** the actor stops, fails or is shut down
- **THEN** the application receives the state together with the stop notification and closes the connection

#### Scenario: Forgotten release
- **WHEN** a program's stop handling neither releases nor hands on a resource that must be released
- **THEN** the program does not compile

#### Scenario: Restart with an owned resource
- **WHEN** an actor that owns a connection is restarted twice and then stops
- **THEN** the application receives each of its three states exactly once

### Requirement: Stop itself
An actor SHALL be able to stop itself as the result of processing a message. It SHALL process no further message.

#### Scenario: Messages left in the mailbox
- **GIVEN** an actor with two queued messages
- **WHEN** it stops itself while processing the first
- **THEN** the second is discarded and counted as discarded

### Requirement: Stop a child
A parent SHALL be able to stop its own children. The child SHALL finish the message it is processing. An actor SHALL NOT be able to stop an actor that is not its child.

#### Scenario: Stop a busy child
- **WHEN** a parent stops a child that is processing a message
- **THEN** the child completes that message, processes no other, and stops

#### Scenario: Stop a stranger
- **WHEN** an actor tries to stop an actor that is not its child
- **THEN** the request is refused and the other actor keeps running

#### Scenario: Stop a child that has already ended
- **WHEN** a parent stops a child that has already stopped
- **THEN** nothing happens

### Requirement: No actor outlives its parent
When an actor stops, or fails and does not go on, all of its descendants SHALL stop before it does or before it starts again.

#### Scenario: Three generations
- **GIVEN** a parent with a child and a grandchild
- **WHEN** the parent stops
- **THEN** the stop notifications arrive in the order grandchild, child, parent

### Requirement: A failure ends only the failing actor's subtree
When a handler fails with a typed reason and the application does not decide otherwise, that actor and its descendants SHALL stop. Its parent and siblings SHALL keep running unless the parent decides otherwise.

#### Scenario: One of two siblings fails
- **WHEN** one of two children fails
- **THEN** the other child still processes messages

#### Scenario: Failure while stopping
- **WHEN** an actor fails while it handles its stop notification
- **THEN** it still ends, and its parent learns of the failure

### Requirement: Defects end the process
A defect that the language does not let a program recover from, such as an index out of bounds, SHALL NOT be presented as an actor failure. The documentation SHALL say that it ends the whole process.

#### Scenario: Index out of bounds in a handler
- **WHEN** a handler reads past the end of a list
- **THEN** the process ends with the language's error report, and no parent is notified

### Requirement: Parent learns that a child ended
A parent SHALL be notified exactly once when a child has ended, with the child's identity and whether it stopped normally or failed, and why. A full mailbox SHALL NOT suppress this notification.

#### Scenario: Child fails while the parent's mailbox is full
- **GIVEN** a parent whose mailbox is full
- **WHEN** its child fails
- **THEN** the parent still receives the notification with the reason

#### Scenario: Relative order
- **WHEN** a child sends its parent a message and then stops
- **THEN** the parent receives both, in an order that is not guaranteed

#### Scenario: Child is restarted
- **WHEN** a child fails and is restarted
- **THEN** the parent is not notified
