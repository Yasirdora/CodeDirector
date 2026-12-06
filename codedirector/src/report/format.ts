/**
 * Change Report renderers: calm, dense terminal output (default), PR-postable
 * markdown, and deterministic JSON. Markers carry meaning: ✓ held · ✗
 * violated · ? unchecked · ! asserted finding.
 */

import { stepTimesLine } from "../verify/steps";
import { stableStringify } from "../core/store";
import { VerificationItem } from "../verify/types";
import { runningNowLine } from "../run/claim";
import { ChangeReport } from "./report";

const MARK: Record<VerificationItem["verdict"], string> = { held: "✓", violated: "✗", unchecked: "?" };

/** Violations first, then held claims; original (ladder) order within each. */
function orderedChecked(items: VerificationItem[]): VerificationItem[] {
  const violated = items.filter((i) => i.verdict === "violated");
  const held = items.filter((i) => i.verdict === "held");
  return [...violated, ...held];
}

// ---------------------------------------------------------------------
// Plain-language summary

function plural(n: number, one: string, many?: string): string {
  return n === 1 ? `${n} ${one}` : `${n} ${many ?? one + "s"}`;
}

/**
 * One-glance summary, generated from the same data the detail below renders
 * (blueprint's depth principle applied to the product itself). Register:
 * competent colleague. Hard rule: the word "verified" appears only when the
 * report's verdict is verified. That verdict concerns recorded checks,
 * not complete goal achievement or unobserved effects.
 */
export function summarizeReport(report: ChangeReport): string {
  const sentences: string[] = [];
  const held = report.items.filter((i) => i.verdict === "held" && (i.evidenceClass === "proven" || i.evidenceClass === "measured") && i.artifactRef);
  const violatedItems = report.items.filter((i) => i.verdict === "violated");
  const unchecked = report.items.filter((i) => i.verdict === "unchecked");
  const outOfScope = report.changed.filter((c) => c.class !== "in-budget");
  const scopeFailures = outOfScope.filter((c) => c.class === "denied" ||
    report.violations.includes(`OUT-OF-BUDGET: ${c.path} is not in budget.files`));
  // A closed lock's tree belongs to the lock that took over; `cdir undo`
  // restores the LATEST checkpoint, which is that lock's. Never offer it here.
  const undoHint = report.closedBy ? "" : "Nothing was reverted — run `cdir undo` to restore.";

  // 1. A closed lock is history before anything else: the reader must know
  // that what follows is what was recorded, not a fresh judgment.
  if (report.closedBy) {
    sentences.push(
      `Shown as last recorded: ${report.closedBy.lockId} has started since, and the tree is that lock's to answer for now.`,
    );
  }

  // Then the outcome — labelled as recorded on a closed lock.
  const failure = (text: string) => (undoHint === "" ? text : `${text} ${undoHint}`);
  let outcome: string;
  if (report.verdict === "incomplete") {
    outcome = `Not verified — ${report.incompleteReason ?? "the scope could not be judged"}.`;
  } else if (report.verdict === "verified") {
    outcome = "No recorded violations — review the evidence and remaining criteria below.";
  } else if (scopeFailures.length > 0) {
    const first = scopeFailures.find((c) => c.class === "denied") ?? scopeFailures[0];
    const what =
      first.class === "denied"
        ? `${first.path} is off-limits`
        : `${first.path} was outside the agreed scope`;
    const more = scopeFailures.length > 1 ? ` (${scopeFailures.length - 1} more below)` : "";
    outcome = failure(`Blocked: ${what}${more}.`);
  } else if (violatedItems.length > 0) {
    outcome = failure(`Blocked: ${violatedItems[0].subject} — ${violatedItems[0].detail}.`);
  } else if (report.violations.length > 0) {
    outcome = failure(`Blocked: ${report.violations[0]}.`);
  } else {
    outcome = failure("The command itself failed.");
  }
  sentences.push(report.closedBy ? `Last recorded: ${outcome}` : outcome);

  // 2. Scope.
  if (report.changed.length > 0) {
    if (outOfScope.length === 0) {
      const names = report.changed.map((c) => c.path);
      sentences.push(
        names.length <= 3
          ? `Observed changes: ${names.join(", ")} (within the agreed scope).`
          : `Observed ${plural(names.length, "changed file")}, all within the agreed scope.`,
      );
    } else {
      const outside = outOfScope.length === 1 ? "1 was" : `${outOfScope.length} were`;
      sentences.push(
        `${plural(report.changed.length, "file")} changed in total; ${outside} outside or off-limits.`,
      );
    }
  }

  // 3. Checked promises.
  if (held.length > 0) {
    sentences.push(`${plural(held.length, "promise")} held (checked).`);
  }

  // 4. A passing harness is not proof of the free-text user goal.
  sentences.push("Goal achievement requires judgment beyond the recorded checks.");
  const unsupported = report.items.filter((i) => i.verdict === "held" && !held.includes(i));
  const judgmentItems = [...unchecked.map((i) => i.reason ?? i.detail),
    ...unsupported.map((i) => `${i.subject} — no supported evidence of a pass`), ...report.accept];
  if (judgmentItems.length > 0) {
    const named = judgmentItems.slice(0, 2).join("; ");
    const more = judgmentItems.length > 2 ? `; +${judgmentItems.length - 2} more` : "";
    sentences.push(
      `${judgmentItems.length === 1 ? "1 thing needs" : `${judgmentItems.length} things need`} your judgment: ${named}${more}.`,
    );
  }

  // 5. Incidental observations.
  if (report.findings.length > 0) {
    sentences.push(`${plural(report.findings.length, "observation")} noted along the way (not verified).`);
  }

  return sentences.join(" ");
}

/**
 * Why a closed lock's report is its last attempt — one wording for the
 * terminal and for markdown, after the label each puts in front of it.
 */
function closedNote(closedBy: NonNullable<ChangeReport["closedBy"]>): string {
  return (
    `${closedBy.lockId}, which started ${closedBy.capturedAt} — after this lock's last attempt. ` +
    `The tree since then is that lock's to answer for: nothing here was judged again, and this lock's status is as it was.`
  );
}

/**
 * The one line that says whether the attempt's checks were shown or run now.
 * The same words in the terminal report and in markdown.
 */
export function checksSourceLine(source: NonNullable<ChangeReport["checksFrom"]>): string {
  const clock = clockTime(source.at);
  if (source.reused) {
    return `Checks from attempt ${source.attempt} (${clock}), tree unchanged since — nothing re-run`;
  }
  switch (source.reason) {
    case "reverify":
      return `Re-verify requested — checks re-run now (attempt ${source.attempt}, ${clock})`;
    case "no-checks":
      return `Attempt ${source.attempt} (${clock}) recorded no checks — checks re-run now`;
    case "no-after-hashes":
      return `Attempt ${source.attempt} (${clock}) recorded no after-state hashes — checks re-run now`;
    case "agreement-changed":
      return `Verification agreement changed or was not recorded for attempt ${source.attempt} (${clock}) — checks re-run now`;
    case "baseline-moved":
      return `The task baseline moved since attempt ${source.attempt} (${clock}) — checks re-run now`;
    case "no-baseline":
      return `No task baseline — checks re-run now (attempt ${source.attempt}, ${clock})`;
    case "running":
      return `Attempt ${source.attempt} (${clock}) — another run holds the root, so its checks were not re-run`;
    default:
      return `Tree changed since attempt ${source.attempt} (${clock}) — checks re-run now`;
  }
}

/** HH:MM in the machine's local time; the raw stamp when it cannot be read. */
function clockTime(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  return `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------
// Terminal

export function formatReport(report: ChangeReport): string {
  const lines: string[] = [];
  if (report.running) lines.push(runningNowLine(report.running));
  if (report.staleClaim) lines.push(report.staleClaim);
  lines.push(summarizeReport(report));
  lines.push(``);
  lines.push(`CHANGE REPORT · ${report.lockId} · verdict: ${report.verdict.toUpperCase()}`);
  lines.push(`Said   "${report.utterance}"`);
  lines.push(`Goal   ${report.goal}`);
  if (report.view === "attempt") {
    lines.push(`Basis  attempt ${report.attemptId ?? "(unnumbered)"} as recorded`);
  } else if (report.taskBaselineCapturedAt) {
    lines.push(`Basis  current tree vs task baseline (captured ${report.taskBaselineCapturedAt})`);
  } else {
    lines.push(`Basis  current tree (no task baseline — scope not judged)`);
  }
  if (report.closedBy) lines.push(`Closed by ${closedNote(report.closedBy)}`);
  if (report.checksFrom) lines.push(checksSourceLine(report.checksFrom));
  if (report.command) {
    lines.push(
      `Run    ${report.command.join(" ")} · record ${report.runRecordPath ?? "(unknown)"}`,
    );
  }
  if (report.baselinePath) lines.push(`Base   ${report.baselinePath}`);

  lines.push(``);
  if (report.changed.length === 0 && !report.budget) {
    lines.push(`Changed files: (no task baseline — scope not judged)`);
  } else {
    const b = report.budget;
    lines.push(
      `Changed files (${report.changed.length} changed` +
        (b ? ` · budget ${b.filesChanged}/${b.maxFiles} files, ${b.linesChanged}/${b.maxLines} lines` : "") +
        `):`,
    );
    for (const c of report.changed) {
      const mark = c.class === "denied" ? "✗" : c.class === "out-of-budget" ? "~" : "✓";
      const tag =
        c.class === "denied"
          ? `DENIED (matches "${c.matchedDeny}")`
          : c.class === "out-of-budget"
            ? "OUT-OF-BUDGET"
            : "in-budget";
      lines.push(`  ${mark} ${c.path}  ${tag}`);
    }
  }

  lines.push(``);
  if (report.violations.length === 0) {
    lines.push(`Violations: none`);
  } else {
    lines.push(`Violations (${report.violations.length}):`);
    for (const v of report.violations) lines.push(`  ✗ ${v}`);
  }

  const checked = orderedChecked(report.items.filter((i) => i.verdict !== "unchecked"));
  const unchecked = report.items.filter((i) => i.verdict === "unchecked");

  lines.push(``);
  if (checked.length === 0) {
    lines.push(`Checks: none ran`);
  } else {
    lines.push(`Checks (violations first):`);
    for (const i of checked) {
      lines.push(`  ${MARK[i.verdict]} ${i.evidenceClass.padEnd(8)} ${i.subject} — ${i.detail}`);
      if (i.steps) lines.push(`             times: ${stepTimesLine(i.steps)}`);
      if (i.artifactRef) lines.push(`             artifact: ${i.artifactRef}`);
    }
  }

  // The Unchecked bucket is always visible — naming it honestly is the feature.
  lines.push(``);
  if (unchecked.length === 0) {
    lines.push(`Unchecked: no unchecked items recorded (not a claim of complete coverage)`);
  } else {
    lines.push(`Unchecked (${unchecked.length}) — named, not silently dropped:`);
    for (const i of unchecked) {
      lines.push(`  ? ${i.subject} — ${i.reason ?? i.detail}`);
      if (i.steps) lines.push(`             times: ${stepTimesLine(i.steps)}`);
    }
  }

  // Acceptance criteria are the human's half; rendered everywhere, gating nothing.
  if (report.accept.length > 0) {
    lines.push(``);
    lines.push(`Acceptance criteria (human judges):`);
    for (const a of report.accept) lines.push(`  · ${a}`);
  }

  if (report.findings.length > 0) {
    lines.push(``);
    lines.push(`Findings (asserted — observed, not verified):`);
    for (const f of report.findings) lines.push(`  ! ${f.text}`);
  }

  lines.push(``);
  const c = report.counts;
  lines.push(`Counts: proven ${c.proven} · measured ${c.measured} · asserted ${c.asserted} · unchecked ${c.unchecked}`);
  return lines.join("\n");
}

// ---------------------------------------------------------------------
// Markdown (PR-postable)

export function formatReportMarkdown(report: ChangeReport): string {
  const lines: string[] = [];
  if (report.running) lines.push(runningNowLine(report.running));
  if (report.staleClaim) lines.push(report.staleClaim);
  lines.push(`# Change Report · ${report.lockId} · **${report.verdict.toUpperCase()}**`);
  lines.push(``);
  lines.push(`**${summarizeReport(report)}**`);
  lines.push(``);
  lines.push(`> "${report.utterance}"`);
  lines.push(``);
  lines.push(`- **Goal:** ${report.goal}`);
  if (report.view === "attempt") {
    lines.push(`- **Basis:** attempt \`${report.attemptId ?? "(unnumbered)"}\` as recorded`);
  } else if (report.taskBaselineCapturedAt) {
    lines.push(`- **Basis:** current tree vs task baseline (captured ${report.taskBaselineCapturedAt})`);
  }
  if (report.closedBy) lines.push(`- **Closed by:** ${closedNote(report.closedBy)}`);
  if (report.checksFrom) lines.push(`- **Checks:** ${checksSourceLine(report.checksFrom)}`);
  if (report.command) lines.push(`- **Run:** \`${report.command.join(" ")}\` (record: \`${report.runRecordPath ?? "?"}\`)`);
  if (report.baselinePath) lines.push(`- **Baseline:** \`${report.baselinePath}\``);
  lines.push(`- **Evidence counts:** proven ${report.counts.proven} · measured ${report.counts.measured} · asserted ${report.counts.asserted} · unchecked ${report.counts.unchecked}`);

  if (report.budget || report.changed.length > 0) {
    lines.push(``);
    lines.push(`## Changed files`);
    lines.push(``);
    if (report.budget) {
      const b = report.budget;
      lines.push(`Budget: ${b.filesChanged}/${b.maxFiles} files, ${b.linesChanged}/${b.maxLines} lines.`);
      lines.push(``);
    }
    lines.push(`| file | classification |`);
    lines.push(`|---|---|`);
    for (const c of report.changed) {
      const tag = c.class === "denied" ? `**denied** (\`${c.matchedDeny}\`)` : c.class === "out-of-budget" ? "**out-of-budget**" : "in-budget";
      lines.push(`| \`${c.path}\` | ${tag} |`);
    }
  }

  lines.push(``);
  lines.push(`## Violations`);
  lines.push(``);
  if (report.violations.length === 0) {
    lines.push(`None.`);
  } else {
    for (const v of report.violations) lines.push(`- ✗ ${v}`);
  }

  const checked = orderedChecked(report.items.filter((i) => i.verdict !== "unchecked"));
  const unchecked = report.items.filter((i) => i.verdict === "unchecked");

  lines.push(``);
  lines.push(`## Checks`);
  lines.push(``);
  if (checked.length === 0) {
    lines.push(`No checks ran.`);
  } else {
    lines.push(`| result | evidence | check | detail | artifact |`);
    lines.push(`|---|---|---|---|---|`);
    for (const i of checked) {
      lines.push(
        `| ${MARK[i.verdict]} ${i.verdict} | ${i.evidenceClass} | ${i.subject} | ${i.detail}${i.steps ? ` — times: ${stepTimesLine(i.steps)}` : ""} | ${i.artifactRef ? `\`${i.artifactRef}\`` : "—"} |`,
      );
    }
  }

  lines.push(``);
  lines.push(`## Unchecked`);
  lines.push(``);
  if (unchecked.length === 0) {
    lines.push(`No unchecked items recorded (not a claim of complete coverage).`);
  } else {
    for (const i of unchecked) {
      lines.push(`- ? **${i.subject}** — ${i.reason ?? i.detail}${i.steps ? ` — times: ${stepTimesLine(i.steps)}` : ""}`);
    }
  }

  if (report.accept.length > 0) {
    lines.push(``);
    lines.push(`## Acceptance criteria (human judges)`);
    lines.push(``);
    for (const a of report.accept) lines.push(`- ${a}`);
  }

  if (report.findings.length > 0) {
    lines.push(``);
    lines.push(`## Findings (asserted)`);
    lines.push(``);
    for (const f of report.findings) lines.push(`- ! ${f.text}`);
  }

  lines.push(``);
  lines.push(`_Generated by Code Director. Asserted = claimed without a differential check; Unchecked = no check exists or could run._`);
  return lines.join("\n");
}

// ---------------------------------------------------------------------
// JSON (deterministic)

export function formatReportJson(report: ChangeReport): string {
  return stableStringify(report);
}
