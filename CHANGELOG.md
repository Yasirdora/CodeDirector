# Changelog

## 0.4.6-rc.1 — research preview candidate

- Publish the opt-in Behavioral Verification Lab: local HTTP scenario discovery,
  repeated observations, differential receipts, explicit exclusions and baseline
  integrity binding. No model calls or added npm dependencies.
- Reject ambiguous Content-Length and unsupported/conflicting Transfer-Encoding
  rather than treating repeatable ambiguous responses as stable evidence.
- Add actual CLI-driven lab demo, two framing regression cases, and a cross-target
  experiment using CPython's static-file handler with synthetic inputs.
- Streamline onboarding and add CI badges, reproducible core CLI demonstration,
  updated Node 24-based GitHub Actions, a Linux/macOS core matrix and a separate
  Linux/macOS/Windows lab matrix. Platform support is pending CI results.
- Align npm manifest and lockfile version metadata. No dependency changes.

The candidate includes the two earlier sets of changes below. The lab tests and
controlled experiments are local evidence only; core build and cross-platform
CI must pass before publishing. See [release checklist](docs/release-preview.md).

## Unreleased — behavioral verification research lab

- Add an optional standard-library Python prototype for local HTTP characterization,
  candidate discovery from OpenAPI and differential observations. Bind baselines
  to the reviewed manifest and verifier; report matches, differences and uncertainty
  separately. No core CLI/schema change, agent API calls or npm dependencies.
- Include a synthetic reference service, reproducible controls, regression tests,
  limitations and independent CI job. Not a general behavior-discovery system.

### Included — research preview and proportionate assurance

- Position Code Director as an evolving workflow, not a finished methodology.
  Select assurance before implementation by risk, complexity and uncertainty;
  independent review is expected for consequential changes, not postponed
  until the implementing agent reports failure. No automatic agent fan-out.
- Bind reusable verification results to the goal, acceptance criteria, KEEP
  clauses and verification command/settings. An old or changed agreement
  triggers fresh checks; scope-only amendments can still reuse prior checks.
- Ordinary Lock saves no longer refresh approval. Current reports validate
  seals even when reusing checks and refuse stale status writes. Runs record
  agreement drift and preserve the edited agreement instead of overwriting it.
- Clearly separate goal judgment from checked promises; unsupported held
  claims are not counted as evidenced passes. Flag changes to recognized
  verification inputs as review signals, not proof of weakened tests.
- Add research notes and regression coverage. No new dependencies in that iteration.

### Included — lean execution and accountable changes

- Reduce unnecessary clarification, repeated mapping and duplicate report requests.
  A clear, low-risk request authorizes that exact task; protected changes and
  scope expansion still require explicit approval. The agreement and baseline
  remain mandatory before edits.
- Keep Code Director model-independent and non-sandboxing. Native edits are
  supported after `cdir checkpoint ID`, followed by `cdir verify ID`.
- Reuse the Git prefix and committed-path scan during change classification;
  use indexed membership for hidden paths and reuse the classified delta for
  line counts. Retain the final post-verification snapshot.
- Correct Git-root path handling for nested project roots, including hidden
  paths, pre-existing dirty ancestor files, probe restoration and undo.
- `--allow-expand` now waives budget overruns only. Explicit DENY, KEEP and
  required-check violations remain failures. An expanded attempt does not
  authorize a subsequently changed tree. Rejudging historical attempts uses
  this stricter policy; their recorded run files are not rewritten.
- Reports lead with observed changes, recorded violations and remaining
  acceptance criteria instead of implying that passing checks proves the goal.
  Existing Lock/report schemas and CLI commands remain unchanged.
- Add regression cases and GitHub Actions for the existing build/test suite.

No dependency additions in that iteration. The full suite must pass before
publishing a release. Code Director is not a security sandbox or a complete
activity recorder: transient edits, external effects and some ignored paths
are outside the observed final delta.
