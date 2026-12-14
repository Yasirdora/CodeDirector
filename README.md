<div align="center">
  <img src="codedirector/brand/logo.svg" width="200" alt="Code Director logo" />
  <h1>Code Director</h1>
  <p><strong>Let your AI build. Know what changed.</strong></p>
  <a href="https://github.com/Yasirdora/CodeDirector/actions/workflows/ci.yml"><img src="https://github.com/Yasirdora/CodeDirector/actions/workflows/ci.yml/badge.svg" alt="Core CI"></a>
  <a href="https://github.com/Yasirdora/CodeDirector/actions/workflows/behavior-lab.yml"><img src="https://github.com/Yasirdora/CodeDirector/actions/workflows/behavior-lab.yml/badge.svg" alt="Behavioral research CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"></a>
</div>

<br />

> **Research preview.** Code Director is an experimental, local-first workflow I use to direct and verify AI coding agents under ordinary API limits. It is not a sandbox, a proven methodology, or a guarantee of software correctness.

AI agents can produce more change than a human can comfortably review. I want to understand what they changed, what stayed the same within the checked coverage, and what still needs judgment — without restricting every implementation decision or adding unnecessary process.

Code Director is a CLI (with optional MCP tools) that captures the agreement, compares observed repository changes against a baseline and runs configured checks. The agent remains free to investigate and experiment. The goal is proportionate assurance: use computation where it suffices, and independent reasoning or review where the risks warrant it.

**Freedom to experiment. Accountability for change. Honesty about uncertainty.** See the [research notes](research/assurance-preview.md) and [research background](research/research-background.md) for what we are testing and what remains open.

---

## See it work

A coding agent should be able to change the implementation without silently changing the agreement. Below is an excerpt from a **real run** of `npm run demo` (after `npm run build` in `codedirector/`). The agreement allows a change to `src/preview.cjs` only, forbids `src/export.cjs` and promises that the export output stays identical. The simulated agent fixes the preview but also edits the export:

```text
CHANGE REPORT · IL-0001 · verdict: FAILED
Said   "Render lowercase preview; preserve export"
Goal   Preview renders lowercase; export output stays identical

Changed files (2 changed · budget 2/1 files, 4/400 lines):
  ✗ src/export.cjs  DENIED (matches "src/export.cjs")
  ✓ src/preview.cjs  in-budget

Violations (3):
  ✗ DENY: src/export.cjs matches deny pattern "src/export.cjs"
  ✗ BUDGET: 2 files changed > maxFiles 1
  ✗ KEEP output-unchanged: output changed: sha256 0cbfb0019c41… → 779904b8efe4…

Checks (violations first):
  ✗ measured output-unchanged · node src/export.cjs — output changed: sha256 0cbfb0019c41… → 779904b8efe4…
  ✓ measured verifyCommand · node test/check.cjs — verifyCommand passed: node test/check.cjs

Nothing was reverted automatically — you decide:
  cdir undo            restore the checkpoint
```

The same demo also runs the in-scope version of the change, which is reported as `VERIFIED`. It uses the built CLI on disposable Git repositories; no agent, API key, LLM or real project is needed. CI runs it on every push and keeps the full output as a workflow artifact. Paths and timestamps are omitted above; the report also lists unchecked rungs and the acceptance criteria a human still judges.

The optional [Behavioral Verification Lab](research/behavior-lab/README.md) explores a separate question, recording how a local HTTP app responds before a change and comparing afterwards. Run `python3 research/behavior-lab/demo.py` to see it; it is research, not part of the CLI.

## Install and try the core CLI

Prerequisites: Git, Node.js 22 or 24 recommended (the package declares Node ≥20), and npm. The core suite targets Linux and macOS; Windows support is not established. The optional Python lab has its own Linux/macOS/Windows CI matrix.

```bash
git clone https://github.com/Yasirdora/CodeDirector.git
cd CodeDirector/codedirector
npm ci
npm run build
npm run demo
npm link  # optional, makes cdir available on PATH
```

Open your own **Git repository** only after trying the disposable demo. From that repository, draft a specific agreement (adjust the example paths for your project):

```bash
cdir lock new "Improve preview responsiveness; preserve export" \
  --goal "Faster preview, unchanged export output" \
  --budget-files src/preview.ts --deny src/export.ts
```

Review the generated YAML file, replace the draft assumptions and placeholders, and add appropriate `KEEP` clauses and a real verification command. The CLI proposes scope; it cannot infer all the user's intended behavior. Then use the returned ID:

```bash
cdir lock check IL-0001
cdir lock activate IL-0001
cdir checkpoint IL-0001
# Let your agent investigate and edit using its usual tools.
cdir verify IL-0001
```

Alternatively, `cdir run IL-0001 -- <command>` wraps an executable command, captures its baseline and emits the Change Report. `cdir report IL-0001` retrieves the report. An unchanged observed tree may reuse recorded checks; use `cdir verify` after external inputs change.

## How an agent uses it

The agent runs the same CLI from its shell; an MCP server is optional. Give it the [agent skill](codedirector/skills/codedirector/SKILL.md) (or the [Claude Code notes](codedirector/integrations/claude/CLAUDE.md)), and a change goes like this:

1. **You ask** for the change in your own words.
2. **The agent drafts the agreement** from them with `cdir lock new "<your words>" --goal … --budget-files … --deny … --keep … --verify-command …` and shows you the goal, scope and promises. A clear low-risk request already authorizes that exact task, so there is no second yes; sensitive work or wider scope needs your explicit approval.
3. **The agent works as usual:** `cdir lock activate ID`, `cdir checkpoint ID`, its own edits, then `cdir verify ID`.
4. **You read the Change Report:** what changed, which promises held and what is unchecked.

**What it costs.** In a small pilot (9 paired tasks), directed runs used 72% more tokens and reached 9/9 correct outcomes against 7/9 without Code Director. Neither group recorded unintended edits, so the pilot is not evidence that it prevents regressions, and the leaner current workflow has not yet been benchmarked. [Data and limitations](intent-experiment/EXPERIMENT.md).

### Optional: MCP tools

If your client prefers MCP, `cdir mcp` offers the same workflow as tools. For clients that accept an `mcpServers` JSON configuration:

```json
{
  "mcpServers": {
    "codedirector": { "command": "cdir", "args": ["mcp"] }
  }
}
```

The config location and syntax depend on your client; see [agent setup and CLI reference](codedirector/README.md) or [Gemini CLI](codedirector/integrations/gemini/README.md). No model API is required by the CLI itself.

## Try the research lab without npm

Python 3.10+ and its standard library are enough:

```bash
cd research/behavior-lab  # from the repository root
python3 -m unittest -v
python3 demo.py
python3 experiment.py
python3 external_experiment.py
```

The lab discovers candidate local GET/HEAD scenarios from OpenAPI and compares reviewed observations. It is opt-in and separate from the npm package. See [the research design and limitations](research/behavior-lab/RESEARCH.md).

---

## What's in this repo

- [`codedirector/`](./codedirector/): the CLI package — observed scope classification, the verification engine and the agreement (Lock) model. Full reference: [codedirector/README.md](codedirector/README.md).
- [`intent-experiment/`](./intent-experiment/): the evaluation harness, measuring how well the system detects ambiguity and asks clarifying questions.
- [`research/`](./research/): research dossiers, prior-art studies, the assurance preview and the optional [Behavioral Verification Lab](research/behavior-lab/README.md).

The thesis, core principles, research philosophy and original blueprints are in [docs/principles.md](docs/principles.md).

## Release status and contributing

The package version is `0.4.6-rc.1`, a research-preview release candidate; see the [release checklist](docs/release-preview.md) for what must pass before publishing.

Reproductions, small focused patches, independent evaluations and negative results are welcome. Explain the behavior or risk, show a failing case where possible, and report which checks you actually ran. Please keep dependency and inference overhead proportionate to the problem.

## Disclaimer

This software is provided "as is", without warranty of any kind, express or implied. The author and contributors assume no responsibility or liability for any errors, issues, data loss, or consequences resulting from its use. Users are solely responsible for evaluating, testing, and verifying any operations or changes made with this tool.

## License

MIT. See [LICENSE](LICENSE).
