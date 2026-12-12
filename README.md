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

Code Director uses a CLI and MCP tools to capture the agreement, compare observed repository changes against a baseline and run configured checks. The agent remains free to investigate and experiment. The goal is proportionate assurance: use computation where it suffices, and independent reasoning or review where the risks warrant it. This is a workflow in development, not a claim that one approach or one agent is always enough.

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

Alternatively, `cdir run IL-0001 -- <command>` wraps an executable command, captures its baseline and emits the Change Report. `cdir report IL-0001` retrieves the report. An unchanged observed tree may reuse recorded checks; use `cdir verify` after external inputs change. Passing checks establish only the properties they actually exercise.

### Connect a coding agent

Configure your MCP-capable client to launch the installed `cdir mcp` command. For clients that accept an `mcpServers` JSON configuration:

```json
{
  "mcpServers": {
    "codedirector": { "command": "cdir", "args": ["mcp"] }
  }
}
```

The config location and syntax depend on your client; see [agent setup and CLI reference](codedirector/README.md), [Claude Code](codedirector/integrations/claude/CLAUDE.md) or [Gemini CLI](codedirector/integrations/gemini/README.md). The [agent skill](codedirector/skills/codedirector/SKILL.md) explains when to use the tools. No model API is required by the CLI itself. Avoid an additional sandbox or unnecessary orchestration; choose independent review when the risk warrants it.

### Try the research lab without npm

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

## 🧭 The Core Thesis

Code Director operates on two foundational layers:

1. **The Intent Layer**: Helps surface material ambiguity and record an agreed goal, expected scope and protected promises before editing.
2. **The Verification Layer**: Evaluates observed changes against a **Vibe Check** and reports the available evidence. It does not prevent all unauthorized actions or establish every property of the software.

The human states what must be true. Code Director checks what it can and distinguishes **Measured**, **Proven** (within a structural check), **Asserted** and **Unchecked** evidence. A passing harness is not proof of the free-text goal, nor a complete history of execution.

## 🏗️ Repository Architecture

This monorepo contains the three pillars of the Code Director ecosystem, alongside the original product blueprints.

### 📦 Components

* 🛡️ **[`codedirector/`](./codedirector/)**: The core CLI package. This contains observed scope classification, the verification engine, and the Vibe Check model.
* 🔬 **[`intent-experiment/`](./intent-experiment/)**: The testbed and evaluation harness. This environment runs the experimental loops for intent clarification, measuring how well the system detects ambiguity and asks clarifying questions.
* 📚 **[`research/`](./research/)**: The foundational research dossiers. Includes prior-art studies, the assurance preview, and the optional [Behavioral Verification Lab](research/behavior-lab/README.md).

### 📜 Blueprints

The theoretical and architectural foundations of this project are detailed in the following documents. Every factual claim carries a citation to a source URL.

* 📖 **[CODE-DIRECTOR-v0.2.md](./CODE-DIRECTOR-v0.2.md)**: The historical v0.2 product blueprint. Merges the intent layer (doc A) with the verification layer (doc B).
* 📄 **[CODE-DIRECTOR.md](./CODE-DIRECTOR.md)**: The original v0.1 research and product blueprint.

---

## 📐 Core Principles

1. **Evidence over assertion.** Never claim a behavioral outcome without naming how it was checked.
2. **Preserve what matters.** Declare `KEEP` and `DENY` promises; test the supported properties and make deviations visible. Do not mistake detection for prevention.
3. **Format must not manufacture content.** No output contract may require a field the evidence cannot fill.
4. **Attention and compute are finite.** Use deterministic tools where sufficient; allocate intelligence and independent review according to risk, complexity and uncertainty.
5. **No silent redefinition of success.** Reuse evidence only within its stated basis; expose changed checks, approvals and unknowns.
6. **Research over dogma.** Treat these choices as hypotheses, publish limitations and negative results, and revise the workflow when evidence warrants it.

---

## 🔬 Research Philosophy

Going forward, I would hold Code Director to four standards: intellectual honesty, reproducibility, computational discipline and willingness to abandon our own ideas when evidence contradicts them.

We should never become so attached to our architecture that we stop questioning it.

Code Director is a workflow we use, a hypothesis we investigate, and a tool we improve through evidence. It is not a methodology everyone must follow.

<br />

*For detailed instructions on running the tools, reproducing the experiments, or reviewing the market studies, please navigate to the specific `README.md` files located inside each sub-directory.*

---

## ⚖️ Disclaimer

This software is provided "as is", without warranty of any kind, express or implied. The author and contributors assume no responsibility or liability for any errors, issues, data loss, or consequences resulting from its use. Users are solely responsible for evaluating, testing, and verifying any operations or changes made with this tool.

## Release status and contributing

The package version is `0.4.6-rc.1`, a research-preview release candidate. A version number is not a certification; see the [release checklist](docs/release-preview.md) for what must pass before publishing. The CI badges show workflow status, not proof of software correctness.

Reproductions, small focused patches, independent evaluations and negative results are welcome. Explain the behavior or risk, show a failing case where possible, and report which checks you actually ran. Please keep dependency and inference overhead proportionate to the problem.

## 📄 License

MIT. See [LICENSE](LICENSE).
