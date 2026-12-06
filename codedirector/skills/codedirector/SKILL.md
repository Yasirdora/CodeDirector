---
name: codedirector
description: Use for repository changes. Capture intent and protected promises, let the agent work, and report observed changes and verification evidence. Code Director is not a sandbox.
---

# Code Director

**Understand → agree → capture → work → verify.** Choose assurance before
editing based on risk, complexity and uncertainty, not agent count. Use
deterministic checks where sufficient. For security, data loss, public
contracts, consequential refactors or uncertain behavior, plan independent
verification or review before implementation; reassess on discovery. If
independence is unavailable, name the gap and seek human review. Do not
claim assurance you did not obtain.

1. **Understand.** Read relevant files or use `cdir map "<query>"` when the
   code is unfamiliar (`cdir why <symbol>` for impact). Do not index or map
   redundantly. Ask only if the answer changes the goal, protected behavior
   or risk. For a clear, low-risk request, state assumptions and use the
   user's existing authorization; do not ask for a second yes.
2. **Agree.** `cdir lock new "<exact words>" --goal "<observable outcome>"`
   with appropriate `--budget-files`, `--deny`, `--keep` and
   `--verify-command` (MCP: `lock_draft`/`lock_amend`). Budget is expected
   scope; DENY and KEEP are protected promises. Show goal, scope and
   promises briefly. Ask explicitly before material ambiguity, sensitive
   operations, new dependencies or changes to protected behavior. Never
   infer approval for a broader task. Activate via `cdir lock activate ID`
   (validates and seals; `lock check` is useful when diagnosing a draft).
3. **Work.** Use `cdir run ID -- <command>` or capture the baseline first
   with `cdir checkpoint ID`, use native editing tools, then `cdir verify ID`.
   Explore freely; keep final changes minimal. If discovery needs extra
   files, explain why and obtain approval for the expansion; do not bypass
   a DENY or KEEP clause. A failed experiment is not a reason to rebase.
   Preserve the original baseline across retries. Never weaken tests to pass;
   explain intentional check changes and review them independently.
4. **Report.** Use the report already emitted by `run`/`verify`, or
   `cdir report ID` if absent. Say what changed, which promises held, what
   was unexpected, which checks or evidence changed, and what is unchecked.
   Distinguish goal achievement, preservation and observed scope. Passing
   configured checks is not proof of every acceptance criterion. Offer recovery if needed; never
   undo without authorization.

Do not hand-edit a seal or change an approved contract without explicit
approval. Do not silently broaden scope, modify evidence, reset the baseline
or claim complete observation. No automatic rollback or sandbox guarantee.
