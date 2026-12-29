# actor-system Specification

## Purpose

Runs a tree of actors as one unit with a clear beginning and end, so that a program always knows when its actors are finished and never leaves one behind.

## Requirements

### Requirement: Run until the root actor has stopped
The system SHALL start with one root actor. Running the system SHALL block the caller until the root actor and all of its descendants have stopped.

#### Scenario: Root stops
- **GIVEN** a running system whose root has two children
- **WHEN** the root stops itself
- **THEN** both children stop, and the run returns after the root has finished stopping

#### Scenario: Idle system
- **WHEN** all mailboxes are empty and the root has not stopped
- **THEN** the system keeps running and waits for messages

### Requirement: Report how the run ended
The run SHALL return whether the root stopped normally, failed or was shut down, and for a failure its reason. It SHALL also return how many restarts there were.

#### Scenario: Root fails
- **WHEN** the root's handler fails with a reason
- **THEN** its descendants stop, and the run returns that reason

#### Scenario: Restarts are counted
- **WHEN** two actors are restarted three times in all and the root then stops
- **THEN** the run reports a normal stop and three restarts

### Requirement: Shut down on request
The system SHALL accept a shutdown request from inside and outside its actors. After the request each actor SHALL finish the message it is processing and process no further message.

#### Scenario: Shutdown with queued messages
- **GIVEN** an actor that is processing one message and has three more queued
- **WHEN** a shutdown is requested
- **THEN** the current message is completed, the three queued ones are handed to the application as discarded, and the run returns

#### Scenario: Repeated request
- **WHEN** a shutdown is requested twice
- **THEN** the second request has no further effect

#### Scenario: Requests at the same time
- **WHEN** several threads request a shutdown at the same time
- **THEN** the root accepts no message after any of these requests has returned

### Requirement: Shut down when the caller is cancelled
Cancelling the surrounding work SHALL have the same effect as a shutdown request, including the stop notification to every actor.

#### Scenario: Caller is cancelled
- **GIVEN** a system running inside work that has a time limit
- **WHEN** the time limit expires
- **THEN** every actor receives its stop notification before the cancelled work ends

### Requirement: More actors than threads
The number of live actors SHALL NOT be limited by the number of threads. An idle actor SHALL NOT occupy a thread.

#### Scenario: Many idle actors
- **WHEN** 10,000 actors are alive and idle on a system with four workers
- **THEN** a message to any one of them is still processed

### Requirement: Configured actor limit
The system SHALL have a configured maximum of live actors. The place of a stopped actor SHALL become available again.

#### Scenario: Reuse after stop
- **GIVEN** a system at its limit
- **WHEN** one actor has stopped and another is spawned
- **THEN** the spawn succeeds

### Requirement: Invalid limits are rejected
The system SHALL NOT start with a limit outside its documented range, such as zero workers.

#### Scenario: Zero workers
- **WHEN** a program configures a system with zero workers
- **THEN** it is rejected before any actor starts

### Requirement: Fair turns
An actor with a constantly filled mailbox SHALL NOT keep other actors from processing messages, provided that every handler returns.

#### Scenario: Busy neighbour
- **GIVEN** a system with one worker and an actor that keeps sending messages to itself
- **WHEN** another actor receives a message
- **THEN** that message is processed after a bounded number of the busy actor's messages
