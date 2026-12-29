# actor-supervision Specification

## Purpose

Defines what can happen to an actor whose handler has failed, so that an application can recover from a lost resource without losing addresses, messages or resources.

## Requirements

### Requirement: The application decides after a failure
When the handler of a running actor fails with a typed reason, the application SHALL be asked what to do, with the actor's state, the reason and its recent failures. The answer SHALL be one of: stop, go on, restart now, or restart after a delay. Without such a decision the actor SHALL stop.

#### Scenario: Different kinds of actors
- **GIVEN** an application that restarts connections and stops everything else
- **WHEN** a connection and a request handler fail
- **THEN** the connection is restarted, and the request handler ends

#### Scenario: No supervision
- **WHEN** an actor fails in a system that was started without a decision
- **THEN** it ends, and its parent learns the reason

#### Scenario: The root fails
- **GIVEN** an application that restarts its root
- **WHEN** the root fails
- **THEN** the root is restarted, and the run goes on

### Requirement: Going on
An actor that goes on after a failure SHALL keep its state, its children and its queued messages. The message that failed SHALL NOT be processed again.

#### Scenario: Bad message
- **GIVEN** an actor with a failing message and another one behind it
- **WHEN** the decision is to go on
- **THEN** the second message is processed with the state as the first one left it

### Requirement: A restart keeps the address and the mailbox
A restarted actor SHALL be reachable through every reference that existed before. Messages that were queued when it failed, or accepted while it was restarting, SHALL be processed afterwards in their order. The message that failed SHALL NOT be processed again.

#### Scenario: Queued messages survive
- **GIVEN** an actor that fails on the first of three queued messages
- **WHEN** it is restarted
- **THEN** it processes the second and the third, in this order, and nothing is discarded

#### Scenario: Sending during the restart
- **WHEN** a message is sent to an actor that is restarting and whose mailbox has room
- **THEN** it is accepted and processed after the restart

#### Scenario: Mailbox fills up during the restart
- **WHEN** a message is sent to a restarting actor whose mailbox has reached its limit
- **THEN** the sender gets "full" together with the message

### Requirement: A restart begins with a fresh state
Before a restarted actor receives any notification or message, all of its previous children SHALL have ended. Then its old state SHALL be handed to the application exactly once, and the state it returns SHALL be the actor's new state.

#### Scenario: Actor owns a connection
- **GIVEN** an actor whose state owns an open connection
- **WHEN** it fails and is restarted
- **THEN** the application closes the old connection before the restarted actor opens a new one

#### Scenario: Children of the old state
- **GIVEN** an actor with two children, one of which has a child of its own
- **WHEN** the actor fails and is restarted
- **THEN** all three have ended before the restarted actor starts, and it is not notified about them

### Requirement: Restart after a delay
A restart SHALL be possible after a delay. A waiting actor SHALL NOT occupy a thread, SHALL NOT start before the delay has passed, and SHALL NOT need any other activity in the system in order to start.

#### Scenario: Everything else is idle
- **GIVEN** a system in which a restarting actor waits and no other actor has anything to do
- **WHEN** the delay has passed
- **THEN** the actor starts

#### Scenario: Many waiting actors
- **GIVEN** 10,000 actors waiting for their restart on a system with four workers
- **WHEN** a message is sent to another actor
- **THEN** that message is processed without waiting for the restarts

### Requirement: Giving up
The decision SHALL learn how many failures in a row the actor has had. The count SHALL start again after the actor has run without a failure for a configured time. A policy SHALL be provided that restarts with growing delays and stops the actor after a number of failures in a row.

#### Scenario: Resource stays away
- **GIVEN** a policy that allows three restarts, with delays of 100, 200 and 400 ms
- **WHEN** the actor fails every time it starts
- **THEN** it is restarted after 100, 200 and 400 ms, then ends, and its parent learns the last reason

#### Scenario: Occasional failure
- **GIVEN** the same policy
- **WHEN** the actor fails, then runs for longer than the configured time, and fails again
- **THEN** the second restart waits 100 ms again

### Requirement: Stopping wins over restarting
An actor that is asked to stop, or whose system shuts down or is cancelled, SHALL NOT be restarted, whether it fails afterwards or is already waiting. Its state SHALL be handed over as for any other ending.

#### Scenario: Shutdown during a delay
- **GIVEN** an actor that waits an hour for its restart
- **WHEN** the system is shut down
- **THEN** the actor ends at once, its queued messages are discarded, and the run returns

#### Scenario: Failure while stopping
- **WHEN** an actor fails while it is stopping
- **THEN** the application is not asked, and the actor ends

### Requirement: Passing a failure on
A parent that learns that a child has failed SHALL be able to fail with a reason of its own, so that the decision moves up one level.

#### Scenario: Child gives up
- **GIVEN** a parent that fails when its only child has failed, and a decision to restart the parent
- **WHEN** the child ends with a failure
- **THEN** the parent is restarted and can start a new child
