# Actor Asking

## ADDED Requirements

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
