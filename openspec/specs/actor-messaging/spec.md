# actor-messaging Specification

## Purpose

Defines how actors exchange messages and what a sender can rely on: the types that are accepted, what happens to a message that cannot be delivered, and the order of arrival.

## Requirements

### Requirement: Typed references
A reference SHALL accept only the message type of its actor's protocol. A message of another type SHALL be rejected at compile time.

#### Scenario: Wrong message type
- **WHEN** a program sends an actor a message that is not part of its protocol
- **THEN** the program does not compile

### Requirement: References can be shared
A reference SHALL be freely copyable, SHALL be usable from inside and outside the system's actors, and SHALL be allowed inside messages. Holding one SHALL NOT keep an actor alive.

#### Scenario: Reference in a message
- **GIVEN** an actor A that knows B, and an actor C that does not
- **WHEN** A sends C a message that contains B's reference
- **THEN** C can send messages to B

### Requirement: Sending never waits
Sending SHALL NOT wait for the recipient to process the message or for space in its mailbox.

#### Scenario: Recipient is busy
- **WHEN** an actor sends to a recipient that is processing a long-running message
- **THEN** the send returns before the recipient has finished

### Requirement: Refused messages come back
A send that cannot be accepted SHALL be refused with a reason, "full" or "stopped", and SHALL return the message to the sender.

#### Scenario: Mailbox full
- **GIVEN** a recipient whose mailbox has reached its limit
- **WHEN** a message is sent to it
- **THEN** the sender gets "full" together with the message, and the queued messages are unchanged

#### Scenario: Recipient has stopped
- **WHEN** a message is sent to an actor that is stopping or has stopped
- **THEN** the sender gets "stopped" together with the message

#### Scenario: Place was reused
- **GIVEN** a reference to a stopped actor whose place a new actor has taken
- **WHEN** a message is sent through the old reference
- **THEN** the sender gets "stopped", and the new actor receives nothing

### Requirement: Accepted messages are processed at most once
An accepted message SHALL be processed at most once. It SHALL be discarded only if its recipient ends before reaching it.

#### Scenario: Recipient keeps running
- **WHEN** a message is accepted and the recipient neither stops nor fails
- **THEN** the message is processed exactly once

#### Scenario: Recipient fails first
- **GIVEN** a recipient with three queued messages
- **WHEN** it fails on the first
- **THEN** the other two are not processed

#### Scenario: Recipient is restarted
- **GIVEN** a recipient with three queued messages
- **WHEN** it fails on the first and is restarted
- **THEN** the other two are processed once each, and the first is not processed again

### Requirement: Discarded messages are handed over
Every discarded message SHALL be handed to the application exactly once, and the run's result SHALL state how many there were. This SHALL also hold for messages that the language does not allow a program to drop.

#### Scenario: Message that owns a resource
- **GIVEN** a stopped actor whose mailbox still held a message that owns an open file
- **WHEN** the message is discarded
- **THEN** the application receives it and can close the file

### Requirement: Order between two actors
Messages that one sender sends directly to one recipient SHALL be processed in the order in which they were accepted. No order SHALL be guaranteed between different senders.

#### Scenario: Two senders
- **WHEN** A sends 1, 2, 3 and B sends 4, 5, 6 to the same recipient
- **THEN** 1 comes before 2 before 3, and 4 before 5 before 6, while the two series may interleave

### Requirement: One message at a time
An actor SHALL process at most one message or notification at a time, and each step SHALL see all changes that earlier steps made to the actor's state.

#### Scenario: Concurrent senders
- **GIVEN** an actor that counts its messages, on a system with several workers
- **WHEN** many senders send it 1,000 accepted messages in total
- **THEN** its count is exactly 1,000

### Requirement: Knowing whether more waits
While an actor handles something, it SHALL be able to ask whether more messages wait in its mailbox. If its mailbox is empty, the answer SHALL be no. The answer is a hint for doing work in batches, and a message that arrives later SHALL still start the actor again.

#### Scenario: The last one
- **WHEN** three messages wait and the actor handles them one after the other
- **THEN** the answer is yes, yes and no

#### Scenario: One more afterwards
- **WHEN** the answer was no, and another message arrives after that
- **THEN** the actor is started for it as usual
