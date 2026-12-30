# actor-asking Specification

## Purpose

Lets an actor ask another one for something and be sure to hear back, either with the answer or with the news that there is none, so that no actor waits forever for something that will not come.

## Requirements

### Requirement: Ask with a time limit
An actor SHALL be able to send a question with a time limit to any actor whose address it knows. Asking SHALL NOT wait. While its question is open, the asker SHALL go on processing messages.

#### Scenario: Question and answer
- **GIVEN** a store and a buyer
- **WHEN** the buyer asks for a price and the store answers in time
- **THEN** the buyer receives the price, together with the question it belongs to

#### Scenario: Other work meanwhile
- **GIVEN** an asker with an open question and a queued message
- **WHEN** the answer has not arrived yet
- **THEN** the asker processes the message

### Requirement: Exactly one outcome
For every accepted question, the asker SHALL be told exactly once: either the answer or that there was none in time. A full mailbox SHALL NOT suppress this. An asker that has ended or was restarted in the meantime SHALL NOT be told.

#### Scenario: No answer
- **GIVEN** a question with a limit of 100 ms to an actor that never answers
- **WHEN** 100 ms have passed, and everything else is idle
- **THEN** the asker learns that this question has no answer

#### Scenario: The asked actor ends
- **WHEN** the asked actor ends before it has answered
- **THEN** the asker learns at the time limit that there is no answer

#### Scenario: Full mailbox
- **GIVEN** an asker whose mailbox is full
- **WHEN** the answer to its question is sent
- **THEN** the answer is accepted, and the asker receives it

#### Scenario: Answer and time limit at the same moment
- **WHEN** an answer is sent at the moment in which the limit passes
- **THEN** the asker is told either the answer or that there is none, and never both

#### Scenario: Restarted asker
- **GIVEN** an actor with an open question
- **WHEN** it fails and is restarted
- **THEN** it is told nothing about this question

### Requirement: Refused questions come back
A question that cannot be accepted SHALL be refused with a reason and returned to the asker, as for any other message. The number of open questions of one actor SHALL be limited, and a question beyond the limit SHALL be refused. A refused question SHALL have no other outcome.

#### Scenario: The asked actor has stopped
- **WHEN** an actor asks one that has ended
- **THEN** the question comes back at once, and nothing follows at the time limit

#### Scenario: Too many open questions
- **GIVEN** an actor whose open questions have reached the limit
- **WHEN** it asks another one
- **THEN** the question comes back with this reason, and nothing is sent

### Requirement: Late answers come back
An answer to a question that is no longer open SHALL be returned to the sender. This covers an answer after the time limit, a second answer, and an asker that has ended or was restarted.

#### Scenario: Too late
- **GIVEN** a question whose time limit has passed
- **WHEN** the asked actor answers it
- **THEN** it gets its answer back, and the asker receives nothing more

#### Scenario: Second answer
- **WHEN** a question is answered twice
- **THEN** the asker receives the first answer, and the second one goes back

#### Scenario: The asker's place was reused
- **GIVEN** an asker that has ended and whose place a new actor has taken
- **WHEN** its question is answered
- **THEN** the answer goes back, and the new actor receives nothing

### Requirement: Questions can be passed on
The right to answer SHALL be usable by any actor of the system that receives it. The answer SHALL reach the asker directly.

#### Scenario: Another actor answers
- **GIVEN** a front desk that passes a question on to an expert
- **WHEN** the expert answers
- **THEN** the asker receives the answer, and the front desk is not involved

### Requirement: Typed answers
A question SHALL only be answerable with the type of answer that it names. Any other type SHALL be rejected at compile time.

#### Scenario: Wrong type of answer
- **WHEN** a program answers a question for a price with a name
- **THEN** the program does not compile

### Requirement: Obligation to answer
An application SHALL be able to declare that every question of a kind must be dealt with, so that a program that forgets one is rejected at compile time.

#### Scenario: Forgotten question
- **GIVEN** a kind of question with this obligation
- **WHEN** a handler drops such a question without answering it or passing it on
- **THEN** the program does not compile

### Requirement: Ask from outside
Code that runs beside the actors SHALL be able to ask a question and wait for the outcome. The wait SHALL end with the answer, at the time limit, or when the system ends or the caller is cancelled, whichever comes first.

#### Scenario: Ask for a result
- **WHEN** code beside the actors asks one of them and it answers in time
- **THEN** the call returns the answer

#### Scenario: Shutdown while waiting
- **GIVEN** code that waits for an answer with a limit of an hour
- **WHEN** the system is shut down before there is one
- **THEN** the call returns without an answer when the system has ended, long before the limit

### Requirement: Stopping with open questions
An open question SHALL NOT keep an actor or the system running. An answer that was accepted but not processed when the asker ends SHALL be discarded like any other accepted message.

#### Scenario: Shutdown with an open question
- **GIVEN** an actor whose question has a limit of an hour
- **WHEN** the system is shut down
- **THEN** the actor ends at once, and the run returns

### Requirement: Messages can wait for an outcome
An actor SHALL be able to say that it takes no more messages until a question of its has an outcome. Until then its messages SHALL stay in its mailbox, in their order and with its usual limit. Outcomes, news of actors that have ended, and timers SHALL still reach it. After each of them it SHALL decide again. Stopping, shutdown and restarts SHALL work as always, and a restarted actor SHALL NOT wait any more. Actors that do not use this SHALL NOT become slower.

#### Scenario: The answer comes first
- **GIVEN** an actor that has asked something and waits, with three messages in its mailbox
- **WHEN** the answer arrives
- **THEN** it gets the answer, and then the three messages in their order

#### Scenario: Two answers
- **GIVEN** an actor with two open questions that waits after the first answer as well
- **WHEN** both are answered
- **THEN** it gets both answers before its next message

#### Scenario: No answer
- **WHEN** an actor waits and the time limit passes
- **THEN** it learns that there is no answer, and then gets its messages

#### Scenario: Full mailbox
- **GIVEN** an actor that waits and whose mailbox is full
- **WHEN** somebody sends it another message
- **THEN** the message comes back, and the answer is still accepted

#### Scenario: Stopped while it waits
- **WHEN** an actor that waits is told to stop
- **THEN** it ends without waiting for the outcome, and its messages are discarded
