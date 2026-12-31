# actor-messaging Specification

## ADDED Requirements

### Requirement: Knowing whether more waits
While an actor handles something, it SHALL be able to ask whether more messages wait in its mailbox. If its mailbox is empty, the answer SHALL be no. The answer is a hint for doing work in batches, and a message that arrives later SHALL still start the actor again.

#### Scenario: The last one
- **WHEN** three messages wait and the actor handles them one after the other
- **THEN** the answer is yes, yes and no

#### Scenario: One more afterwards
- **WHEN** the answer was no, and another message arrives after that
- **THEN** the actor is started for it as usual
