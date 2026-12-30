# Actor Persistence

## MODIFIED Requirements

### Requirement: One owner for each name
If two living actors store under the same name, their events SHALL NOT get mixed. The one that does not know the latest event SHALL be refused and told so. A second program SHALL NOT be able to use a store that is in use, unless both have opened it for several programs.

#### Scenario: The same name twice
- **GIVEN** two actors that have recovered under the same name
- **WHEN** both store an event
- **THEN** one succeeds, and the other one is refused

#### Scenario: Second program
- **WHEN** a second program opens the same store
- **THEN** it is refused, and the first one is not disturbed

## ADDED Requirements

### Requirement: Several programs in one store
In a store that is open for several programs, each name SHALL belong to a group with a **term**. The store SHALL refuse every change of somebody whose term is older than the latest one that was claimed for this group, whatever clocks say, and SHALL tell which one that is. A change that is refused SHALL NOT hold up those of other groups.

#### Scenario: Several programs
- **GIVEN** two programs that have opened the same store for several programs
- **WHEN** each stores for the groups whose latest term it has claimed
- **THEN** both succeed, and neither has to wait for the other's groups

#### Scenario: Replaced
- **GIVEN** a program that has claimed a group with the term 3
- **WHEN** another one claims it with the term 4 and reads it, and the first one stores something after that
- **THEN** the first one is refused and told so, and its other groups are not touched

#### Scenario: One mixture of events
- **WHEN** events of a group that was lost and of one that is still owned are stored in the same step
- **THEN** those of the second one are stored

#### Scenario: A cluster that has forgotten its terms
- **GIVEN** a store that knows the term 57 for a group
- **WHEN** a cluster that was founded anew claims this group with the term 1
- **THEN** it is refused, learns the 57, and succeeds with a greater one, and nothing that was stored is lost
