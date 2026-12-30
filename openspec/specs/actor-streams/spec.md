# actor-streams Specification

## Purpose

Lets one actor pass many elements to another one, at the pace of the slower one, without losing any and with a known limit for what waits in between.

## Requirements

### Requirement: The consumer sets the pace
A producer SHALL only send elements that its consumer has made room for. The number of elements that were sent and not yet taken by the handler SHALL never exceed the number of batches that the consumer allows, times the size of a batch. Neither side SHALL ever wait in a handler.

#### Scenario: Slow consumer
- **GIVEN** a stream with 2 batches of 4 elements, and a consumer that takes nothing
- **WHEN** the producer has thousands of elements
- **THEN** 8 elements are on their way, the producer can add 4 more, and is then told that there is no more room

#### Scenario: It goes on
- **GIVEN** the same stream, at a standstill
- **WHEN** the consumer has taken the 4 elements of the first batch
- **THEN** the producer gets room for 4 more, and is told so

#### Scenario: No room
- **WHEN** a producer adds an element although there is no room
- **THEN** it gets the element back, and nothing else changes

### Requirement: Nothing lost, nothing twice, in order
As long as both actors live, every element SHALL reach the consumer exactly once, in the order in which it was added. Full mailboxes SHALL NOT change this.

#### Scenario: Full mailboxes
- **GIVEN** two actors with a mailbox for a single message, which others use as well
- **WHEN** the producer sends 4 elements and ends the stream
- **THEN** the consumer takes these 4 elements in their order, and then the end

### Requirement: Few elements do not wait
An element SHALL be sent as soon as there is room at the consumer, even if a batch could hold more. While there is no room, elements SHALL be collected into one batch.

#### Scenario: A single element
- **GIVEN** a consumer that waits, and batches of up to 256 elements
- **WHEN** the producer adds one element
- **THEN** the consumer gets it without any time passing

### Requirement: How a stream ends
The producer SHALL be able to end the stream, and the consumer SHALL be told so after the last element. If the producer ends without doing so, the consumer SHALL be told that the stream is broken, but only after all elements that were sent. The two SHALL be distinguishable, and exactly one of them SHALL be told.

#### Scenario: A complete stream
- **WHEN** a producer adds 3 elements, ends the stream and stops after everything was sent
- **THEN** the consumer takes 3 elements and is told that the stream is complete, and never that it is broken

#### Scenario: Broken
- **GIVEN** a producer that has sent 2 elements, which still wait in the consumer's mailbox
- **WHEN** it fails and is not started again
- **THEN** the consumer takes both elements and is then told that the stream is broken

#### Scenario: Broken while nothing is going on
- **GIVEN** a consumer that waits for a producer without elements
- **WHEN** the producer ends
- **THEN** the consumer is told that the stream is broken

### Requirement: The consumer can leave
A consumer SHALL be able to give up a stream. The producer SHALL be told when nobody is left who wants its elements, whether they gave up or have ended. Elements that arrive after that SHALL NOT be shown to the handler as part of the stream.

#### Scenario: The first ten
- **GIVEN** a producer without an end
- **WHEN** its only consumer gives up after 10 elements
- **THEN** the producer is told that nobody is left, and can stop

#### Scenario: The consumer has ended
- **GIVEN** a producer that waits for new elements
- **WHEN** its only consumer fails for good
- **THEN** the producer is told that nobody is left

### Requirement: Restarts
If an actor is started again and keeps its end of the stream, the stream SHALL go on. No element SHALL be lost except those that its handler has already taken, and none SHALL arrive twice. The other side SHALL NOT notice more than a pause.

#### Scenario: The consumer fails
- **GIVEN** a consumer that fails with the second of 4 elements
- **WHEN** it is started again and has kept its end
- **THEN** it takes the third and the fourth, and is told that the stream is complete

#### Scenario: The producer fails
- **GIVEN** a producer with elements that were added but not sent
- **WHEN** it is started again and has kept its end
- **THEN** they are sent, once

#### Scenario: Full mailbox during a restart
- **GIVEN** an actor that could not send because the other mailbox was full
- **WHEN** it is started again before its next try
- **THEN** the stream does not stand still

### Requirement: Several consumers
Several consumers SHALL be able to share a producer. Each batch SHALL go to exactly one of them, the one that has waited longest. All of them SHALL be told of the end. If one of them ends, the others SHALL go on, and elements that were not sent yet SHALL go to them.

A producer SHALL be able to say how many consumers it expects, and the stream SHALL NOT be over before it has heard of all of them.

#### Scenario: One comes late
- **GIVEN** a producer that expects two consumers, and has sent all its elements to the first one
- **WHEN** the second one starts
- **THEN** it is told that the stream is complete, and only then the producer can stop

#### Scenario: One is slow
- **GIVEN** two consumers, one of which takes nothing
- **WHEN** the producer has thousands of elements
- **THEN** the other one gets all of them, except for the batches for which the slow one has made room

### Requirement: Several streams in one actor
An actor SHALL be able to consume and produce at the same time, also elements of different types, and to consume several streams. A slow consumer at the end of a chain SHALL slow down its beginning.

#### Scenario: A chain
- **GIVEN** three actors in a chain, the last of which takes nothing
- **WHEN** the first one has thousands of elements
- **THEN** it is told that there is no more room, and no actor holds more than its limit

#### Scenario: Two sources
- **GIVEN** an actor that consumes two streams of the same type
- **WHEN** one of them ends
- **THEN** it knows which one, and the other goes on

### Requirement: Rest
A stream in which nothing can go on SHALL cost no work: no messages, no timers. Exploring actors in every order SHALL come to an end also for streams that never end, provided that the actors themselves come back to earlier states.

#### Scenario: An idle stream
- **GIVEN** a consumer that waits for a producer without elements
- **WHEN** an hour passes
- **THEN** neither of them has had anything to do

#### Scenario: A stream without an end
- **GIVEN** a producer that counts from 0 to 1 again and again
- **WHEN** it is explored in every order
- **THEN** the result is a proof, not a limit that was reached
