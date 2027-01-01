# Tasks

## 1. Sealed links

- [x] 1.1 Keys and records. Verify with vectors from an independent implementation, and with random sizes and cuts
- [x] 1.2 The greeting with shares, version 3. Verify with a program that speaks version 1 and 2, and with somebody in between who changes each field
- [x] 1.3 Seal and open in control and lanes. Verify over the simulated network that every changed, missing, repeated or added byte ends the connection, and that messages arrive once
- [x] 1.4 Verify that nothing readable is on the network, and that states and news do not show keys
- [x] 1.5 Planted mistakes: the same nonce twice, the same key for both directions, a share that no proof covers

## 2. Names

- [x] 2.1 `Address` and `call_at`. Verify the texts that are allowed and refused
- [x] 2.2 Look up in a task of its own, several addresses, one second for each. Verify over the simulated network with a program that moves, an unknown name and a silent name server
- [x] 2.3 The cluster takes names

## 3. Kubernetes

- [x] 3.1 The market takes addresses and key from variables, and says when it is ready. An image and a manifest
- [x] 3.2 `checks/kube.py`: kill pods, replace all of them, and compare all payments. In CI as well

## 4. Results

- [x] 4.1 `checks/roll.py` with 0.3.0, so that sealed and open links work together
- [x] 4.2 Measure links against 0.3.0
- [x] 4.3 Guides, limits, changelog
- [x] 4.4 Run `blood check`, `blood lint`, all tests and all checks
