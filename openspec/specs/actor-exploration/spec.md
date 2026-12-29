# actor-exploration Specification

## Purpose

Finds mistakes that only show in certain orders of events, by trying all orders of a small scene with the application's real actors.

## Requirements

### Requirement: Every order
For a scene that a test describes, the exploration SHALL check a condition in every situation that any order of the actors' turns can lead to. It SHALL use the application's own handlers.

#### Scenario: A correct scene
- **GIVEN** three tellers that each tell an account to add 1
- **WHEN** the scene is explored with the condition that the account has 3 when everything is quiet
- **THEN** the condition is proved for every order

#### Scenario: A lost payment
- **GIVEN** two tellers that each read the balance and write it back with 1 added
- **WHEN** the scene is explored with the condition that the account has 2 when everything is quiet
- **THEN** the exploration reports that the condition is broken

### Requirement: Time in every order
Deadlines SHALL be part of the exploration. A deadline SHALL be able to pass at any point, also while actors still have something to do, and deadlines SHALL pass in their order.

#### Scenario: Answer or time limit
- **GIVEN** an actor that has asked a question, and another that will answer it
- **WHEN** the scene is explored
- **THEN** both outcomes occur, the answer and that there was none

### Requirement: The way to a mistake
If a condition is broken, the exploration SHALL show a shortest course of events that leads there, naming the actors and what each of them processed. The test SHALL be able to play this course in a rehearsal and look around at its end.

#### Scenario: Shortest course
- **WHEN** the lost payment is found
- **THEN** the report shows the steps from the start to the loss, and no shorter course leads to it

#### Scenario: Playing it again
- **WHEN** the reported course is played in a rehearsal
- **THEN** it ends in the reported situation

### Requirement: No false proof
The exploration SHALL treat two situations as the same only if everything in the actor system that influences what can happen next is the same. If it stops before all situations have been seen, it SHALL NOT claim a proof.

#### Scenario: Different news
- **GIVEN** two situations with the same states and messages, in one of which an actor still has to be told that a child has ended
- **WHEN** the exploration compares them
- **THEN** it treats them as different

#### Scenario: A scene that is too large
- **WHEN** a scene has more situations than the test allows
- **THEN** the result says that it is incomplete
