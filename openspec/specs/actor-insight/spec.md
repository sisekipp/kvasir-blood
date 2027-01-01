# actor-insight Specification

## Purpose

Shows what the actors of a running program are doing, so that somebody notices full mailboxes, stuck actors and constant restarts in time.

## Requirements

### Requirement: Look at the running actors
A program SHALL be able to look at all of its actors while they run. For each actor the look SHALL give its address, its parent, its kind as the application names it, its phase of life, the number of waiting messages, how many events it has processed, how many messages it has refused because its mailbox was full, and how often it was started again.

#### Scenario: Waiting messages
- **GIVEN** an actor that is busy and has seven messages waiting
- **WHEN** somebody looks
- **THEN** the look shows seven waiting messages for this actor

#### Scenario: Refused messages
- **GIVEN** an actor whose mailbox is full
- **WHEN** three more messages are sent to it
- **THEN** the next look shows three refused messages more than the one before

#### Scenario: The actor is running
- **WHEN** somebody looks while a worker runs an actor
- **THEN** the look shows this actor without its kind, and does not wait for it

### Requirement: Numbers add up
Each processed event, refusal and restart SHALL be counted exactly once, also if an actor changes its worker. A new actor SHALL begin at zero, also in the place of an ended one.

#### Scenario: Many workers
- **GIVEN** actors that several workers run in turn
- **WHEN** they have processed 100,000 events in all and rest
- **THEN** the sum over all actors is 100,000

#### Scenario: A place is used again
- **WHEN** an actor ends and a new one takes its place
- **THEN** the look shows nothing of the old actor for the new one

### Requirement: Looking does not disturb
Looking SHALL NOT change the order in which actors run or what they receive. It SHALL hold up an actor no longer than another sender would. A program that nobody looks at SHALL NOT take a clock reading for this purpose.

#### Scenario: Same course
- **WHEN** a rehearsal is run twice with the same steps, once with a look after every step
- **THEN** both end in the same picture

### Requirement: Look when all workers are stuck
It SHALL be possible to look while no worker makes progress, and also during a shutdown.

#### Scenario: Everybody blocks
- **GIVEN** a program whose workers are all stuck in handlers
- **WHEN** somebody looks
- **THEN** the look returns, and names the actors that the workers are running

#### Scenario: The run ends
- **WHEN** the root ends while somebody is looking
- **THEN** the look returns, and the run returns after it

### Requirement: Report by kind
The observer SHALL put the actors of a look together by kind: how many there are, how many messages wait and the most for one actor, and what was processed, refused and started again since the last look. It SHALL also name the actors with the most waiting messages, up to a number that the application chooses. The size of a report SHALL NOT depend on the number of actors, and at most 64 kinds are told apart.

#### Scenario: Two kinds
- **GIVEN** 1,000 actors of one kind and one of another
- **WHEN** a report is made
- **THEN** it has one line for each kind

#### Scenario: An actor whose kind is unknown
- **GIVEN** an actor that was running at each look so far
- **WHEN** a report is made
- **THEN** it is counted under an unknown kind, and a finding about it names the kind of its parent

### Requirement: Find a full mailbox
The observer SHALL report an actor as full if it has refused a message since the last look, or if its mailbox is filled beyond a share that the application chooses.

#### Scenario: Refused in between
- **GIVEN** a mailbox that was full for a moment between two looks, and is empty again
- **WHEN** the second look is made
- **THEN** the actor is reported as full

### Requirement: Find an actor that is behind
The observer SHALL report an actor as behind if its waiting messages would take longer than a limit at the pace since the last look. The pace SHALL count only if messages waited at both looks. An actor with waiting messages that has processed nothing SHALL count as behind once this has lasted for the limit.

#### Scenario: Too slow for its work
- **GIVEN** a limit of five seconds and an actor that processes ten messages per second
- **WHEN** a hundred messages wait for it
- **THEN** it is reported as behind

#### Scenario: Many messages, quickly done
- **GIVEN** the same limit and an actor that processes 100,000 messages per second
- **WHEN** a thousand messages wait for it
- **THEN** it is not reported

#### Scenario: Work after a pause
- **GIVEN** an actor that had nothing to do for ten seconds
- **WHEN** a hundred messages have just arrived at the next look
- **THEN** it is not reported, because its pace is not known yet

### Requirement: Find a slow actor
The observer SHALL report an actor as slow if a worker has been running it without a break for at least as long as a limit. It SHALL never report one that had a break in between.

#### Scenario: Stuck in a call
- **GIVEN** a limit of 100 milliseconds
- **WHEN** a handler blocks for a second
- **THEN** its actor is reported as slow while it still blocks

#### Scenario: Busy but quick
- **WHEN** a worker runs the same actor again and again, for a short time each
- **THEN** it is not reported as slow

### Requirement: Show where the time goes
The observer SHALL say for each kind which share of the workers' time it takes, by looking at what the workers run in short intervals.

#### Scenario: One kind takes most of it
- **GIVEN** two kinds of actors, one of which needs nine times as long for its work
- **WHEN** the observer has looked often enough
- **THEN** its share is about nine times as large

### Requirement: Find an actor that keeps failing
The observer SHALL report an actor as failing if its failures in a row reach a number that the application chooses. Failures SHALL count in a row as they do for supervision. An actor that waits for its next start SHALL be reported as well.

#### Scenario: Restarts with growing delays
- **GIVEN** a limit of five and an actor that fails right after every start, with longer and longer delays
- **WHEN** it has failed for the fifth time
- **THEN** it is reported as failing, and remains so while it waits

#### Scenario: Recovered
- **WHEN** it then runs for as long as supervision asks for without a failure
- **THEN** the finding ends

### Requirement: Say it once
A finding SHALL be announced when it begins and when it ends, not with every look. It SHALL end when one whole look has passed without its reason, or when its actor has ended. The number of open findings that are kept one by one SHALL have a limit, and the others SHALL be counted.

#### Scenario: Lasts for a while
- **WHEN** an actor is behind for ten looks
- **THEN** there is one announcement at the beginning and one at the end

#### Scenario: Everybody is behind
- **GIVEN** a limit of 100 findings
- **WHEN** 10,000 actors are behind
- **THEN** 100 of them are named, and the report says how many more there are

### Requirement: Numbers for Prometheus
The numbers of a report SHALL be available in the text format of Prometheus. Labels SHALL be the kind and the sort of finding only, never an actor. Counters SHALL never fall, also when actors end.

#### Scenario: Actors end
- **GIVEN** 100 actors that have processed ten events each
- **WHEN** they end and the numbers are read again
- **THEN** the counter for their kind is not lower than before

#### Scenario: Arbitrary kinds
- **WHEN** the name of a kind contains quotes, line breaks or no letters at all
- **THEN** the text is still valid

### Requirement: Look at a rehearsal
A rehearsal SHALL offer the same looks and findings as a running program, with the time of the rehearsal. The same course SHALL give the same report.

#### Scenario: Check a limit in a test
- **GIVEN** a rehearsal in which a sender is faster than its receiver
- **WHEN** the test makes a report
- **THEN** it shows the receiver's waiting messages, the same with every run
