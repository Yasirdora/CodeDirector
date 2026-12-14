# Principles and background

The thinking behind Code Director. For what it does and how to try it, see the [README](../README.md).

## The core thesis

Code Director operates on two foundational layers:

1. **The Intent Layer**: Helps surface material ambiguity and record an agreed goal, expected scope and protected promises before editing.
2. **The Verification Layer**: Evaluates observed changes against a **Vibe Check** (the recorded agreement, called a Lock in the CLI) and reports the available evidence. It does not prevent all unauthorized actions or establish every property of the software.

The human states what must be true. Code Director checks what it can and distinguishes **Measured**, **Proven** (within a structural check), **Asserted** and **Unchecked** evidence. A passing harness is not proof of the free-text goal, nor a complete history of execution.

## Core principles

1. **Evidence over assertion.** Never claim a behavioral outcome without naming how it was checked.
2. **Preserve what matters.** Declare `KEEP` and `DENY` promises; test the supported properties and make deviations visible. Do not mistake detection for prevention.
3. **Format must not manufacture content.** No output contract may require a field the evidence cannot fill.
4. **Attention and compute are finite.** Use deterministic tools where sufficient; allocate intelligence and independent review according to risk, complexity and uncertainty.
5. **No silent redefinition of success.** Reuse evidence only within its stated basis; expose changed checks, approvals and unknowns.
6. **Research over dogma.** Treat these choices as hypotheses, publish limitations and negative results, and revise the workflow when evidence warrants it.

## Research philosophy

Going forward, I would hold Code Director to four standards: intellectual honesty, reproducibility, computational discipline and willingness to abandon our own ideas when evidence contradicts them.

We should never become so attached to our architecture that we stop questioning it.

Code Director is a workflow we use, a hypothesis we investigate, and a tool we improve through evidence. It is not a methodology everyone must follow.

*For detailed instructions on running the tools, reproducing the experiments, or reviewing the market studies, please navigate to the specific `README.md` files located inside each sub-directory.*

## Blueprints

The theoretical and architectural foundations of this project are detailed in the following documents. Every factual claim carries a citation to a source URL.

* **[CODE-DIRECTOR-v0.2.md](../CODE-DIRECTOR-v0.2.md)**: The historical v0.2 product blueprint. Merges the intent layer (doc A) with the verification layer (doc B).
* **[CODE-DIRECTOR.md](../CODE-DIRECTOR.md)**: The original v0.1 research and product blueprint.
