# actor-timers Specification

## Purpose

Lets an actor be told when some time has passed, so that it can end what is idle, try again later or do something regularly, without anybody waiting for it.

## Requirements

### Requirement: Set a timer
An actor SHALL be able to set timers, each under a number that it chooses. Setting one SHALL NOT wait. When its time has come, the actor SHALL be told exactly once, with this number, and never earlier. A full mailbox SHALL NOT suppress this.

#### Scenario: Once
- **GIVEN** an actor that has set timer 1 to 30 ms
- **WHEN** 29 ms have passed
- **THEN** it has been told nothing
- **WHEN** one more has passed, and everything else is idle
- **THEN** it is told that timer 1 has rung, and nothing more follows

#### Scenario: Several timers
- **GIVEN** an actor that has set timer 1 to 30 ms and timer 2 to 10 ms
- **WHEN** 30 ms have passed
- **THEN** it was told of timer 2 first, and then of timer 1

#### Scenario: Full mailbox
- **GIVEN** an actor whose mailbox is full
- **WHEN** the time of its timer has come
- **THEN** it is told of the timer, and no message is lost

### Requirement: Replace and cancel
Setting a timer whose number is in use SHALL replace the old one. An actor SHALL be able to cancel a timer. After either, the actor SHALL NOT be told of the old one, even if its time had already come. Cancelling SHALL tell whether there was something to cancel.

#### Scenario: Idle session
- **GIVEN** a session that sets its timer to 10 minutes again with every message
- **WHEN** messages arrive every 9 minutes, and then none
- **THEN** the timer rings once, 10 minutes after the last message

#### Scenario: Cancelled at the last moment
- **GIVEN** an actor whose timer's time has come while it was busy with a message
- **WHEN** it cancels the timer in the same handler
- **THEN** it is not told of the timer

#### Scenario: Nothing to cancel
- **WHEN** an actor cancels a timer that it has already been told of
- **THEN** it learns that there was none

### Requirement: Repeated timers
An actor SHALL be able to set a timer that rings again and again. The interval SHALL be counted from when the timer was set, so that delays do not add up. An actor that was too busy for several of them SHALL be told once, and not once for each. An interval of zero SHALL be rejected.

#### Scenario: No drift
- **GIVEN** a timer that rings every 10 ms, and an actor that is told of the first one 3 ms late
- **WHEN** the second one is due
- **THEN** this is 20 ms after the timer was set

#### Scenario: A long pause
- **GIVEN** a timer that rings every 10 ms, and an actor that is busy for 55 ms from the start
- **WHEN** it goes on
- **THEN** it is told of the timer once, and the next time at 60 ms

### Requirement: Messages are not kept waiting
An actor SHALL reach its messages even if a timer is always due.

#### Scenario: Slower than its own timer
- **GIVEN** an actor whose handler takes longer than the interval of its timer, and three messages in its mailbox
- **WHEN** it has processed six events
- **THEN** all three messages are among them

### Requirement: Timers end with the state
When an actor is restarted, stops or fails for good, all of its timers SHALL end, and it SHALL NOT be told of them any more. After a failure that leaves it running, they SHALL stay.

#### Scenario: Restart
- **GIVEN** an actor with a timer
- **WHEN** it fails and is restarted before the timer rings
- **THEN** the new state hears nothing of this timer, and can set its own under the same number

#### Scenario: Going on after a failure
- **GIVEN** an actor with a timer
- **WHEN** it fails, and the application lets it go on
- **THEN** the timer rings at its time

#### Scenario: Shutdown
- **GIVEN** an actor whose timer rings in an hour
- **WHEN** the system is shut down
- **THEN** the actor ends at once, and the run returns

#### Scenario: The place was reused
- **GIVEN** an actor that has ended with a timer, and a new actor in its place
- **WHEN** the time of the old timer comes
- **THEN** the new actor is told nothing

### Requirement: Limited number
The number of timers of one actor SHALL be limited. A new one beyond the limit SHALL be refused, and so SHALL one of an actor that is stopping. Replacing a timer SHALL always be possible while the actor runs.

#### Scenario: Too many
- **GIVEN** an actor that has as many timers as it may
- **WHEN** it sets one more under a new number
- **THEN** this is refused with the reason, and the others stay
- **WHEN** it sets one of the others again
- **THEN** this is accepted

### Requirement: Timers in tests
In a rehearsal, timers SHALL ring only when the test lets time pass. An exploration SHALL let them ring at any point, and SHALL be able to come to an end for actors with repeated timers.

#### Scenario: An hour at once
- **GIVEN** a rehearsal with an actor that has set a timer to an hour
- **WHEN** the test lets an hour pass
- **THEN** the actor is told at once

#### Scenario: Every order with a repeated timer
- **GIVEN** a scene with an actor whose timer rings again and again, and whose state does not grow
- **WHEN** the scene is explored
- **THEN** the exploration sees all situations, and its result is a proof
