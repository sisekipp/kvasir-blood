# actor-sharding Specification

## ADDED Requirements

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
