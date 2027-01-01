# actor-remoting Specification

## Purpose

Lets actors in different programs, also on different machines, tell, ask and watch each other, and says what holds when the connection or the other program fails.

## Requirements

### Requirement: Links and names
Two programs SHALL be connected by a link, which either of them can open. A program SHALL only make those of its actors reachable that it offers under a name. Whoever sends to a name that is not offered SHALL be told.

#### Scenario: Offered
- **GIVEN** a program that offers an actor under a name
- **WHEN** an actor of the other program sends a message to this name
- **THEN** the offered actor gets it

#### Scenario: Unknown name
- **WHEN** a message goes to a name that the other program does not offer
- **THEN** the message comes back with this reason

#### Scenario: Behind the name after a restart
- **WHEN** an offered actor fails and is started again
- **THEN** messages to its name reach it as before

### Requirement: What can be sent
Only messages that can be written down SHALL be accepted. A program that tries to send something that only has a meaning inside of it, such as a local address or an open connection, SHALL be refused before it runs. A message that is larger than the limit SHALL come back to the sender without disturbing others.

#### Scenario: A local address in a message
- **WHEN** a program sends a message that contains the address of a local actor
- **THEN** the compiler refuses the program

#### Scenario: A newer version
- **GIVEN** a program whose messages have got one more field
- **WHEN** it sends such a message to a program that does not know the field yet
- **THEN** the message is understood without this field

#### Scenario: Not understood
- **GIVEN** two programs with different versions of a message
- **WHEN** a message arrives that the receiver cannot read
- **THEN** it comes back with this reason, and the link goes on

### Requirement: At most once and in order
Each message SHALL arrive at most once. The messages from one program to one actor of the other SHALL arrive in the order in which the link has accepted them, without a gap, for as long as both programs regard each other as alive. Between messages to different actors there SHALL be no promised order.

#### Scenario: The connection breaks
- **GIVEN** two programs that send each other messages all the time
- **WHEN** the connection breaks at any moment and is made again in time
- **THEN** every message arrives exactly once and in order, and no actor notices anything

#### Scenario: Only one of several connections breaks
- **WHEN** one of the connections of a link breaks and the others go on
- **THEN** the messages to each single actor still arrive in order and once

#### Scenario: A part of a message
- **WHEN** a connection breaks in the middle of a message
- **THEN** no actor gets a part of it, and the message arrives as a whole over the next connection

### Requirement: No message is lost in silence
A message that the link has accepted and that does not reach the mailbox of its receiver SHALL come back to the program that sent it, with the reason. If it cannot be known whether it has arrived, the link SHALL say exactly that.

#### Scenario: Full mailbox over there
- **WHEN** the mailbox of the receiver is full
- **THEN** the message comes back with this reason, and messages to other actors go on

#### Scenario: Gone with messages on the way
- **GIVEN** messages that were sent and not confirmed
- **WHEN** the other program is regarded as gone
- **THEN** each of them comes back, marked as never sent or as unknown

### Requirement: Questions
An actor SHALL be able to ask an actor of the other program. It SHALL get exactly one outcome: the answer, or that there was none in time. This SHALL hold for every failure of the connection, the link or the other program.

#### Scenario: Answer
- **WHEN** the asked actor answers in time
- **THEN** the asker gets the answer once

#### Scenario: The other program ends
- **GIVEN** a question that is on its way
- **WHEN** the other program ends
- **THEN** the asker is told that there is no answer, at the latest when its time is up

### Requirement: Watching
An actor SHALL be able to watch an actor of the other program. It SHALL be told exactly once, either that the actor has ended or that the other program is gone.

#### Scenario: It ends
- **WHEN** the watched actor ends, also while the connection is broken
- **THEN** the watcher is told once, after the connection has been made again

#### Scenario: Busy is not dead
- **WHEN** very large or very many messages are on their way, and the other program is alive
- **THEN** it is not regarded as gone because of that

#### Scenario: The cable is pulled
- **WHEN** nothing is heard from the other program for the time that the application has chosen
- **THEN** every watcher is told that it is gone

### Requirement: A verdict is final
If one side regards the other as gone, it SHALL stay with that for everything that was before. If the same program can be reached again later, both sides SHALL begin anew, and the other side SHALL be told that it was regarded as gone. The same SHALL hold if the other program was started again.

#### Scenario: Back too late
- **GIVEN** a program that was regarded as gone while it was only cut off
- **WHEN** the connection works again
- **THEN** no message, answer or end from before reaches anybody
- **AND** both sides have ended all watches from before

#### Scenario: Started again
- **WHEN** the other program crashes and is started again within a second
- **THEN** it is regarded as gone and as new, and nothing that was meant for the old one reaches the new one

### Requirement: Slow receivers
What waits in memory for the other program SHALL be limited. A program that does not read SHALL NOT hold up local actors, large messages SHALL NOT hold up small ones to other actors, and a link SHALL NOT read faster than it can pass on.

#### Scenario: The other side does not read
- **WHEN** the other program stops reading, and an actor goes on sending
- **THEN** messages come back as soon as the limit is reached, and memory does not grow any more

### Requirement: Who may connect
A program SHALL only talk to somebody who has proved to know the same key. The key itself SHALL NOT go over the connection. Whatever arrives from somebody who has not proved it SHALL NOT reach an actor, and SHALL NOT use more than a small, fixed amount of memory and time.

#### Scenario: Wrong key
- **WHEN** a program with another key connects
- **THEN** it is refused on both sides, and other links are not disturbed

#### Scenario: Noise
- **WHEN** arbitrary bytes arrive, also after the proof
- **THEN** the connection is closed, and the program goes on

### Requirement: Failures and shutdown
If a link fails and is started again, its session SHALL go on where its state allows it, and SHALL end as if the program were gone where it does not. A shutdown SHALL say goodbye, so that the other side hears of it at once, and SHALL NOT wait for an answer longer than the application allows.

#### Scenario: Goodbye
- **WHEN** a program shuts down
- **THEN** the other one learns at once that it is gone

#### Scenario: Shutdown without a connection
- **WHEN** a system shuts down while the other side cannot be reached
- **THEN** it returns within the time that was allowed

### Requirement: Testing
Actors that use a link SHALL work in rehearsals and in every order, without a network. The network itself SHALL be replaceable by a simulated one.

#### Scenario: Every order
- **GIVEN** two small programs in one test, with a question from one to the other
- **WHEN** this is explored in every order, with a broken connection at any point
- **THEN** it is proved that there is exactly one outcome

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
