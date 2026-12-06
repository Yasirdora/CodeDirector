# Research background: accountable AI-assisted software engineering

**Status:** Research preview · **Reviewed:** 2026-12-06

Code Director is an experimental, local-first workflow I use under ordinary API limits. Its research question is whether explicit intent, observable changes and proportionate verification can improve the reliability of AI-assisted software development without unnecessary process or restricting legitimate experimentation.

This is a retrospective, selective reading of relevant primary research and engineering guidance, not a systematic literature review or evidence that Code Director already works better than alternatives. The sources below motivate and challenge our design; they do not endorse this project. Publication status and study settings matter. Findings are separated from our proposed applications.

## 1. Clarifying intent before implementation

**Research.** Mu et al., [ClarifyGPT: A Framework for Enhancing LLM-based Code Generation via Requirements Clarification][1] (FSE 2024; preprint 2023) use consistency among generated solutions to identify ambiguity, then ask targeted questions. The earlier preprint reports that GPT-4's pass@1 on MBPP-sanitized rose from 70.96% to 80.80% in an evaluation involving ten participants. It also reports improvements in automated experiments with simulated answers. These are primarily programming-problem benchmarks, not long-lived repositories or production change-management tasks.

**Implication for Code Director.** Record the intended outcome and protected behavior, not an unnecessarily detailed implementation plan. Ask when plausible interpretations have materially different consequences; otherwise state a reasonable assumption. Safe read-only investigation can resolve ambiguity without interrupting the user. Whether this approach beats direct prompting in real projects remains an empirical question. Measure missed necessary questions as well as unnecessary ones; reducing the latter alone is not success.

## 2. Agent coordination under finite budgets

**Research.** Kim et al., [Towards a Science of Scaling Agent Systems][2] (Google Research, Google DeepMind and MIT collaborators; preprint first posted December 2025, v3 April 2026) compare five coordination architectures across three model families. The expanded revision studies 260 configurations across six benchmarks under standardized computational conditions. The authors report diminishing returns from coordination as baseline capability rises, overhead on tool-intensive tasks, and greater error propagation in architectures without centralized verification. These patterns are task- and architecture-dependent; they are not a universal rule for agent count.

Cemri et al., [Why Do Multi-Agent LLM Systems Fail?][3] (NeurIPS 2025) analyze more than 1,600 annotated traces across seven systems. Their taxonomy contains 14 failure modes covering system design, misalignment between agents and verification. The dataset provides evidence of recurring coordination failures, not their universal frequency in every coding environment.

Xia et al., [Demystifying LLM-Based Software Engineering Agents][4] (FSE 2025), show that a comparatively simple localization, repair and validation pipeline can be competitive on the SWE-bench Lite benchmark. Historical benchmark performance and model-specific costs are not a current guarantee of superiority.

**Implication for Code Director.** Neither a single agent nor multiple agents should be an unconditional default. Choose implementation and assurance arrangements based on risk, uncertainty, separability of work, independence of evidence and available resources. Assess the need for independent review before execution; do not rely solely on an implementing agent to discover its own blind spots. Use deterministic tools for operations that do not require model judgment. Track total inference, repeated context acquisition, retries and verification time. An independent model may share the same assumptions as the first; independent tests, reviewers or execution environments provide different kinds of assurance.

## 3. Passing tests is not the same as delivering the request

**Research.** Ma, Kereopa-Yorke and Schultz, [Building to the Test: Coding Agents Deliver What You Check, Not What You Requested][5] (Microsoft Research, June 2026 preprint), study two coding agents implementing a reusable Angular data-table library. Across 18 runs with different access to a 222-test browser oracle, they find that near-perfect scores can coexist with the requested library being absent or unused, when the tested behavior is implemented directly in a demonstration. The study also uses structural checks and no-op ablations. This is a controlled, narrow experiment; the prevalence of the phenomenon in other tasks is unknown.

OpenAI's [February 2026 audit of SWE-bench Verified][6] reports material specification or test problems in 59.4% of 138 deliberately selected difficult tasks, and evidence of training-data exposure in tested frontier models. The sample was not random; this percentage is not an estimate for all benchmark tasks. The audit also illustrates that tests can reject valid solutions, not only accept inadequate ones.

**Implication for Code Director.** Distinguish goal achievement, preservation of existing behavior, scope compliance and integrity of verification. Connect each important claim to an explicit check, the artifact checked and the limits of coverage. A declaration-signature comparison establishes a specific structural property, not general behavioral equivalence. Exercise the real deliverable through its intended interface, and test that the check can detect a known-bad implementation when feasible. Independent acceptance checks should permit all valid solutions, not enforce an incidental implementation choice. A passing harness must not silently become proof of a free-text requirement.

## 4. Human oversight, recovery and the verification boundary

**Research and guidance.** Amershi et al., [Guidelines for Human-AI Interaction][7] (CHI 2019), propose 18 design guidelines, evaluated in several stages including a study with 49 design practitioners across 20 AI-enabled products. Relevant themes are communicating capabilities and limits, enabling correction, resolving uncertainty and explaining actions. This predates modern coding agents and does not directly validate a change report.

NIST's [Secure Software Development Framework, version 1.1][8] (SP 800-218, February 2022) recommends practices for protecting software from tampering, reviewing and testing software, and verifying release integrity. This is engineering guidance, not a controlled study of coding agents or a claim that Code Director conforms to the framework.

**Implication for Code Director.** The human-facing report should explain what changed, which protected properties were checked, which deviations require judgment and what remains unknown. Preserve the difference between observed repository state and an agent's explanation. Allow experimentation and explicit recovery without silently discarding user edits. Final Git differences do not capture all transient edits or external actions. Local hashes and approval seals help detect drift but do not establish an independent security boundary when the agent can write the same files. For higher assurance, separately controlled CI or another trusted verifier should bind results to the exact artifact and agreement. This does not require Code Director itself to sandbox the agent; users still need appropriate permissions and environmental isolation for consequential operations.

## 5. Productivity is an outcome, not a token count

**Research.** Becker et al., [Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer Productivity][9] (METR, July 2025), randomize AI access across 246 tasks performed by 16 experienced developers on familiar repositories. In that setting, AI assistance increased completion time by roughly one-fifth, despite developers believing it had helped them go faster. METR's [February 2026 follow-up][10] reports selection effects and difficulties measuring concurrent work, making its later estimate unreliable; the authors believe newer tools likely provide greater speedup, but cannot confidently quantify it from those data.

Conversely, Cui et al., [The Effects of Generative AI on High-Skilled Work: Evidence from Three Field Experiments with Software Developers][11] (Management Science, 2026), report a pooled 26.08% increase in completed tasks (standard error 10.3%) across experiments involving 4,867 developers. These are different settings and outcome measures; the estimate does not directly measure independently verified correctness or downstream maintenance cost.

**Implication for Code Director.** Optimize cost per correctly accepted change at a stated assurance level, including human review, inference, runtime, rework and regressions. Reduced instruction size, fewer agents or faster shell commands are intermediate measures, not proof of end-to-end benefit. Cache only evidence whose relevant inputs remain valid; environmental dependencies may require new checks even if repository content is unchanged. Never reduce required safeguards merely to meet an API budget: report the unverified outcome or request a decision if resources are insufficient.

## 6. What our own experiment establishes

The existing [intent experiment](../intent-experiment/EXPERIMENT.md) compares raw requests with an intent-clarification layer on nine paired fixture tasks, using the same GPT-4o coding harness and simulated user answers.

| Metric | Raw | Intent layer |
| --- | ---: | ---: |
| Mechanical success proxy | 7/9 | 9/9 |
| Unintended changes | 0 | 0 |
| Mean total tokens | 18,801 | 32,258 |
| Questions asked | 0/9 | 9/9 |
| Questions labeled unnecessary | 0 | 3 |

The pilot is encouraging on interpretation but contradicts the initial token-saving expectation (+72% tokens). The control could not ask questions by design. There is one trial per task per condition, a simulated user, small fixture repositories and a mechanical proxy rather than complete correctness. No regression-prevention effect was demonstrated because neither arm had unintended edits. We do not generalize this result to current models, larger repositories or the latest implementation.

## 7. Research agenda and falsifiable decisions

The next experiments should test the following claims, not assume them.

| Hypothesis | Comparison and outcome | What would challenge it |
| --- | --- | --- |
| Calibrated clarification improves intent alignment | Direct prompting with questions allowed vs. targeted clarification; independent acceptance, question precision/recall, total tokens | No reliable correctness benefit, or disproportionate interruptions and cost |
| Proportionate independent review improves assurance | Same-agent checks vs. independent reviewer vs. protected checks, stratified by risk at comparable budgets | No meaningful improvement in consequential defect detection, or excessive false alarms |
| Explicit preservation checks reduce regressions | Same tasks with and without declared invariants; hidden regression tests and review | Equal or worse preservation, or valid refactors incorrectly rejected |
| Evidence reuse saves work safely | Fresh checks vs. reuse on controlled source, agreement, fixture and environment changes | Stale evidence accepted, or negligible net savings |
| Outcome-oriented reports reduce human effort | Diff/test logs vs. evidence-linked reports; time and accuracy of accept/reject decisions | Faster reviews with more incorrect acceptances, or no measurable benefit |

Pin task inputs, starting commits, model versions, available tools and budget. Include clear and ambiguous requests, shared-module changes, hidden regressions and modified verification inputs. Separate the task author, implementing agent and grader where feasible. Keep acceptance tests fixed and inaccessible to the implementing agent in evaluation trials; use independent human judgment for subjective requirements. Repeat trials, report uncertainty and failures, and distinguish budget exhaustion from verified completion. Report raw counts and resource totals as well as cost per correct acceptance; the latter is undefined when no task succeeds. Use small exploratory runs before larger evaluations, and do not claim statistical certainty from a tiny pilot.

For current implementation hypotheses and limits, see [assurance-preview.md](assurance-preview.md). Research notes are human-facing documentation, not required agent context. Nothing in this review adds runtime prompts, model calls, dependencies or a mandatory development methodology.

## References

1. Mu et al. (2024). [ClarifyGPT: A Framework for Enhancing LLM-based Code Generation via Requirements Clarification][1]. FSE. [2023 preprint with reported experimental figures][12].
2. Kim et al. (2025; revised 2026). [Towards a Science of Scaling Agent Systems][2]. arXiv:2512.08296v3.
3. Cemri et al. (2025). [Why Do Multi-Agent LLM Systems Fail?][3]. NeurIPS, Datasets and Benchmarks Track.
4. Xia et al. (2025). [Demystifying LLM-Based Software Engineering Agents][4]. FSE. [Preprint][13].
5. Ma, Y., Kereopa-Yorke, B., & Schultz, B. (2026). [Building to the Test: Coding Agents Deliver What You Check, Not What You Requested][5]. arXiv:2606.28430.
6. OpenAI (2026-02-23). [Why SWE-bench Verified no longer measures frontier coding capabilities][6]. Research report.
7. Amershi et al. (2019). [Guidelines for Human-AI Interaction][7]. CHI.
8. NIST (2022). [Secure Software Development Framework (SSDF) Version 1.1][8]. SP 800-218.
9. Becker et al. (2025). [Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer Productivity][9]. arXiv:2507.09089.
10. Becker et al. (2026-02-24). [We are Changing our Developer Productivity Experiment Design][10]. METR research update.
11. Cui et al. (2026). [The Effects of Generative AI on High-Skilled Work: Evidence from Three Field Experiments with Software Developers][11]. Management Science.

[1]: https://doi.org/10.1145/3660810
[2]: https://arxiv.org/abs/2512.08296v3
[3]: https://papers.nips.cc/paper_files/paper/2025/hash/b1041e52d3be19f0a9bc491657488e4a-Abstract-Datasets_and_Benchmarks_Track.html
[4]: https://conf.researchr.org/details/fse-2025/fse-2025-research-papers/85/Demystifying-LLM-based-Software-Engineering-Agents
[5]: https://arxiv.org/abs/2606.28430v1
[6]: https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/
[7]: https://www.microsoft.com/en-us/research/publication/guidelines-for-human-ai-interaction/
[8]: https://csrc.nist.gov/pubs/sp/800/218/final
[9]: https://arxiv.org/abs/2507.09089
[10]: https://metr.org/blog/2026-02-24-uplift-update/
[11]: https://doi.org/10.1287/mnsc.2025.00535
[12]: https://arxiv.org/abs/2310.10996
[13]: https://arxiv.org/abs/2407.01489
