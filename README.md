<div align="center">
  <img src="codedirector/brand/logo.svg" width="200" alt="Code Director logo" />
  <h1>Code Director</h1>
  <p><strong>Human Intent → Verified Execution</strong></p>
</div>

<br />

> **Code Director** is a local-first CLI and MCP verification layer for coding agents. Let your agent build; understand the observed changes, preserved promises and unchecked behavior. It is not a sandbox.

Every agent on the market is racing to produce more change per minute. The binding constraint, however, is **how much change a human can afford to trust per minute.** Code Director raises the second number by mechanically discharging most of the reviewer's obligation and honestly naming the remainder.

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

The core workflow is driven entirely by the `cdir` CLI. It maps your repository, enforces scope boundaries, and verifies the agent's work. 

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

1. **The Intent Layer**: Formally detects ambiguity before acting and budgets the human's attention. The system establishes whether it actually understood what the human said *before* it writes a single line of code.
2. **The Verification Layer**: Compiles intent into an enforceable contract — an **Vibe Check** — and reports every outcome with typed evidence. 

The human states what must be true. The system finds out whether it is. Every change is reported with explicit, typed evidence: what was **Measured**, what was **Proven**, what is merely **Asserted**, and what remains **Unchecked**.

## 🏗️ Repository Architecture

This monorepo contains the three pillars of the Code Director ecosystem, alongside the definitive product blueprints.

### 📦 Components

* 🛡️ **[`codedirector/`](./codedirector/)**: The core CLI package. This contains the scope enforcement mechanisms, the verification engine, and the Vibe Check model.
* 🔬 **[`intent-experiment/`](./intent-experiment/)**: The testbed and evaluation harness. This environment runs the experimental loops for intent clarification, measuring how well the system detects ambiguity and asks clarifying questions.
* 📚 **[`research/`](./research/)**: The foundational research dossiers. Includes a deep market landscape study of 16 existing tools and comprehensive academic/open-source technical surveys.

### 📜 Blueprints

The theoretical and architectural foundations of this project are detailed in the following documents. Every factual claim carries a citation to a source URL.

* 📖 **[CODE-DIRECTOR-v0.2.md](./CODE-DIRECTOR-v0.2.md)**: The definitive v0.2 product blueprint. Merges the intent layer (doc A) with the verification layer (doc B).
* 📄 **[CODE-DIRECTOR.md](./CODE-DIRECTOR.md)**: The original v0.1 research and product blueprint.

---

## 📐 Core Principles

1. **Evidence over assertion.** Never claim a behavioral outcome without naming how it was checked.
2. **The negative space is the contract.** Every task carries an explicit `KEEP` set — what must *not* change. This is enforced, not encouraged.
3. **Format must not manufacture content.** No output contract may require a field the evidence cannot fill.
4. **Attention is a finite resource.** Optimize for confident decisions per unit of human attention.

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
