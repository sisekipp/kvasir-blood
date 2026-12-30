# actor-delivery Specification

## Purpose

Lets an actor hand over messages that must not get lost, also when actors, connections or programs fail, and says exactly when a message has its effect once and when it can have it twice.

## Requirements

### Requirement: Kept until it is finished
A message that is handed over for reliable delivery SHALL be kept on the side of the sender until the receiver has said that it is finished with it. The receiver SHALL decide when that is. Arriving in a mailbox SHALL NOT count. As long as a message is kept and the receiver can be reached at least from time to time, it SHALL be sent again until it is finished.

#### Scenario: The receiver fails while it works
- **GIVEN** a receiver that has begun to process a message
- **WHEN** it fails and is started again
- **THEN** it gets the message again

#### Scenario: The receiver ends with a full mailbox
- **GIVEN** messages that lie in the mailbox of a receiver
- **WHEN** the receiver ends, and another one takes its place under the same name
- **THEN** the new one gets all messages that the old one has not finished

#### Scenario: The answer gets lost
- **WHEN** the receiver has finished a message, and the news of it does not reach the sender
- **THEN** the sender sends it again, the receiver recognises it, and the sender learns that it is finished

### Requirement: In order
The messages of one sender to one receiver SHALL be handed to the application of the receiver in the order in which the sender has added them, without a gap. A message SHALL only be handed over after all earlier ones were finished or refused, or together with them.

#### Scenario: One is missing
- **WHEN** a message arrives, and an earlier one has got lost on the way
- **THEN** the application gets neither before the earlier one has arrived

### Requirement: No second effect
A receiver SHALL NOT hand a message to the application that is finished according to its own state. If the receiver stores what it has finished together with the effect of the message, each message SHALL have its effect exactly once, whatever fails on either side.

#### Scenario: Repeated on the way
- **WHEN** the same message arrives twice at a receiver that has not failed
- **THEN** the application gets it once

#### Scenario: Both programs are killed again and again
- **GIVEN** a shop and a bank that store their states, and payments from one to the other
- **WHEN** either program is killed at any moment and started again, any number of times
- **THEN** in the end the bank has got exactly what the shop has paid

#### Scenario: A receiver that does not store
- **GIVEN** a receiver that keeps in memory what it has finished
- **WHEN** it loses this memory
- **THEN** it can get the messages again whose end the sender has not heard of, and no others

### Requirement: Messages that are stored
A sender SHALL be able to store its messages together with its own state, so that either both are stored or neither. A message SHALL NOT leave before it is stored. After a restart, every message that was stored and is not known to be finished SHALL be sent again.

#### Scenario: Killed before it was sent
- **GIVEN** a shop that has stored a payment, whose message has not left yet
- **WHEN** the program is killed and started again
- **THEN** the message is sent

#### Scenario: Killed before it was stored
- **WHEN** the program is killed before the payment is stored
- **THEN** neither the payment nor its message exists, and the receiver has not heard of it

#### Scenario: A sender that does not store
- **WHEN** a sender without a store loses its memory
- **THEN** its messages that were not finished are lost, and the receiver takes the messages of the new sender as new ones

### Requirement: The receiver sets the pace
The number of messages that are on their way to a receiver SHALL be limited. No more SHALL follow before it has finished some. The number of messages that a sender keeps SHALL be limited as well, and the sender SHALL be able to see how much room there is before it adds one.

#### Scenario: A slow receiver
- **GIVEN** a receiver that is slower than its sender
- **WHEN** the sender goes on adding messages
- **THEN** it learns that there is no room, and neither the mailbox nor the memory grows beyond the limits

#### Scenario: Others have filled the mailbox
- **WHEN** the mailbox of the receiver is full because of other senders
- **THEN** the message stays with its sender, and is sent again later, at growing intervals

### Requirement: Messages that always fail
A receiver SHALL be able to see how often it has failed with a message. Failures of other messages SHALL NOT count, and neither SHALL lost connections. It SHALL be able to refuse a message with a reason. A refused message SHALL count as finished, and the messages behind it SHALL go on. The sender SHALL get it back with the reason, also if the news of that is lost once or the receiver is started again. Nothing SHALL be refused unless the application says so.

#### Scenario: One bad message among good ones
- **GIVEN** a receiver that fails with one certain message every time, and refuses a message after three failures
- **WHEN** this message arrives between others
- **THEN** the sender gets it back with the reason, and all others are processed

#### Scenario: Good ones are not suspected
- **WHEN** a receiver fails with a message that has arrived together with others
- **THEN** no failure is counted for the others

### Requirement: Who is who
A sender SHALL have a name for its receiver. After a restart under the same name with its stored messages, it SHALL be the same sender. Without them it SHALL be a new one, and nothing that still arrives from the old one SHALL be handed to the application after that. If two senders use one name at the same time, or a sender finds out that its store is older than what the receiver knows, it SHALL be told so, and SHALL NOT regard any message as finished because of the other one.

#### Scenario: Late messages of an old sender
- **GIVEN** a sender without a store that has been started again and has sent something
- **WHEN** a message from before arrives
- **THEN** the application of the receiver does not get it

#### Scenario: An old copy of the store
- **GIVEN** a shop whose store was replaced by a copy from the day before
- **WHEN** it adds a message, and the receiver knows its number already
- **THEN** the shop is told, and the message does not count as finished

### Requirement: The same everywhere
All of this SHALL hold for a receiver in the same program and for one behind a link. A connection that breaks, or a program that is regarded as gone and comes back, SHALL need nothing from the application. The receiver SHALL be replaceable by one with another address while messages are kept.

#### Scenario: The other program is away for an hour
- **GIVEN** a shop that sends payments to a bank in another program
- **WHEN** the bank is gone for an hour and comes back
- **THEN** the shop has kept its payments up to its limit, and they arrive without anything being done

#### Scenario: Moved
- **WHEN** the receiver is started somewhere else with its stored state, and the sender is given the new address
- **THEN** it goes on with the first message that is not finished

### Requirement: Restarts and shutdown
A restart of the sender or the receiver by supervision SHALL NOT lose or double anything, also without a store, as long as the state is passed on. The sender SHALL learn of a restart of the receiver at once and not only after a time limit. Messages that are kept SHALL NOT hold up a shutdown. A sender that ends SHALL be able to see which messages were not finished.

#### Scenario: Restart without a store
- **GIVEN** a receiver that fails with one message and passes its state on
- **WHEN** it is started again
- **THEN** it gets this message and all later ones, and none that it has finished

#### Scenario: Shutdown with messages on their way
- **WHEN** a system shuts down while a sender keeps messages
- **THEN** the shutdown takes no longer because of them, and the sender can report them

### Requirement: Testing
Senders and receivers SHALL work in rehearsals and in every order, without threads, network or disk.

#### Scenario: Every order
- **GIVEN** a sender and a receiver that both store, and a crash of either at any point
- **WHEN** this is explored in every order
- **THEN** it is proved that each message has its effect exactly once
