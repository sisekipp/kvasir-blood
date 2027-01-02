# actor-cluster Specification

## Purpose

Lets several programs form one cluster that agrees at any time on who belongs to it and who owns which part of the work, also when programs fail, freeze or are cut off.

## Requirements

### Requirement: One truth about the members
All nodes SHALL agree on the members and on the owner of each part of the work. A change SHALL hold as soon as more than half of the voting nodes have written it down, and SHALL NOT be lost after that as long as more than half of them keep what they have written. A node SHALL NOT act on a change before it holds. No service outside of the cluster SHALL be necessary for this.

#### Scenario: Two want the same
- **WHEN** two nodes want to become the owner of the same slot at the same time
- **THEN** exactly one of them does, and the other one learns it

#### Scenario: The network falls into two halves
- **GIVEN** five nodes, three of which vote, and a network that separates two voters from the others
- **WHEN** the leases of the others have ended
- **THEN** only the two voters own anything, and nothing works twice

#### Scenario: The leader fails
- **WHEN** the node that leads is killed
- **THEN** the other voters choose a new one by themselves, and no other node stops its actors because of that

### Requirement: Founding
The first voting nodes SHALL be named in the settings: one, three or five. A cluster SHALL be founded only when all of them are there, have the same settings, and none knows of a cluster yet. After that, more than half of them SHALL be enough to go on. While a node waits for others, the application SHALL be able to learn for whom.

#### Scenario: One founder is missing
- **GIVEN** three founders that start for the first time
- **WHEN** only two of them are there
- **THEN** no cluster comes into being, and both can tell who is missing

#### Scenario: Two have forgotten everything
- **GIVEN** a cluster with three voters, one of which is cut off
- **WHEN** the other two lose what they have written down and start again
- **THEN** they do not found a second cluster

### Requirement: What a voter must not forget
A voting node SHALL write down what it promises before anybody learns of it, and SHALL go on from there after a restart. If it has lost this, it SHALL NOT vote as the one that it was, and SHALL only vote again after the majority has accepted it as a new one. If what it finds is damaged, or if it cannot write, it SHALL NOT vote, and SHALL tell the application.

#### Scenario: A power cut
- **WHEN** the power fails at any moment while a voter writes
- **THEN** it finds either the old state or the new one, and never votes twice in the same election

#### Scenario: A new disk
- **GIVEN** three voters
- **WHEN** one of them starts again with an empty folder
- **THEN** it becomes a voter again without anybody having to do something, and nothing that was agreed on is lost

### Requirement: Replacing a voter
If a voting node has lost its membership and another member is able to vote, that one SHALL take its place. The number of voters SHALL NOT grow because of that. If there is nobody else, the place SHALL stay free until the node returns.

#### Scenario: A fourth node steps in
- **GIVEN** three voters and a fourth member with a folder
- **WHEN** one voter is killed, and later another one
- **THEN** the cluster goes on after both failures, if there was time to replace the first one

### Requirement: Joining
A program SHALL become a member by asking the founders or any member that it knows, with its name, its address and a mark that is new for each start. It SHALL be refused if a living member has the same name, or if it has another number of slots than the cluster. A new start of a program SHALL NOT be taken for the one before, and SHALL NOT own anything because of it.

#### Scenario: Alone at first
- **GIVEN** a node that is the only founder
- **WHEN** it starts alone, and a second one joins later
- **THEN** the first one has worked from the beginning, and both work after that

#### Scenario: Started again at once
- **GIVEN** a node that crashes and is started again before its lease has ended
- **WHEN** it joins under its old name after that
- **THEN** its old slots are given out anew, and each of them has a new term

### Requirement: Failure
Each member SHALL hold a lease that it renews. If it does not do that in time, it SHALL lose its membership, and the others SHALL take over its slots without anybody having to do something. The time until then SHALL be limited by the length of the lease, which the application can choose. A lease SHALL only be extended by a leader that a majority has confirmed after it was asked, and a new leader SHALL wait for a whole lease before it takes anything away.

#### Scenario: A node is killed
- **GIVEN** three voters with a lease of 15 seconds
- **WHEN** one of them is killed
- **THEN** its actors can be reached on the other two after 17 seconds, or after 20 if it was the leader

#### Scenario: A leader that does not know that it was replaced
- **GIVEN** a leader that was cut off together with one other node, while the majority has chosen a new one
- **WHEN** the other node asks it for a longer lease
- **THEN** it does not get one, and its actors have ended before somebody else starts them

#### Scenario: The clocks differ
- **GIVEN** nodes whose clocks show times that are hours apart
- **WHEN** they work together
- **THEN** nobody loses its membership because of that

### Requirement: A node that has lost its lease stops
A node that cannot renew its lease SHALL stop its actors before anybody else can get its slots, by its own measurement of the time that has passed since it has asked. It SHALL tell the application. When it reaches the majority again, it SHALL join as a new member without a restart of the program.

#### Scenario: Cut off
- **GIVEN** a node with running actors that cannot reach the others any more, although its program is well
- **WHEN** its lease comes to an end
- **THEN** its actors have ended before another node starts them

#### Scenario: No majority
- **WHEN** more than half of the voters are away for longer than the lease
- **THEN** all actors of the cluster stop, and they are available again without anybody having to do something when enough voters are back

#### Scenario: A short outage
- **WHEN** the network between all nodes is away for less than a third of the lease
- **THEN** nothing stops, and only changes have to wait

### Requirement: Leaving
A node SHALL be able to leave. It SHALL then give up its slots in an orderly way, so that others can take them over at once and not only after a time limit. This SHALL be limited in time, and the application SHALL learn when it is done, so that a program can leave when it is told to end.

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
Each member SHALL have a link to each other one, which is opened and closed without the application having to do something. If two members cannot reach each other although both hold their leases, the application SHALL be told.

#### Scenario: Two cannot see each other
- **GIVEN** two members whose connection is blocked, while both reach the other voters
- **WHEN** this lasts longer than the patience of the link
- **THEN** both stay members, the application hears which connection is missing, and messages between the two come back

### Requirement: News of the cluster
The application SHALL be able to learn who joins, leaves or fails, which slots a node owns, and why a node has stopped its work.

#### Scenario: A look at the cluster
- **WHEN** a node has failed
- **THEN** every other one can tell its name and the reason, who owns its slots now, who votes and who leads

### Requirement: Failures of the parts
If an actor that belongs to the cluster itself fails, its supervision SHALL start it again without the node losing its membership or its slots, as long as the lease holds.

#### Scenario: The one that votes fails
- **WHEN** it fails once and is started again
- **THEN** no actor of the application notices it

### Requirement: Testing a cluster
A cluster of several nodes SHALL work in one rehearsal and in every order, without threads, network, disk or database. A test SHALL be able to kill nodes, cut them off from each other, let them forget what they have written, and choose the time.

#### Scenario: Every order
- **GIVEN** two nodes and one stored actor, and a node that is killed at any point
- **WHEN** this is explored in every order
- **THEN** it is proved that nothing confirmed is lost, and that the actor lives again in the end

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
