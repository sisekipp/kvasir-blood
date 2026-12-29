# actor-rehearsal Specification

## Purpose

Lets a test run actors step by step, so that what it checks is certain and a failure can be repeated.

## Requirements

### Requirement: Nothing happens by itself
In a rehearsal, an actor SHALL process an event only while the test lets it. When the test lets all actors go on until none of them has anything to do, this SHALL return only then, and nothing further SHALL happen until the test acts again.

#### Scenario: Nothing yet
- **GIVEN** a rehearsal with an actor that was sent a message
- **WHEN** the test has not let anybody go on
- **THEN** the actor has not processed it

#### Scenario: Until all is quiet
- **GIVEN** three actors that pass a message on from one to the next
- **WHEN** the test lets them go on until nobody has anything to do
- **THEN** all three have processed it

#### Scenario: One step
- **GIVEN** two actors with one message each
- **WHEN** the test gives a turn to the second one
- **THEN** the second one has processed its message, and the first one has not

### Requirement: The same behaviour as in a real system
Actors in a rehearsal SHALL behave as every other capability of Kvasir promises, including mailbox limits, failures, restarts, watching, questions and the end of the system.

#### Scenario: A failure
- **GIVEN** an actor whose failures lead to a restart
- **WHEN** it fails on a message
- **THEN** it starts again with a new state, and its address and its other messages stay

#### Scenario: A full mailbox
- **GIVEN** an actor whose mailbox has reached its limit
- **WHEN** the test sends it another message
- **THEN** the message comes back

### Requirement: The test is an actor
The test SHALL be able to do everything that an actor's handler can do: start children, send, ask, answer, watch and stop. It SHALL receive what an actor in its place would be told, in the same order, one event at a time, and SHALL be able to see that there is none.

#### Scenario: An answer to the test
- **WHEN** the test asks an actor, and lets it go on
- **THEN** the test is told the answer, and to which question it belongs

#### Scenario: Certainly nothing
- **GIVEN** an actor that ignores a message
- **WHEN** the test sends it this message and lets everybody go on until nobody has anything to do
- **THEN** the test sees at once that nothing was sent to it

#### Scenario: How a child ended
- **WHEN** an actor that the test has started fails for good
- **THEN** the test is told that it has ended, and with which failure

### Requirement: Several parts
The test SHALL be able to play more than one actor, each with its own address and its own events, and to end any of them.

#### Scenario: Two parts
- **GIVEN** a test that plays a customer and a supplier
- **WHEN** the actor between them writes to the supplier
- **THEN** the supplier has the message, and the customer has none

#### Scenario: A part ends
- **GIVEN** an actor that watches a part of the test
- **WHEN** the test ends this part
- **THEN** the actor is told, and messages to this part are refused

### Requirement: Time belongs to the test
Time SHALL pass only when the test says so. Every deadline on the way SHALL take effect at its own moment and in the order of the deadlines, and what follows from it SHALL happen before the next one.

#### Scenario: Not yet and now
- **GIVEN** a question with a limit of 100 ms that nobody answers
- **WHEN** the test lets 99 ms pass
- **THEN** the asker has been told nothing
- **WHEN** it lets one more pass
- **THEN** the asker learns that there is no answer

#### Scenario: Several deadlines on the way
- **GIVEN** an actor that is restarted after a delay of 100 ms and then fails again at once
- **WHEN** the test lets one second pass
- **THEN** the actor has been started again ten times

### Requirement: Orders from a seed
The test SHALL be able to let a source of random choices decide who takes the next turn. The same choices SHALL lead to the same course of events.

#### Scenario: Repeating
- **WHEN** a test that lets a seed decide is run twice with the same seed
- **THEN** all actors process the same events in the same order

### Requirement: Nothing is left behind
The end of a rehearsal SHALL end all of its actors as a shutdown does, and hand over every state and every message that is left. A test that forgets to end its rehearsal SHALL be refused by the compiler.

#### Scenario: Messages that are left
- **GIVEN** a rehearsal with unprocessed messages, also to the test itself
- **WHEN** it ends
- **THEN** each of them is discarded exactly once

#### Scenario: Forgotten end
- **WHEN** a test does not end its rehearsal on some path
- **THEN** it does not compile

### Requirement: No cost outside of tests
A program that does not use a rehearsal SHALL be the same as if there were none.

#### Scenario: The same program
- **WHEN** a program without a rehearsal is built with and without this capability in the library
- **THEN** both results are identical
