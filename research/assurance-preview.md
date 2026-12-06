# Proportionate assurance — research preview

Code Director is a workflow in use and under investigation, not a universal
methodology. Ordinary API limits motivate efficient deterministic checks, not
an assumption that a single agent is sufficient. Independent verification can
be essential even when the implementing agent reports no uncertainty.

## Working hypotheses

| Hypothesis | Current evidence / next test |
|---|---|
| Targeted clarification helps resolve consequential ambiguity | Small paired pilot: 9/9 directed vs 7/9 raw, +72% tokens; neither group had unintended edits. Replicate on larger, stratified tasks. |
| Shorter instructions reduce end-to-end inference cost | Not measured. Compare total input/output/reasoning tokens and correct outcomes. |
| Risk-based independent review improves assurance per cost | Not measured. Compare same-agent checks, independent review and protected deterministic tests at equal budgets. |
| A verification agreement fingerprint prevents stale evidence reuse after an approved amendment | Regression cases added; full suite required before release. |
| Identifying changed test/configuration files makes review more effective | Heuristic review signal, not proof of weakened tests. Measure detection and noise. |

## Evaluation discipline

Pin the starting commit, model, tools, task and resource budget. Include clear
and ambiguous requests, shared-module changes, hidden regressions and modified
verification inputs. Grade independently of the coding agent with fixed
acceptance checks and human review where needed. Report task success,
regressions, incorrect completion claims, user interventions, total tokens,
wall time and cost per correct accepted task. Keep negative outcomes; do not
optimize for pass rates on checks the agent can rewrite.

## Limits

The local engine is not an independent security authority. It observes a
repository delta, not every transient edit or external effect. Seals and
baseline hashes help detect drift but share the agent-writable environment.
Review of recognized verification files does not establish semantic test
integrity. External state and ignored inputs may invalidate prior evidence;
request an explicit re-verify when that matters. No agent count guarantees
correctness. No claim of superiority over other frameworks is established.
