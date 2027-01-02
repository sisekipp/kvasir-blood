# actor-topics Specification

## Purpose

Actors publish messages in a topic, and everybody in the whole cluster who has subscribed to it gets them, without knowing each other.

## Requirements

### Requirement: Subscribing and publishing
An actor SHALL be able to subscribe to a topic, which has a kind and a name, and need not be created. From then on it SHALL get every message that an actor in the same program publishes there, and what actors in other programs publish as soon as their program has heard of the subscription. Nobody SHALL need to know who the others are or where they live.

#### Scenario: Subscribers in several programs
- **GIVEN** three programs of a cluster with subscribers of one topic
- **WHEN** an actor in one of them publishes a message
- **THEN** each subscriber in all three gets it once

#### Scenario: Another topic
- **WHEN** something is published in a topic with another name or another kind
- **THEN** the subscriber does not get it

#### Scenario: Nobody listens
- **WHEN** something is published in a topic without subscribers
- **THEN** nothing happens, and no other program is sent anything

#### Scenario: One program alone
- **WHEN** there is only one program and no network
- **THEN** subscribing and publishing work in the same way

#### Scenario: Subscribed twice
- **WHEN** an actor subscribes again to the same topic
- **THEN** it still gets each message once

### Requirement: At most once and in order
A subscriber SHALL get no message twice. Messages that one actor publishes in one topic SHALL arrive in this order, also if some are missing. The guide SHALL say that messages can be lost when a program or a connection fails.

#### Scenario: A broken connection
- **GIVEN** an actor that publishes the numbers from 1 on
- **WHEN** the connection to the program of a subscriber breaks and comes back
- **THEN** the subscriber sees growing numbers, possibly with a gap, and none twice

#### Scenario: After a crash
- **WHEN** a program with subscribers is killed and started again, and its actors have subscribed again
- **THEN** they get what is published from then on, without any help by the application

### Requirement: Once for each program
A message SHALL travel at most once to each other program, however many subscribers live there, and not to programs that are known to have none.

#### Scenario: Many in one program
- **GIVEN** a thousand subscribers in another program
- **WHEN** something is published
- **THEN** one message goes over the network

### Requirement: The end of a subscription
An actor SHALL be able to end its subscription. If it ends itself, the subscription SHALL end with it. If it is restarted, the subscription SHALL stay.

#### Scenario: Unsubscribed
- **WHEN** an actor has ended its subscription and then a message is published in the same program
- **THEN** the actor does not get it

#### Scenario: An actor ends
- **WHEN** a subscriber ends without a word
- **THEN** it is forgotten, and if it was the last one in its program, nothing more is sent there

#### Scenario: A restart
- **WHEN** a subscriber fails and is restarted
- **THEN** it goes on getting messages

### Requirement: Nobody holds up the others
A subscriber whose mailbox is full SHALL miss the message, and neither the publisher nor other subscribers SHALL wait for it. The application SHALL be told that and how much was missed. If a message cannot be accepted for publishing at all, the publisher SHALL get it back at once.

#### Scenario: One is slow
- **GIVEN** two subscribers, one of which does not read
- **WHEN** more is published than fits into its mailbox
- **THEN** the other one gets everything, and the application hears that the first one has missed something

### Requirement: Failure of the part that distributes
If the part of the cluster that distributes messages fails, it SHALL go on with all subscriptions after its restart.

#### Scenario: It is restarted
- **WHEN** it fails and is restarted
- **THEN** all subscribers get what is published afterwards, and need not subscribe again

### Requirement: Together with the version before
A cluster SHALL be able to get topics while it is updated one program after the other. Programs that do not know topics SHALL not be disturbed.

#### Scenario: Half updated
- **GIVEN** a cluster in which some programs have the last release
- **WHEN** actors in the new programs subscribe and publish
- **THEN** they hear each other, and the old programs go on as before
