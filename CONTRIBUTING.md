# Working on Kvasir

Thank you for helping. Questions, mistakes and ideas are welcome as [issues](https://github.com/sisekipp/kvasir-blood/issues/new/choose).

## A mistake

The most useful report is a small program or test that shows it. Say which version of Kvasir and of Blood you use. If the mistake only
happens sometimes, [the testkit](actor/README.md#every-order) can play a scene in every order and show a shortest way to it.

## A change

Small repairs can go straight into a pull request. Anything that changes what Kvasir promises starts as a plan with
[OpenSpec](https://github.com/Fission-AI/OpenSpec), so please open an issue first. What already holds is in [`openspec/specs`](openspec/specs).

Kvasir takes ideas from [Apache Pekko](https://github.com/apache/pekko), but no code. Please do not copy code from Pekko or Akka.

## Before you open a pull request

You need the version of Blood that the [README](README.md#add-it) names.

```sh
blood check && blood lint
checks/tests.py
python3 checks/docs.py
```

The README lists [all other checks](README.md#working-on-it) and what they need. GitHub runs them for each pull request, except the lints.

- A new promise needs a test. If it is about a protocol or about the order of messages, use Blood's
  [`verify`](https://github.com/anomalyco/blood/tree/HEAD/pkg/verify) or the testkit as well.
- A claim about speed needs a measurement.
- The code in the guides comes from [`examples`](examples). Change both together.

## License

Your contribution is under the [Apache License 2.0](LICENSE), like the rest of Kvasir.
