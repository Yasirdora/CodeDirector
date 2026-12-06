# Changelog

## Unreleased — research preview and proportionate assurance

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
- Add research notes and regression coverage. No new dependencies or version bump.

## Unreleased — lean execution and accountable changes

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

No dependency additions or version bump. The full suite must pass before
publishing a release. Code Director is not a security sandbox or a complete
activity recorder: transient edits, external effects and some ignored paths
are outside the observed final delta.
