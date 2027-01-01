# Spec Delta

## ADDED Requirements

### Requirement: Nobody else can read or change messages
Everything that a link sends after both sides have proved the key SHALL be encrypted and protected against changes. This SHALL need no setting. Each connection SHALL have keys of its own, and a recorded connection SHALL stay unreadable for somebody who learns the shared key later.

#### Scenario: Listening
- **WHEN** somebody records everything that goes over the network between two programs
- **THEN** no message, no name of an actor and no answer can be found in it

#### Scenario: A changed byte
- **WHEN** a byte behind the greeting is changed, left out, repeated or added on the way
- **THEN** no actor gets a changed message, the connection is closed, and the messages arrive once over the next one

#### Scenario: The same message twice
- **WHEN** the same message is sent twice, over one connection or over two
- **THEN** it looks different on the network each time

### Requirement: Older programs
A program SHALL be able to talk to one with the version of Kvasir before, which does not encrypt. Nobody without the key SHALL be able to bring two programs that can encrypt to go without it.

#### Scenario: One of them is older
- **WHEN** a program connects with one that cannot encrypt
- **THEN** both work together as before

#### Scenario: Somebody in between
- **WHEN** somebody on the way changes the greeting so that one side seems to be older
- **THEN** both sides refuse the connection

### Requirement: Addresses with names
A link SHALL be able to call a host by its name. The name SHALL be looked up for each new connection. A slow or missing answer SHALL NOT hold up actors, other links or signs of life.

#### Scenario: The other program has moved
- **GIVEN** a link that calls a name
- **WHEN** the other program ends, and is started at another address with the same name
- **THEN** the link finds it there, without anybody doing something

#### Scenario: Several addresses
- **WHEN** a name has several addresses, and nobody answers at the first one
- **THEN** the link tries the next one

#### Scenario: Unknown name
- **WHEN** nobody knows the name
- **THEN** the link tries again with growing pauses, as with an address where nobody answers

#### Scenario: The name server is silent
- **WHEN** the name server does not answer
- **THEN** links to other programs go on, and no actor waits for it
