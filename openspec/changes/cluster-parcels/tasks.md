# Tasks

## 1. The core

- [x] 1.1 Add `Context.has_more`. Verify with a rehearsal that the last message says no
- [x] 1.2 Let a link take bytes that are already written

## 2. Parcels

- [x] 2.1 Add the field `more`, and read parcels where they lie. Verify against Protobuf and with arbitrary bytes
- [x] 2.2 Put messages together as long as more wait. Verify the order, also with questions, large messages and a parcel as the last event
- [x] 2.3 Verify what happens if the link has ended, and that messages come back one by one
- [x] 2.4 Plant mistakes, and verify that the tests notice each one

## 3. Results

- [x] 3.1 Let the benchmark fail if messages came back. Compare with the target, and verify that a question is not slower
- [x] 3.2 Run all tests, long random courses, `--asan`, `--tsan`, `checks/town.py` and `checks/run.sh`

## 4. Documentation

- [x] 4.1 Update the numbers and describe `has_more` in the guide of the core
- [x] 4.2 Move the cluster specification to the archive
