# actor-sharding Specification

## Purpose

Lets an application reach an actor by its name wherever it lives in a cluster, starts it when it is needed, moves it when the cluster changes, and says exactly what holds for its state and for messages meanwhile.

## Requirements

### Requirement: Found by name
A message SHALL be sent to a kind and a name, such as account 4711, from every node in the same way and without knowing where the actor is. If it does not run, it SHALL be started. The application SHALL decide how, and SHALL be able to refuse a name.

#### Scenario: The first message
- **GIVEN** an account that does not run anywhere
- **WHEN** a message for it is sent from any node
- **THEN** it is started on the node that owns its slot, and gets the message

#### Scenario: Nobody of that name
- **WHEN** a message goes to a name that the application refuses, or to a kind that the owner does not know
- **THEN** it comes back to the sender with this reason

### Requirement: Never two at a time
At any time, at most one actor with this kind and name SHALL work in the cluster, as long as no program stands still for longer than its lease without noticing it. Before an actor is started on another node, the one before SHALL have ended, or its node SHALL have lost its lease.

#### Scenario: Moving
- **WHEN** a slot moves to another node while messages arrive for its actors
- **THEN** no actor of it runs on both nodes at any moment

### Requirement: Never two that store
A stored actor SHALL NOT be able to store anything after another node has taken over its slot, whatever has happened to its program and to any clock. What it had not stored by then SHALL NOT be confirmed by it. The new owner SHALL begin with everything that was ever confirmed.

#### Scenario: Frozen and awake again
- **GIVEN** a node that stands still in the middle of a payment for longer than its lease, and whose accounts live on another node now
- **WHEN** it goes on and wants to store the payment
- **THEN** the store refuses that, nobody gets a confirmation, and the account on the other node has everything that was confirmed

#### Scenario: A late write
- **WHEN** a write of the old owner reaches the store only after the new one has read the state
- **THEN** it is refused as a whole

### Requirement: Moving
When a slot has to move from a living node, its actors SHALL be asked to end after everything that they have received before. An actor SHALL be able to finish what it has begun, and to wait until it is stored. After a time limit it SHALL be ended all the same. Messages that arrive meanwhile SHALL be passed on to the new owner and not be lost, up to a limit.

#### Scenario: Messages during a move
- **GIVEN** an account that gets payments all the time
- **WHEN** its slot moves to another node
- **THEN** each payment is processed, or comes back with a reason

#### Scenario: Somebody does not want to end
- **WHEN** an actor does not end within the time limit
- **THEN** it is ended, and the slot moves

### Requirement: What holds for messages
A message that is just told SHALL arrive once at most. Between one sender and one actor the order SHALL hold as long as the actor does not move. A question SHALL have exactly one outcome. If it was certainly not processed because the actor was moving, the outcome SHALL say so.

#### Scenario: A question to somebody who is moving
- **WHEN** a question arrives at the old place after the actor has ended there
- **THEN** the asker learns at once that it was not processed, or gets the answer from the new place

### Requirement: Reliable delivery in the cluster
Reliable delivery SHALL work with an actor of the cluster in the same way as with any other one. If both sides store, each message SHALL have its effect exactly once, through any number of moves and failures.

#### Scenario: Payments while nodes are killed
- **GIVEN** a shop and accounts that both store, and reliable delivery between them
- **WHEN** nodes are killed, frozen and replaced again and again
- **THEN** in the end the accounts have exactly what the shop has paid

### Requirement: Limits for waiting messages
Messages for a slot that has no owner at the moment SHALL wait on the node of the sender, up to a limit for their number and their time. Beyond that they SHALL come back.

#### Scenario: Nobody takes over
- **GIVEN** a slot whose owner was killed
- **WHEN** more messages arrive than may wait
- **THEN** the others come back at once, and those that wait arrive when there is a new owner

### Requirement: Putting to rest
An actor that has not received anything for a time that the application chooses SHALL be put to rest, and take no memory after that. It SHALL be started again by the next message. No message SHALL get lost because it arrives while the actor is ending.

#### Scenario: A message in the wrong moment
- **WHEN** a message arrives after an actor was asked to rest and before it has ended
- **THEN** the actor is started again and gets it

#### Scenario: A million accounts
- **GIVEN** a million accounts that are stored, a thousand of which are in use
- **WHEN** the others have not received anything for a while
- **THEN** only about a thousand take memory

### Requirement: Always there
The application SHALL be able to name actors that run without a message. Each SHALL run exactly once in the cluster, under the same conditions as every other one, and SHALL be started again elsewhere when its node fails.

#### Scenario: The one that writes the invoices
- **GIVEN** an actor that shall always be there
- **WHEN** its node is killed
- **THEN** it runs on another one when the lease has ended, without a message

### Requirement: Supervision
A failure of an actor SHALL be decided on by the application, as in one program. It SHALL NOT touch its neighbours. An actor that has ended after failures SHALL be started again by the next message.

#### Scenario: One account always fails
- **WHEN** one account fails with every message
- **THEN** all other accounts of the same slot go on working

### Requirement: The same without a cluster
An application SHALL be able to run as a single node without a network and without a database, with the same code for its actors.

#### Scenario: On one's own machine
- **WHEN** the program is started as its own only founder
- **THEN** all actors run there, and nothing has to be installed

### Requirement: Travelling together
Messages by name for the same other node MAY travel together. Everything that holds for a single message SHALL hold for each of them: the order from one sender to one actor, arriving once at most, and coming back one by one if they were not accepted. A message SHALL NOT wait for others that have not been sent yet.

#### Scenario: One alone
- **WHEN** a single message goes to an actor on another node, and nothing follows it
- **THEN** it leaves at once

#### Scenario: A question after messages
- **WHEN** an actor sends ten messages and then a question to the same actor on another node
- **THEN** the question is processed after all ten

#### Scenario: The connection ends
- **WHEN** the connection ends while messages are being put together
- **THEN** they wait like others until the slot is reachable or their time is over, and their order stays

#### Scenario: They come back
- **WHEN** messages that have travelled together find a node that is no longer responsible
- **THEN** each one comes back or goes on by itself, and none is lost with the others

#### Scenario: Bytes that make no sense
- **WHEN** another node sends arbitrary bytes instead of a parcel
- **THEN** this node keeps working
