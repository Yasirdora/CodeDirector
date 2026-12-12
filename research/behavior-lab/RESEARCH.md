# Research note: recovering observable behavior before agent changes

## Research question

Can deterministic, low-cost characterization of existing software provide useful candidate preservation checks for AI-assisted changes, while making uncertainty and verification integrity explicit?

This is a research preview in Code Director. The implementation is an independent, executable experiment; it does not reconstruct any private implementation. It is inspired in part by Lauren Tan's public [verification-skill-example](https://github.com/poteto/verification-skill-example), which demonstrates the value of application-specific verification knowledge.

## Prior art and what is not novel

- Michael Feathers, *Working Effectively with Legacy Code* (2004), characterization testing: observe existing behavior before changing it. [Author interview](https://www.infoq.com/podcasts/working-effectively-legacy-code/).
- William M. McKeeman, *Differential Testing for Software* (1998): compare executions to reveal disagreements. [Bibliographic record](https://dblp.org/rec/journals/dtj/McKeeman98.html).
- Michael D. Ernst et al., *The Daikon System for Dynamic Detection of Likely Invariants* (2007): infer candidate properties from executions, without treating observed invariants as universal guarantees. [Project](https://plse.cs.washington.edu/daikon/), [paper record](https://www.sciencedirect.com/science/article/pii/S016764230700161X). This prototype does not infer general invariants like Daikon.
- Vaggelis Atlidakis, Patrice Godefroid and Marina Polishchuk, *RESTler: Stateful REST API Fuzzing* (2019): derive API tests and request dependencies from specifications. [Microsoft Research](https://www.microsoft.com/en-us/research/publication/restler-stateful-rest-api-fuzzing/). This prototype is not a fuzzer and does not infer sequences or generate state-changing requests.

The research opportunity is the *application and evaluation* of these techniques in resource-constrained AI-assisted software change, especially connecting candidate preservation checks to explicit intent, evidence integrity and uncertainty. Hashing and snapshot comparison are established techniques. No claim of algorithmic novelty is made.

## Hypotheses, not established results

H1: Candidate discovery and repeated observations can reduce manual effort to assemble useful preservation checks.

H2: Stable observed response differences can uncover regressions not described in the original task, without additional inference calls.

H3: Manifest and verifier binding plus independently retained baseline digests reduce stale-evidence and accidental baseline replacement risk.

H4: Bounded human-readable differences can reduce review effort relative to full raw responses, without concealing that a difference exists.

## First controlled experiment

`python3 experiment.py` runs four curated scenarios against the synthetic app: ranking, permissions, documents and health. It samples each twice, with a pre-approved mask on a request counter. Baseline is captured once; seven candidate variants are then run with identical request settings. No model APIs are invoked. The variants and expected outcomes were designed with the detector; they are smoke controls, not blinded evaluation.

| Variant | Expected | Observed in local run |
| --- | --- | --- |
| Identical | 4 matched | 4 matched |
| JSON object key order only | 4 matched | 4 matched |
| Ranking order changed | 1 changed | 1 changed |
| Reader permission field changed | 1 changed | 1 changed |
| Additive response field | 1 changed | 1 changed |
| HTTP status changed | 1 changed | 1 changed |
| Masked field missing | 1 inconclusive | 1 inconclusive |

The recorded aggregate output is in [sample-results.json](sample-results.json). Run recorded with CPython 3.13.5, 64 loopback HTTP requests (8 per phase), 7/7 expected control outcomes, zero model calls. Wall time is recorded in the sample results and is environment-dependent. The 17-test standard-library suite also passed, covering exact number representation, duplicate keys, unstable responses, body limits, incomplete responses, redirects, deadline, digest/manifest/verifier mismatch and mixed changes/uncertainty. The expanded suite includes ambiguous HTTP framing and a valid chunked-response control. These results establish fixture behavior only, not efficacy against real unknown defects, preservation across all inputs or human-review savings.

## Cross-target control experiment

`python3 external_experiment.py` exercises CPython's `SimpleHTTPRequestHandler`, a separately maintained HTTP implementation, using two disposable static files. No custom response logic is added (only logging and the fixture JSON media type are configured). The five controls cover unchanged behavior, JSON key order/whitespace and unobserved metadata, a JSON value change, changed text bytes, and a missing file. The [recorded output](sample-external-results.json) shows 5/5 expected control outcomes using 24 loopback requests, zero model calls. This improves target diversity but the fixtures and mutations were still designed by us; it is **not** a blinded real-application regression study or an estimate of detection accuracy.

## Next experiment: independent, budgeted evaluation

1. Select two or three public, license-compatible applications with reproducible builds. Pin source commits and fixture data. Choose tasks before observing the prototype's performance. Use authorized disposable local instances.
2. Have a separate evaluator design labeled changes: benign refactoring, intended contract changes, silent semantic regressions, missing coverage, nondeterminism, and changed verification inputs. Keep the labels/held-out checks separate from the implementation process.
3. Compare existing tests alone, raw response snapshots, and this lab's selected normalized observations on the same fixtures. Later compare agent-assisted workflows under matched inference budgets; the deterministic harness itself needs no model access.
4. Measure detection precision/recall on labeled observed changes, false alarms on benign refactors, inconclusive rate, missing coverage, setup minutes, runtime, artifact/report size, and tokens per correctly accepted change. Do not treat unknown as pass or collapse goal success and preservation.
5. Publish scripts, fixture manifests, exact versions, raw aggregate results and negative findings. Add broader discovery, stateful workflows, impact selection or statistical invariants only when the evidence justifies the cost.

Key risks: observer coverage is limited by requests and data, masks can conceal changes, baseline can preserve bugs, test service identity and environment are not attested, and independent verification can cost time. More observations do not automatically mean more assurance. The intent agreement remains a human decision.
