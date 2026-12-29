# Spec Delta

## MODIFIED Requirements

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
