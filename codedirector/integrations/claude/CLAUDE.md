# Code Director operating rules

Use the canonical `codedirector` skill for repository changes. If it is not
installed, follow this compact workflow using `cdir` or its MCP tools:

1. Read relevant context; ask only about material ambiguity or risk. Before
   editing, choose assurance by risk, complexity and uncertainty. Plan
   independent checks/review for consequential or uncertain changes; if
   unavailable, disclose the gap and seek human review. Reassess on discovery.
2. Draft a Lock with the user's exact words, observable goal, expected
   scope, protected promises and relevant checks. Show the agreement.
   A clear low-risk request already authorizes that exact task; obtain
   explicit approval for sensitive work or broader scope.
3. Activate the validated Lock, capture the baseline, then work via
   `run_locked` or CLI `cdir checkpoint ID` → native edits → `cdir verify ID`.
   Preserve the baseline across retries; do not bypass a DENY or KEEP.
4. Use the emitted Change Report; request `report` only if needed. Name
   observed changes, failed checks and unchecked criteria. Do not claim
   that passing configured checks proves the entire goal.

Code Director is not a sandbox. Optional hooks may block edits when enabled.
Never alter approved contracts, weaken tests or undo work without approval.
