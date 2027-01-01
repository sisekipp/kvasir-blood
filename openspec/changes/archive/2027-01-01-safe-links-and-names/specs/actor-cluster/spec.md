# Spec Delta

## ADDED Requirements

### Requirement: Members that move
The address of a member, also of a founder, SHALL be allowed to be a name. A founder that was started again at another address with the same name SHALL take its old seat, if it has its notebook.

#### Scenario: A founder gets a new address
- **GIVEN** a cluster of three founders that know each other by name
- **WHEN** one of them ends and is started again at another address
- **THEN** it belongs to the cluster again, and nobody has changed a setting

#### Scenario: In Kubernetes
- **GIVEN** a cluster in Kubernetes whose actors pay each other
- **WHEN** pods are killed, and all of them are replaced one after the other
- **THEN** the cluster goes on, and each payment arrives once
