<div align="center">
  <img src="codedirector/brand/logo.svg" width="200" alt="Code Director logo" />
  <h1>Code Director</h1>
  <p><strong>Let your AI build. Know what changed.</strong></p>
</div>

<br />

> **Research preview.** Code Director is an experimental, local-first workflow I use to direct and verify AI coding agents under ordinary API limits. It is not a sandbox, a proven methodology, or a guarantee of software correctness.

AI agents can produce more change than a human can comfortably review. I want to understand what they changed, what stayed the same within the checked coverage, and what still needs judgment — without restricting every implementation decision or adding unnecessary process.

Code Director uses a CLI and MCP tools to capture the agreement, compare observed repository changes against a baseline and run configured checks. The agent remains free to investigate and experiment. The goal is proportionate assurance: use computation where it suffices, and independent reasoning or review where the risks warrant it. This is a workflow in development, not a claim that one approach or one agent is always enough.

**Freedom to experiment. Accountability for change. Honesty about uncertainty.** See the [research notes](research/assurance-preview.md) and [research background](research/research-background.md) for what we are testing and what remains open.

---

## ⚡ Installation

Code Director is packaged as an npm CLI tool. You can install it globally directly from the repository:

```bash
git clone https://github.com/yasirdora/codedirector.git
cd codedirector/codedirector
npm ci
npm run build
npm link
```

Once installed, you can use the `cdir` command anywhere.

---

## 🚀 Quick Usage

The core workflow is driven entirely by the `cdir` CLI. It can map your repository, evaluate observed scope changes, and run agreed verification checks.

**Basic Manual Flow:**
1. `cdir index` — builds a structural map of your codebase.
2. `cdir lock new "your prompt"` — drafts a Vibe Check contract; review its goal, expected scope and protected promises.
3. `cdir lock activate IL-0001` — validates and seals the authorized contract (use the actual returned ID).
4. `cdir run IL-0001 -- <command>` — captures the baseline, executes and verifies. For native edits, use `cdir checkpoint IL-0001` first and `cdir verify IL-0001` afterwards.
5. Read the emitted Change Report; `cdir report IL-0001` retrieves it again if needed.

**Using it with an AI Agent:**
Code Director is designed to verify work from AI agents without requiring a sandbox. You can plug it into any MCP-compatible agent by attaching its MCP server:
```bash
mcp add codedirector -- cdir mcp
```

For the complete command reference and detailed agent setup, see the **[CLI Documentation](./codedirector/README.md)**.

---

## 🧭 The Core Thesis

Code Director operates on two foundational layers:

1. **The Intent Layer**: Helps surface material ambiguity and record an agreed goal, expected scope and protected promises before editing.
2. **The Verification Layer**: Evaluates observed changes against a **Vibe Check** and reports the available evidence. It does not prevent all unauthorized actions or establish every property of the software.

The human states what must be true. Code Director checks what it can and distinguishes **Measured**, **Proven** (within a structural check), **Asserted** and **Unchecked** evidence. A passing harness is not proof of the free-text goal, nor a complete history of execution.

## 🏗️ Repository Architecture

This monorepo contains the three pillars of the Code Director ecosystem, alongside the original product blueprints.

### 📦 Components

* 🛡️ **[`codedirector/`](./codedirector/)**: The core CLI package. This contains the scope enforcement mechanisms, the verification engine, and the Vibe Check model.
* 🔬 **[`intent-experiment/`](./intent-experiment/)**: The testbed and evaluation harness. This environment runs the experimental loops for intent clarification, measuring how well the system detects ambiguity and asks clarifying questions.
* 📚 **[`research/`](./research/)**: The foundational research dossiers. Includes a deep market landscape study of 16 existing tools and comprehensive academic/open-source technical surveys.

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

## 📄 License

MIT. See [LICENSE](LICENSE).
