# Spec Delta

## MODIFIED Requirements

### Requirement: Accepted messages are processed at most once
An accepted message SHALL be processed at most once. It SHALL be discarded only if its recipient ends before reaching it.

#### Scenario: Recipient keeps running
- **WHEN** a message is accepted and the recipient neither stops nor fails
- **THEN** the message is processed exactly once

#### Scenario: Recipient fails first
- **GIVEN** a recipient with three queued messages
- **WHEN** it fails on the first
- **THEN** the other two are not processed

#### Scenario: Recipient is restarted
- **GIVEN** a recipient with three queued messages
- **WHEN** it fails on the first and is restarted
- **THEN** the other two are processed once each, and the first is not processed again
