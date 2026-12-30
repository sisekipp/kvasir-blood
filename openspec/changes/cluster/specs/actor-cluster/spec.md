# Actor Cluster

## Purpose

Lets several programs form one cluster that agrees at any time on who belongs to it and who owns which part of the work, also when programs fail, freeze or are cut off.

## ADDED Requirements

### Requirement: One truth about the members
All nodes SHALL agree on the members and on the owner of each part of the work by means of one board that they all can reach. Every change SHALL be made there in one step, and only if nobody else has changed it since it was read. A node SHALL NOT act on a change before the board has it.

#### Scenario: Two want the same
- **WHEN** two nodes want to become the owner of the same slot at the same time
- **THEN** exactly one of them does, and the other one learns it

#### Scenario: The network falls into two halves
- **GIVEN** nodes that cannot reach each other any more, and half of which cannot reach the board
- **WHEN** their leases have ended
- **THEN** only the half that reaches the board owns anything

### Requirement: Joining
A program SHALL become a member by entering itself on the board, with its name, its address and a mark that is new for each start. It SHALL NOT need to know another member. It SHALL be refused if a living member has the same name, or if it has another number of slots than the cluster. A new start of a program SHALL NOT be taken for the one before, and SHALL NOT own anything because of it.

#### Scenario: First and second
- **WHEN** the first node starts alone, and later a second one with the same board
- **THEN** the first one has worked from the beginning, and both work after that

#### Scenario: Started again at once
- **GIVEN** a node that crashes and is started again before its lease has ended
- **WHEN** it joins under its old name after that
- **THEN** its old slots are given out anew, and each of them has a new term

### Requirement: Failure
Each member SHALL hold a lease that it renews. If it does not do that in time, it SHALL lose its membership, and the others SHALL take over its slots without anybody having to do something. The time until then SHALL be limited by the length of the lease, which the application can choose. Whether a lease has ended SHALL be decided by the clock of the board alone.

#### Scenario: A node is killed
- **GIVEN** three nodes with a lease of 15 seconds
- **WHEN** one of them is killed
- **THEN** its actors can be reached on the other two after 17 seconds at the latest

#### Scenario: The clocks differ
- **GIVEN** nodes whose clocks show times that are hours apart
- **WHEN** they work together
- **THEN** nobody loses its membership because of that

### Requirement: A node that has lost its lease stops
A node that cannot renew its lease SHALL stop its actors before the lease ends on the board, by its own measurement of the time that has passed. It SHALL tell the application. When it reaches the board again, it SHALL join as a new member without a restart of the program.

#### Scenario: Cut off from the board
- **GIVEN** a node with running actors that cannot reach the board any more, although its program is well
- **WHEN** its lease comes to an end
- **THEN** its actors have ended before another node starts them

#### Scenario: The board is away for everybody
- **WHEN** no node can reach the board for longer than the lease
- **THEN** all actors of the cluster stop, and they are available again without anybody having to do something when the board is back

#### Scenario: A short outage
- **WHEN** the board is away for less than a third of the lease
- **THEN** nothing stops, and only changes have to wait

### Requirement: Leaving
A node SHALL be able to leave. It SHALL then give up its slots in an orderly way, so that others can take them over at once and not only after a time limit. A shutdown of the program SHALL do this by itself, and SHALL be limited in time.

#### Scenario: A new version of the program
- **GIVEN** three nodes that are replaced one after the other while messages arrive
- **WHEN** each of them leaves and joins again
- **THEN** every actor can be reached all the time, apart from short pauses, and no kept message is lost or counted twice

### Requirement: An even share
The slots SHALL be spread over the members so that their numbers differ by one at most. If a node joins or leaves, no more slots SHALL move than are necessary for that. A node SHALL be able to take part without owning anything.

#### Scenario: A fourth node
- **GIVEN** three nodes with 256 slots
- **WHEN** a fourth one joins
- **THEN** each has 64 of them after a while, and exactly 64 have moved

#### Scenario: Only a sender
- **WHEN** a node joins that does not want to own anything
- **THEN** it can reach every actor, and no slot moves

### Requirement: Links between the members
Each member SHALL have a link to each other one, which is opened and closed without the application having to do something. If two members cannot reach each other although both reach the board, the application SHALL be told.

#### Scenario: Two cannot see each other
- **GIVEN** two members whose connection is blocked, while both reach the board
- **WHEN** this lasts longer than the patience of the link
- **THEN** both stay members, the application hears which connection is missing, and messages between the two come back

### Requirement: News of the cluster
The application SHALL be able to learn who joins, leaves or fails, which slots a node owns, and why a node has stopped its work.

#### Scenario: A look at the cluster
- **WHEN** a node has failed
- **THEN** every other one can tell its name and the reason, and who owns its slots now

### Requirement: The application chooses the board
A board for PostgreSQL SHALL be supplied, and one in memory. An application SHALL be able to bring its own, and to check it with the same tests that the supplied ones pass.

#### Scenario: A board that promises too much
- **GIVEN** a board that lets two changes through that were made from the same version
- **WHEN** it is checked with the supplied tests
- **THEN** they fail and show the course

### Requirement: Failures of the parts
If an actor that belongs to the cluster itself fails, its supervision SHALL start it again without the node losing its membership or its slots, as long as the lease holds.

#### Scenario: The one that talks to the board fails
- **WHEN** it fails once and is started again
- **THEN** no actor of the application notices it

### Requirement: Testing a cluster
A cluster of several nodes SHALL work in one rehearsal and in every order, without threads, network or database. A test SHALL be able to kill nodes, cut them off from each other and from the board, and choose the time.

#### Scenario: Every order
- **GIVEN** two nodes and one stored actor, and a node that is killed at any point
- **WHEN** this is explored in every order
- **THEN** it is proved that nothing confirmed is lost, and that the actor lives again in the end
