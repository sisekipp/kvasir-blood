# Spec Delta

## MODIFIED Requirements

### Requirement: Report how the run ended
The run SHALL return whether the root stopped normally, failed or was shut down, and for a failure its reason. It SHALL also return how many restarts there were.

#### Scenario: Root fails
- **WHEN** the root's handler fails with a reason
- **THEN** its descendants stop, and the run returns that reason

#### Scenario: Restarts are counted
- **WHEN** two actors are restarted three times in all and the root then stops
- **THEN** the run reports a normal stop and three restarts
