# actor-watching Specification

## Purpose

Lets an actor learn that another actor has ended when it is not that actor's parent, so that it can stop relying on it.

## Requirements

### Requirement: Watch any actor
An actor SHALL be able to watch any actor of its system whose address it knows. It SHALL be notified exactly once when that actor has ended, for whatever reason. The notification SHALL name the actor but not the reason, which only the parent learns.

#### Scenario: Watched actor stops
- **GIVEN** actors A and B that are not related, and A watches B
- **WHEN** B ends
- **THEN** A is notified once that B has ended

#### Scenario: Watching twice
- **WHEN** A watches B twice and B ends
- **THEN** A is notified once

#### Scenario: Full mailbox
- **GIVEN** a watcher whose mailbox is full
- **WHEN** the watched actor ends
- **THEN** the watcher is still notified

### Requirement: Watching an actor that has ended
Watching an actor that has already ended SHALL lead to the same notification. It SHALL NOT matter whether the actor ends before or after the request.

#### Scenario: Too late
- **GIVEN** an address whose actor has ended and whose place a new actor has taken
- **WHEN** an actor watches that address
- **THEN** it is notified, and the new actor is not watched

### Requirement: Restarts are not endings
A watcher and a parent SHALL NOT be notified when an actor is restarted.

#### Scenario: Watched actor restarts
- **WHEN** a watched actor fails and is restarted
- **THEN** its watcher learns nothing, and still learns when the actor ends later

### Requirement: Stop watching
An actor SHALL be able to stop watching. No notification about that actor SHALL reach it afterwards, even if the actor has already ended.

#### Scenario: Stopped just in time
- **GIVEN** a watched actor that has ended, and a watcher that has not been notified yet
- **WHEN** the watcher stops watching
- **THEN** it is not notified

### Requirement: Watches end with the watcher
An actor's watches SHALL end when it ends or is restarted. Watching SHALL NOT keep either actor alive.

#### Scenario: Watcher restarts
- **GIVEN** an actor that watches another one
- **WHEN** the watcher is restarted, and the other actor ends
- **THEN** the restarted watcher is not notified, unless it has asked again

### Requirement: Parents are told once
Watching one's own child SHALL NOT lead to a second notification.

#### Scenario: Parent watches its child
- **WHEN** a parent watches its child and the child ends
- **THEN** the parent gets the notification about its child, with the reason, and no other
