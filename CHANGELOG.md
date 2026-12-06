# Changelog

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
