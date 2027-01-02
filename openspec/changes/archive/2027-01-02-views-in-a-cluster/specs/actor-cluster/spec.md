# Spec Delta

## ADDED Requirements

### Requirement: Views in a cluster
An actor of the cluster SHALL be able to keep a view over the events of all actors of all programs. It SHALL run once in the cluster without being asked, and after a failure, a shutdown or an update it SHALL go on in another program. Its state SHALL then be the one that results from every stored event, each counted once.

#### Scenario: The program of the view fails
- **GIVEN** a view that adds up all payments in the cluster
- **WHEN** its program is killed while the others go on paying
- **THEN** the view comes back in another program, and its sum is that of all confirmed payments

#### Scenario: An orderly shutdown
- **WHEN** the program of the view leaves
- **THEN** it does not wait until the view has caught up, and the view goes on elsewhere

#### Scenario: An update with a new view
- **GIVEN** a cluster whose programs are replaced one after the other
- **WHEN** the new version has a view that the old one does not know
- **THEN** the view has every event that was stored since the log began, also those that old programs have stored meanwhile
