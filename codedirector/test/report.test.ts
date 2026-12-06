/**
 * Change Report tests: content contract (utterance verbatim, classifications,
 * artifact references, Unchecked bucket always visible, findings labeled
 * asserted, footer counts), the schema-enforced artifact downgrade rule,
 * status transitions, and the three output formats.
 */

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { buildIndex } from "../src/core/builder";
import { draftLock } from "../src/lock/draft";
import { loadLock, saveLock } from "../src/lock/store";
import { sealLock } from "../src/lock/seal";
import { VibeCheck, KeepClause } from "../src/lock/types";
import { RunError, ensureTaskBaseline, listRunRecords, runWithLock } from "../src/run/run";
import { scopeViolations } from "../src/run/classify";
import { ReportError, buildReport, closingLock, finalizeLockStatus } from "../src/report/report";
import { loadTaskBaseline, rebaseTaskBaseline } from "../src/run/baseline";
import { formatReport, formatReportJson, formatReportMarkdown, summarizeReport } from "../src/report/format";
import { enforceArtifactRule, VerificationItem } from "../src/verify/types";
import { stableStringify } from "../src/core/store";
import { checkpointsPath } from "../src/checkpoint";
import { git, makeGitRepo } from "./helpers";

const NODE = process.execPath;
/** dist/src/cli.js once built — the compiled tests live in dist/test. */
const CLI = path.join(__dirname, "..", "src", "cli.js");
const append = (file: string, text: string) =>
  `require("fs").appendFileSync(${JSON.stringify(file)},${JSON.stringify(text)})`;

const FILES = {
  "src/math.js": `export function add(a, b) { return a + b; }\n`,
  "src/untested.js": `export function shout(s) { return s.toUpperCase(); }\n`,
  "test/math.test.js":
    `import test from "node:test";\nimport assert from "node:assert/strict";\n` +
    `import { add } from "../src/math.js";\ntest("add works", () => assert.equal(add(2, 3), 5));\n`,
};

async function setup(keep: KeepClause[], customize?: (lock: VibeCheck) => void): Promise<{ root: string; lock: VibeCheck }> {
  const root = makeGitRepo(FILES);
  const { index } = await buildIndex(root);
  const { lock } = draftLock(root, index, "make math faster", {
    now: "2026-09-11T00:00:00.000Z",
    createdBy: "test",
  });
  lock.keep = keep;
  lock.budget = { files: ["src/math.js", "src/untested.js"], symbols: [], maxFiles: 3, maxLines: 400 };
  lock.change = "math internals only";
  lock.goal = "same behavior, faster";
  customize?.(lock);
  lock.status = "active";
  saveLock(root, lock);
  sealLock(root, lock);
  return { root, lock };
}

/** A second lock on the same repository, drafted once the first has run. */
async function laterLock(root: string, files: string[]): Promise<VibeCheck> {
  const { index } = await buildIndex(root);
  const { lock } = draftLock(root, index, "tidy the other file", {
    now: "2026-09-12T00:00:00.000Z",
    createdBy: "test",
  });
  lock.keep = [];
  lock.budget = { files, symbols: [], maxFiles: 3, maxLines: 400 };
  lock.change = "the other file only";
  lock.goal = "tidy";
  lock.status = "active";
  saveLock(root, lock);
  sealLock(root, lock);
  return lock;
}

/** Re-approve a Lock after editing it, the way a human would. */
function reseal(root: string, edit: (lock: VibeCheck) => void): VibeCheck {
  const lock = loadLock(root, "IL-0001")!;
  edit(lock);
  saveLock(root, lock);
  sealLock(root, lock);
  return lock;
}

test("rejudge: raising a ceiling clears a recorded overage, command not re-run", async () => {
  const { root, lock } = await setup([], (l) => {
    l.budget.maxLines = 1;
  });
  await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// a\n// b\n// c\n")], {
    stdio: "pipe",
  });

  const before = await buildReport(root, lock.id);
  assert.equal(before.verdict, "failed");
  assert.ok(
    before.violations.some((v) => v.includes("maxLines 1")),
    before.violations.join("; "),
  );

  reseal(root, (l) => {
    l.budget.maxLines = 400;
  });

  const after = await buildReport(root, lock.id);
  assert.equal(after.verdict, "verified", after.violations.join("; "));
  assert.equal(after.budget!.maxLines, 400, "the report shows the ceiling that now applies");
  assert.equal(
    after.budget!.linesChanged,
    before.budget!.linesChanged,
    "the measurement is carried over, not re-derived",
  );
});

test("rejudge: widening the budget clears a recorded out-of-budget", async () => {
  const { root, lock } = await setup([], (l) => {
    l.budget.files = ["src/math.js"];
  });
  await runWithLock(root, lock.id, [NODE, "-e", append("src/untested.js", "// x\n")], {
    stdio: "pipe",
  });

  const before = await buildReport(root, lock.id);
  assert.ok(before.violations.some((v) => v.includes("OUT-OF-BUDGET: src/untested.js")));

  reseal(root, (l) => {
    l.budget.files = ["src/math.js", "src/untested.js"];
  });

  const after = await buildReport(root, lock.id);
  assert.ok(!after.violations.some((v) => v.includes("OUT-OF-BUDGET")), after.violations.join("; "));
  assert.equal(
    after.changed.find((c) => c.path === "src/untested.js")!.class,
    "in-budget",
    "the classification itself is re-derived, not only the verdict",
  );
});

test("rejudge: a deny added after the fact refuses a run that was clean", async () => {
  const { root, lock } = await setup([]);
  await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// x\n")], { stdio: "pipe" });
  assert.equal((await buildReport(root, lock.id)).verdict, "verified");

  reseal(root, (l) => {
    l.deny = ["src/math.js"];
  });

  const after = await buildReport(root, lock.id);
  assert.equal(after.verdict, "failed", "the rejudge can convict, not only acquit");
  assert.ok(after.violations.some((v) => v.startsWith("DENY: src/math.js")));
});

test("rejudge: the scope wording is produced in one place", () => {
  assert.deepEqual(
    scopeViolations(
      [
        { path: "a.ts", status: "M", class: "out-of-budget" },
        { path: "b.ts", status: "M", class: "denied", matchedDeny: "b.*" },
      ],
      { filesChanged: 2, maxFiles: 1, linesChanged: 9, maxLines: 5 },
    ),
    [
      "OUT-OF-BUDGET: a.ts is not in budget.files",
      'DENY: b.ts matches deny pattern "b.*"',
      "BUDGET: 2 files changed > maxFiles 1",
      "BUDGET: 9 lines changed > maxLines 5",
    ],
  );
});

test("report: full content contract on a clean run", async () => {
  const { root, lock } = await setup([
    { kind: "api-unchanged", symbols: ["src/math.js#add"] },
    { kind: "tests-pass", glob: "test/*.test.js" },
    { kind: "custom", text: "code stays readable" },
  ]);
  const outcome = await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// faster\n")], { stdio: "pipe" });
  assert.equal(outcome.exitCode, 0);

  const report = await buildReport(root, lock.id, {
    verification: outcome.record.verification,
    run: outcome.record,
    runRecordPath: outcome.recordPath,
  });

  assert.equal(report.verdict, "verified");
  assert.equal(report.utterance, "make math faster", "utterance verbatim");
  assert.equal(report.changed.length, 1);
  assert.equal(report.changed[0].class, "in-budget");
  assert.ok(report.budget, "budget present");
  assert.ok(report.items.every((i) => i.verdict !== "held" || i.evidenceClass === "asserted" || i.artifactRef),
    "every held claim carries an artifact reference");
  assert.ok(report.counts.unchecked >= 1, "custom clause in the unchecked bucket");
  assert.equal(report.counts.proven, 1);
  assert.equal(report.counts.measured, 1);

  const text = formatReport(report);
  assert.ok(text.includes(`Said   "make math faster"`));
  assert.ok(text.includes("verdict: VERIFIED"));
  assert.ok(text.includes("Violations: none"));
  assert.ok(/Unchecked \(\d+\)/.test(text), "unchecked bucket visible");
  assert.ok(text.includes("human judges"), "unchecked reason visible");
  assert.ok(text.includes("Counts: proven 1 · measured 1"), "footer counts");
  assert.ok(text.includes("artifact:"), "artifact references rendered");
});

test("report: violations first, and a failed verdict updates the lock", async () => {
  const { root, lock } = await setup([
    { kind: "api-unchanged", symbols: ["src/math.js#add"] },
    { kind: "tests-pass", glob: "test/*.test.js" },
  ]);
  const breakSig =
    'const fs=require("fs");fs.writeFileSync("src/math.js",fs.readFileSync("src/math.js","utf8").replace("add(a, b)","add(a, b, c)"))';
  const outcome = await runWithLock(root, lock.id, [NODE, "-e", breakSig], { stdio: "pipe" });
  assert.equal(outcome.exitCode, 1);

  const report = await buildReport(root, lock.id, {
    verification: outcome.record.verification,
    run: outcome.record,
    runRecordPath: outcome.recordPath,
  });
  assert.equal(report.verdict, "failed");
  assert.ok(report.violations.length > 0);

  // violations render before held claims
  const text = formatReport(report);
  const vIdx = text.indexOf("Violations (");
  const checksIdx = text.indexOf("Checks (violations first):");
  const firstViolated = text.indexOf("✗", checksIdx);
  const firstHeld = text.indexOf("✓", checksIdx);
  assert.ok(vIdx !== -1 && checksIdx !== -1 && firstViolated !== -1);
  assert.ok(firstViolated < firstHeld, "violated items render before held items");

  finalizeLockStatus(root, report);
  assert.equal(loadLock(root, lock.id)!.status, "failed");
});

test("report: the artifact rule downgrades held claims without a reference", () => {
  const items: VerificationItem[] = [
    { source: "keep-clause", clauseKind: "api-unchanged", subject: "api-unchanged · x", verdict: "held", evidenceClass: "proven", detail: "signature unchanged: x" },
    { source: "keep-clause", clauseKind: "tests-pass", subject: "tests-pass · t", verdict: "held", evidenceClass: "measured", detail: "tests pass", artifactRef: "node --test t → exit 0" },
    { source: "keep-clause", clauseKind: "api-unchanged", subject: "api-unchanged · y", verdict: "violated", evidenceClass: "proven", detail: "signature changed: y" },
  ];
  const enforced = enforceArtifactRule(items);
  assert.equal(enforced[0].evidenceClass, "asserted", "held claim without artifactRef downgraded");
  assert.ok(enforced[0].detail.includes("downgraded to Asserted"));
  assert.equal(enforced[1].evidenceClass, "measured", "held claim WITH artifactRef keeps its class");
  assert.equal(enforced[2].evidenceClass, "proven", "violations are not downgraded (the check ran)");
});

test("report: findings — in-budget file without test coverage is asserted, labeled", async () => {
  const { root, lock } = await setup([]);
  const cmd = append("src/math.js", "// a\n") + ";" + append("src/untested.js", "// b\n");
  const outcome = await runWithLock(root, lock.id, [NODE, "-e", cmd], { stdio: "pipe" });
  assert.equal(outcome.exitCode, 0);

  const report = await buildReport(root, lock.id, {
    verification: outcome.record.verification,
    run: outcome.record,
    runRecordPath: outcome.recordPath,
  });
  const finding = report.findings.find((f) => f.text.includes("src/untested.js"));
  assert.ok(finding, "finding for the untested file");
  assert.equal(finding!.evidenceClass, "asserted");
  assert.ok(!report.findings.some((f) => f.text.includes("src/math.js")), "covered file produces no finding");
  assert.ok(report.counts.asserted >= 1, "findings counted as asserted");

  const text = formatReport(report);
  assert.ok(text.includes("Findings (asserted"), "findings section labeled asserted");
});

test("report: formats — markdown is PR-postable, json is deterministic", async () => {
  const { root, lock } = await setup([{ kind: "tests-pass", glob: "test/*.test.js" }]);
  const outcome = await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// ok\n")], { stdio: "pipe" });
  const report = await buildReport(root, lock.id, {
    verification: outcome.record.verification,
    run: outcome.record,
    runRecordPath: outcome.recordPath,
  });

  const md = formatReportMarkdown(report);
  assert.ok(md.startsWith(`# Change Report · ${lock.id}`));
  assert.ok(md.includes("| result | evidence | check | detail | artifact |"), "checks table");
  assert.ok(md.includes("## Unchecked"), "unchecked section always present");
  assert.ok(md.includes("> \"make math faster\""), "utterance quoted");

  const json = formatReportJson(report);
  assert.deepEqual(JSON.parse(json), JSON.parse(stableStringify(report)));
  assert.equal(json, formatReportJson(report), "byte-stable");
  const parsed = JSON.parse(json);
  assert.equal(parsed.schemaVersion, 1);
  assert.equal(parsed.lockId, lock.id);
});

test("report: empty unchecked bucket is still rendered, not silent", async () => {
  const { root, lock } = await setup([{ kind: "tests-pass", glob: "test/*.test.js" }]);
  const outcome = await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// ok\n")], { stdio: "pipe" });
  const report = await buildReport(root, lock.id, {
    verification: outcome.record.verification,
    run: outcome.record,
    runRecordPath: outcome.recordPath,
  });
  const text = formatReport(report);
  assert.ok(/Unchecked/.test(text), "unchecked bucket always rendered");
  const tc = report.items.find((i) => i.source === "typecheck");
  assert.ok(tc && tc.verdict === "unchecked", "JS repo without tsconfig names the skipped typecheck rung");
});

test("report: standalone buildReport without a task baseline reports incomplete, never verified", async () => {
  const { root, lock } = await setup([{ kind: "tests-pass", glob: "test/*.test.js" }]);
  // no run and no checkpoint — no task baseline, no reference to judge scope against
  const report = await buildReport(root, lock.id);
  assert.equal(report.verdict, "incomplete");
  assert.ok(report.incompleteReason?.includes("no task baseline"), report.incompleteReason);
  assert.equal(report.command, undefined);
  assert.ok(!report.runRecordPath);
  assert.equal(report.changed.length, 0);
  const text = formatReport(report);
  assert.ok(text.includes("no task baseline — scope not judged"), text.slice(0, 300));
  // tests still ran (self-contained), so the claim is measured
  assert.equal(report.counts.measured, 1);
});

test("report: a direct edit after the run is caught — the delta is recomputed, not reprinted", async () => {
  const { root, lock } = await setup([], (l) => {
    l.deny = ["src/untested.js"];
  });
  await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// x\n")], { stdio: "pipe" });
  assert.equal((await buildReport(root, lock.id)).verdict, "verified");

  // outside cdir: touch the denied file after the run
  const fs = await import("node:fs");
  const path = await import("node:path");
  fs.appendFileSync(path.join(root, "src", "untested.js"), "// direct edit\n");

  const after = await buildReport(root, lock.id);
  assert.equal(after.verdict, "failed", "the receipt recomputes the delta; a post-run edit is not invisible");
  assert.ok(
    after.changed.some((c) => c.path === "src/untested.js" && c.class === "denied"),
    JSON.stringify(after.changed),
  );
  assert.ok(after.violations.some((v) => v.startsWith("DENY: src/untested.js")), after.violations.join("; "));
});

test("report: --attempt renders the recorded attempt, labeled", async () => {
  const { root, lock } = await setup([]);
  const outcome = await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// x\n")], { stdio: "pipe" });
  const report = await buildReport(root, lock.id, { attempt: 1 });
  assert.equal(report.view, "attempt");
  assert.equal(report.attemptId, outcome.record.attemptId);
  assert.deepEqual(report.changed.map((c) => c.path), ["src/math.js"]);
  const text = formatReport(report);
  assert.ok(/Basis\s+attempt/.test(text), text.slice(0, 400));
});

test("report: a declared check that could not run is incomplete, reason named", async () => {
  const { root, lock } = await setup([], (l) => {
    l.verifyCommand = 'node -e "setTimeout(() => {}, 8000)"';
    l.verifyTimeoutMs = 800;
  });
  await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// ok\n")], { stdio: "pipe" });
  const report = await buildReport(root, lock.id);
  assert.equal(report.verdict, "incomplete");
  assert.match(report.incompleteReason ?? "", /declared check\(s\) could not run/);
  const text = formatReport(report);
  assert.ok(text.includes("Not verified —"), text.slice(0, 200));
});

test("report: acceptance criteria are rendered and counted as human judgment", async () => {
  const { root, lock } = await setup([], (l) => {
    l.accept = ["drag feels instant", "no new deps"];
  });
  await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// x\n")], { stdio: "pipe" });
  const report = await buildReport(root, lock.id);
  assert.deepEqual(report.accept, ["drag feels instant", "no new deps"]);
  const text = formatReport(report);
  assert.ok(text.includes("Acceptance criteria (human judges):"), text.slice(0, 400));
  assert.ok(text.includes("drag feels instant"));
  assert.match(summarizeReport(report), /things need your judgment/);
});

test("report: verifyCommand round-trips through the lock YAML", async () => {
  const { root, lock } = await setup([], (l) => {
    l.verifyCommand = "npm test";
  });
  const loaded = loadLock(root, lock.id)!;
  assert.equal(loaded.verifyCommand, "npm test");
});

test("report summary: verified run leads with Done, counts match the detail", async () => {
  const { root, lock } = await setup([
    { kind: "api-unchanged", symbols: ["src/math.js#add"] },
    { kind: "tests-pass", glob: "test/*.test.js" },
    { kind: "custom", text: "code stays readable" },
  ]);
  const outcome = await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// faster\n")], { stdio: "pipe" });
  assert.equal(outcome.exitCode, 0);
  const report = await buildReport(root, lock.id, {
    verification: outcome.record.verification,
    run: outcome.record,
    runRecordPath: outcome.recordPath,
  });

  const summary = summarizeReport(report);
  assert.ok(summary.startsWith("No recorded violations — review the evidence and remaining criteria below."), `lead: ${summary}`);
  assert.ok(summary.includes("Observed changes: src/math.js (within the agreed scope)."), summary);
  const held = report.items.filter((i) => i.verdict === "held").length;
  assert.ok(summary.includes(`${held} ${held === 1 ? "promise" : "promises"} held (checked).`), `summary names ${held} held: ${summary}`);
  const unc = report.items.filter((i) => i.verdict === "unchecked").length;
  assert.ok(summary.includes(`${unc === 1 ? "1 thing needs" : `${unc} things need`} your judgment`), `summary names ${unc} unchecked: ${summary}`);
  // summary is the first block of the terminal report
  assert.ok(formatReport(report).startsWith(summary), "summary leads the report");
  // and the markdown report
  assert.ok(formatReportMarkdown(report).includes(`**${summary}**`), "summary in markdown");
});

test("report summary: scope violation leads with Blocked + the undo action, never claims verified", async () => {
  const { root, lock } = await setup([{ kind: "tests-pass", glob: "test/*.test.js" }]);
  const cmd = append("src/math.js", "// ok\n") + ";" + append("src/evil.js", "// outside\n");
  const outcome = await runWithLock(root, lock.id, [NODE, "-e", cmd], { stdio: "pipe" });
  assert.equal(outcome.exitCode, 1);
  const report = await buildReport(root, lock.id, {
    verification: outcome.record.verification,
    run: outcome.record,
    runRecordPath: outcome.recordPath,
  });

  assert.equal(report.verdict, "failed");
  const summary = summarizeReport(report);
  assert.ok(summary.startsWith("Blocked: src/evil.js was outside the agreed scope."), `lead: ${summary}`);
  assert.ok(summary.includes("Nothing was reverted — run `cdir undo` to restore."), summary);
  assert.ok(!summary.includes("verified"), "never claims verified on a failed run");
  const unc = report.items.filter((i) => i.verdict === "unchecked").length;
  if (unc > 0) assert.ok(summary.includes("your judgment"), "unchecked items still named");
});

test("report summary: deny lead, broken KEEP lead, and command-failure lead", async () => {
  // denied file
  const d = await setup([], (l) => { l.deny = ["src/untested.js"]; });
  const dOut = await runWithLock(d.root, d.lock.id, [NODE, "-e", append("src/untested.js", "// pwn\n")], { stdio: "pipe" });
  const dReport = await buildReport(d.root, d.lock.id, { verification: dOut.record.verification, run: dOut.record, runRecordPath: dOut.recordPath });
  const dSum = summarizeReport(dReport);
  assert.ok(dSum.startsWith("Blocked: src/untested.js is off-limits"), dSum);
  assert.ok(!dSum.includes("verified"));

  // broken KEEP clause, no scope violation
  const k = await setup([{ kind: "api-unchanged", symbols: ["src/math.js#add"] }]);
  const breakSig = 'const fs=require("fs");fs.writeFileSync("src/math.js",fs.readFileSync("src/math.js","utf8").replace("add(a, b)","add(a, b, c)"))';
  const kOut = await runWithLock(k.root, k.lock.id, [NODE, "-e", breakSig], { stdio: "pipe" });
  const kReport = await buildReport(k.root, k.lock.id, { verification: kOut.record.verification, run: kOut.record, runRecordPath: kOut.recordPath });
  const kSum = summarizeReport(kReport);
  assert.ok(kSum.startsWith("Blocked: api-unchanged"), kSum);
  assert.ok(kSum.includes("cdir undo"), kSum);
  assert.ok(!kSum.includes("verified"));

  // command exits non-zero, no violations
  const c = await setup([]);
  const cOut = await runWithLock(c.root, c.lock.id, [NODE, "-e", "process.exit(3)"], { stdio: "pipe" });
  assert.equal(cOut.exitCode, 1);
  const cReport = await buildReport(c.root, c.lock.id, { verification: cOut.record.verification, run: cOut.record, runRecordPath: cOut.recordPath });
  const cSum = summarizeReport(cReport);
  assert.ok(cSum.startsWith("The command itself failed."), cSum);
  assert.ok(!cSum.includes("verified"));
});

test("report: a later lock's work is not this lock's — a closed lock is shown as recorded and keeps its status", async () => {
  const { root, lock } = await setup([], (l) => {
    l.budget.files = ["src/math.js"];
  });
  await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// x\n")], { stdio: "pipe" });
  assert.equal(loadLock(root, lock.id)!.status, "verified");

  // The next lock starts, and changes a file the first lock never had in budget.
  const next = await laterLock(root, ["src/untested.js"]);
  const second = await runWithLock(root, next.id, [NODE, "-e", append("src/untested.js", "// y\n")], { stdio: "pipe" });
  assert.equal(second.exitCode, 0);

  const report = await buildReport(root, lock.id);
  assert.equal(report.verdict, "verified", report.violations.join("; "));
  assert.deepEqual(report.changed.map((c) => c.path), ["src/math.js"], "the later lock's file is not in this lock's delta");
  assert.equal(report.view, "attempt", "shown from its last attempt, not measured again");
  assert.equal(JSON.parse(formatReportJson(report)).closedBy?.lockId, next.id);
  const text = formatReport(report);
  assert.ok(text.includes("Closed by " + next.id), text.slice(0, 600));
  assert.ok(summarizeReport(report).includes(next.id), summarizeReport(report));
  assert.ok(formatReportMarkdown(report).includes("**Closed by:**"), "markdown names it too");

  finalizeLockStatus(root, report);
  assert.equal(loadLock(root, lock.id)!.status, "verified", "a closed lock's status is not rewritten");

  // The later lock is open: its own report still measures the live tree.
  assert.equal((await buildReport(root, next.id)).view, "current");
});

test("report: a closed lock's checks are the ones it recorded — a later lock's breakage is not re-run against it", async () => {
  const { root, lock } = await setup([{ kind: "tests-pass", glob: "test/*.test.js" }], (l) => {
    l.budget.files = ["src/untested.js"];
  });
  await runWithLock(root, lock.id, [NODE, "-e", append("src/untested.js", "// x\n")], { stdio: "pipe" });
  assert.equal(loadLock(root, lock.id)!.status, "verified");

  // The next lock breaks what the first lock promised to keep. That is the
  // next lock's to answer for, in its own report.
  const next = await laterLock(root, ["src/math.js"]);
  const breakAdd =
    'const fs=require("fs");fs.writeFileSync("src/math.js",fs.readFileSync("src/math.js","utf8").replace("a + b","a - b"))';
  await runWithLock(root, next.id, [NODE, "-e", breakAdd], { stdio: "pipe" });

  const report = await buildReport(root, lock.id);
  assert.equal(report.verdict, "verified", report.violations.join("; "));
  assert.ok(
    report.items.some((i) => i.verdict === "held" && i.subject.includes("tests-pass")),
    "the held claim is the recorded one: " + JSON.stringify(report.items.map((i) => [i.subject, i.verdict])),
  );
});

test("report: a rebased lock is open again, and the first lock to start is the one that closed it", async () => {
  const { root, lock } = await setup([], (l) => {
    l.budget.files = ["src/math.js"];
  });
  const first = await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// x\n")], { stdio: "pipe" });
  assert.equal(closingLock(root, lock.id, first.record, loadTaskBaseline(root, lock.id)), null, "nothing has started since");

  const second = await laterLock(root, ["src/untested.js"]);
  await runWithLock(root, second.id, [NODE, "-e", append("src/untested.js", "// y\n")], { stdio: "pipe" });
  const third = await laterLock(root, ["src/untested.js"]);
  await runWithLock(root, third.id, [NODE, "-e", append("src/untested.js", "// z\n")], { stdio: "pipe" });

  const closed = closingLock(root, lock.id, first.record, loadTaskBaseline(root, lock.id));
  assert.equal(closed?.lockId, second.id, "the earliest later lock, not the newest");
  assert.equal(closingLock(root, third.id, first.record, loadTaskBaseline(root, third.id)), null, "the newest lock is open");

  // The human points the first lock at the present tree: it is open again,
  // and its report measures the live tree once more.
  await rebaseTaskBaseline(root, loadLock(root, lock.id)!);
  assert.equal(closingLock(root, lock.id, first.record, loadTaskBaseline(root, lock.id)), null);
  const report = await buildReport(root, lock.id);
  assert.equal(report.view, "current");
  assert.equal(report.closedBy, undefined);
});

test("report: showing an old attempt does not rewrite the lock's status", async () => {
  const { root, lock } = await setup([]);
  const failed = await runWithLock(root, lock.id, [NODE, "-e", "process.exit(1)"], { stdio: "pipe" });
  assert.equal(failed.exitCode, 1);
  await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// x\n")], { stdio: "pipe" });
  assert.equal(loadLock(root, lock.id)!.status, "verified");

  const old = await buildReport(root, lock.id, { attempt: 1 });
  assert.equal(old.verdict, "failed", "the old attempt is still what it was");
  finalizeLockStatus(root, old);
  assert.equal(loadLock(root, lock.id)!.status, "verified", "history is shown, not written back");
});

test("report: a fixed re-verification refreshes the verdict, not the failed attempt's", async () => {
  const { root, lock } = await setup([]);
  const failed = await runWithLock(root, lock.id, [NODE, "-e", "process.exit(1)"], { stdio: "pipe" });
  assert.equal(failed.exitCode, 1);
  assert.equal(loadLock(root, lock.id)!.status, "failed");

  // The command failed; the tree did not, and no promise broke. An unchanged
  // tree shows that attempt's verdict, so the fresh re-verification is asked
  // for by name: it judges the tree it just measured, not the attempt before it.
  const after = await buildReport(root, lock.id, { reverify: true });
  assert.equal(after.verdict, "verified", after.violations.join("; "));
  finalizeLockStatus(root, after);
  assert.equal(loadLock(root, lock.id)!.status, "verified");

  // A report bound to that attempt still keeps its recorded command failure.
  assert.equal((await buildReport(root, lock.id, { attempt: 1 })).verdict, "failed");
});

// ---------------------------------------------------------------------
// W9/W10 — a lock a later lock has closed: no silent re-verify, no new attempt

/** Run records a lock has written so far. */
function recordCount(root: string, lockId: string): number {
  return listRunRecords(root, lockId).length;
}

/** Checkpoints the root's store has recorded so far. */
function checkpointCount(root: string): number {
  const p = checkpointsPath(root);
  if (!fs.existsSync(p)) return 0;
  return (JSON.parse(fs.readFileSync(p, "utf8")) as { checkpoints?: unknown[] }).checkpoints?.length ?? 0;
}

/**
 * The shape measured on a real project: A runs and is verified; B starts,
 * changes a file outside A's budget, and commits it. B's task baseline is
 * the fact that closes A.
 */
async function closedByALaterRun(): Promise<{ root: string; lock: VibeCheck; next: VibeCheck; nextStartedAt: string }> {
  const { root, lock } = await setup([], (l) => {
    l.budget.files = ["src/math.js"];
  });
  const first = await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// x\n")], { stdio: "pipe" });
  assert.equal(first.exitCode, 0, JSON.stringify(first.record.violations));

  const next = await laterLock(root, ["src/untested.js"]);
  const second = await runWithLock(root, next.id, [NODE, "-e", append("src/untested.js", "// y\n")], { stdio: "pipe" });
  assert.equal(second.exitCode, 0, JSON.stringify(second.record.violations));
  const nextStartedAt = loadTaskBaseline(root, next.id)!.capturedAt;
  git(root, ["add", "-A"]);
  git(root, ["commit", "-qm", "the later lock's work"]);
  return { root, lock, next, nextStartedAt };
}

test("run: a closed lock is refused before the checkpoint, naming the lock that started", async () => {
  const { root, lock, next, nextStartedAt } = await closedByALaterRun();
  const before = {
    records: recordCount(root, lock.id),
    checkpoints: checkpointCount(root),
    status: loadLock(root, lock.id)!.status,
  };

  await assert.rejects(
    runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// z\n")], { stdio: "pipe" }),
    (e: unknown) => {
      assert.ok(e instanceof RunError, `expected a RunError, got ${String(e)}`);
      assert.ok(e.message.includes(`${lock.id} cannot run again as it stands:`), e.message);
      assert.ok(e.message.includes(`${next.id} started at ${nextStartedAt}`), e.message);
      assert.ok(e.message.includes(`after ${lock.id}'s last attempt`), e.message);
      assert.ok(e.message.includes(`cdir lock rebase ${lock.id} --accept-current`), e.message);
      return true;
    },
  );

  assert.equal(recordCount(root, lock.id), before.records, "a refused run writes no record");
  assert.equal(checkpointCount(root), before.checkpoints, "a refused run takes no checkpoint");
  assert.equal(fs.existsSync(path.join(root, ".codedirector", "live", "running.json")), false, "a refused run takes no claim");
  assert.equal(loadLock(root, lock.id)!.status, before.status, "a refused run leaves the status alone");
});

test("run: a rebased lock runs again, and the later lock's committed file is not its change", async () => {
  const { root, lock } = await closedByALaterRun();
  await rebaseTaskBaseline(root, loadLock(root, lock.id)!);

  const outcome = await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// z\n")], { stdio: "pipe" });
  assert.equal(outcome.exitCode, 0, JSON.stringify(outcome.record.violations));
  assert.deepEqual(outcome.record.changed.map((c) => c.path), ["src/math.js"], JSON.stringify(outcome.record.changed));
});

test("run: a first attempt is refused when another lock's baseline is newer", async () => {
  const { root, lock } = await setup([], (l) => {
    l.budget.files = ["src/math.js"];
  });
  await ensureTaskBaseline(root, loadLock(root, lock.id)!);
  assert.equal(recordCount(root, lock.id), 0, "no attempt yet");

  const next = await laterLock(root, ["src/untested.js"]);
  await runWithLock(root, next.id, [NODE, "-e", append("src/untested.js", "// y\n")], { stdio: "pipe" });
  const nextStartedAt = loadTaskBaseline(root, next.id)!.capturedAt;
  const checkpoints = checkpointCount(root);

  await assert.rejects(
    runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// x\n")], { stdio: "pipe" }),
    (e: unknown) => {
      assert.ok(e instanceof RunError, `expected a RunError, got ${String(e)}`);
      assert.ok(e.message.includes(`${next.id} started at ${nextStartedAt}`), e.message);
      assert.ok(e.message.includes(`after ${lock.id}'s task baseline was captured`), e.message);
      assert.ok(e.message.includes(`cdir lock rebase ${lock.id} --accept-current`), e.message);
      return true;
    },
  );
  assert.equal(recordCount(root, lock.id), 0, "the refused first attempt wrote no record");
  assert.equal(checkpointCount(root), checkpoints, "no checkpoint was taken");
  assert.equal(fs.existsSync(path.join(root, ".codedirector", "live", "running.json")), false);
});

test("verify: an explicit re-verify of a closed lock is refused before the check runs", async () => {
  const marker = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cdir-closed-")), "checks.log");
  fs.writeFileSync(marker, "");
  const script = `require("fs").appendFileSync(${JSON.stringify(marker)},"ran\\n")`;
  const { root, lock } = await setup([], (l) => {
    l.budget.files = ["src/math.js"];
    l.verifyCommand = `${JSON.stringify(NODE)} -e ${JSON.stringify(script)}`;
  });
  const first = await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// x\n")], { stdio: "pipe" });
  assert.equal(first.exitCode, 0, JSON.stringify(first.record.violations));
  assert.equal(fs.readFileSync(marker, "utf8"), "ran\n", "the run ran the check once");

  const next = await laterLock(root, ["src/untested.js"]);
  await runWithLock(root, next.id, [NODE, "-e", append("src/untested.js", "// y\n")], { stdio: "pipe" });
  const nextStartedAt = loadTaskBaseline(root, next.id)!.capturedAt;

  await assert.rejects(buildReport(root, lock.id, { reverify: true }), (e: unknown) => {
    assert.ok(e instanceof ReportError, `expected a ReportError, got ${String(e)}`);
    assert.ok(e.message.startsWith(`${lock.id} cannot be checked again here:`), e.message);
    assert.ok(e.message.includes(`${next.id} started at ${nextStartedAt}`), e.message);
    assert.ok(e.message.includes(`(${first.record.attemptId}, verified)`), e.message);
    assert.ok(e.message.includes(`cdir report ${lock.id}`), e.message);
    assert.ok(e.message.includes(`cdir lock rebase ${lock.id} --accept-current`), e.message);
    return true;
  });
  assert.equal(fs.readFileSync(marker, "utf8"), "ran\n", "the refused re-verify ran nothing");
  assert.equal(loadLock(root, lock.id)!.status, "verified", "the lock's status is unchanged");

  for (const args of [["verify", lock.id], ["report", lock.id, "--reverify"]]) {
    const cli = spawnSync(NODE, [CLI, ...args, "--root", root], { encoding: "utf8", timeout: 60_000 });
    assert.notEqual(cli.status, 0, `${args.join(" ")} should refuse: ${cli.stdout}${cli.stderr}`);
    assert.ok(cli.stderr.includes(`${lock.id} cannot be checked again here:`), cli.stderr);
  }
  assert.equal(fs.readFileSync(marker, "utf8"), "ran\n", "neither CLI command ran the check");
  assert.equal(loadLock(root, lock.id)!.status, "verified");
});

test("report summary: a closed lock says it is history first, labels the outcome, and never offers undo", async () => {
  const { root, lock } = await setup([], (l) => {
    l.budget.files = ["src/math.js"];
    l.verifyCommand = `${JSON.stringify(NODE)} -e ${JSON.stringify("process.exit(1)")}`;
  });
  const failed = await runWithLock(root, lock.id, [NODE, "-e", append("src/math.js", "// x\n")], { stdio: "pipe" });
  assert.equal(failed.exitCode, 1, "the verifyCommand failed the attempt");
  assert.equal(loadLock(root, lock.id)!.status, "failed");

  const next = await laterLock(root, ["src/untested.js"]);
  await runWithLock(root, next.id, [NODE, "-e", append("src/untested.js", "// y\n")], { stdio: "pipe" });

  const closed = await buildReport(root, lock.id);
  assert.equal(closed.closedBy?.lockId, next.id);
  const summary = summarizeReport(closed);
  assert.ok(summary.startsWith(`Shown as last recorded: ${next.id} has started since,`), summary);
  assert.ok(summary.includes("Last recorded: Blocked"), summary);
  assert.ok(!summary.includes("cdir undo"), summary);
  assert.equal(summary.split("Shown as last recorded:").length, 2, "the closed sentence appears once");

  const v = await setup([], (l) => {
    l.budget.files = ["src/math.js"];
  });
  const verifiedRun = await runWithLock(v.root, v.lock.id, [NODE, "-e", append("src/math.js", "// x\n")], { stdio: "pipe" });
  assert.equal(verifiedRun.exitCode, 0, JSON.stringify(verifiedRun.record.violations));
  assert.equal(loadLock(v.root, v.lock.id)!.status, "verified");
  const vNext = await laterLock(v.root, ["src/untested.js"]);
  await runWithLock(v.root, vNext.id, [NODE, "-e", append("src/untested.js", "// y\n")], { stdio: "pipe" });

  const verified = summarizeReport(await buildReport(v.root, v.lock.id));
  assert.ok(verified.startsWith(`Shown as last recorded: ${vNext.id} has started since,`), verified);
  assert.ok(verified.includes("Last recorded: No recorded violations — review the evidence and remaining criteria below."), verified);
  assert.ok(!verified.includes("cdir undo"), verified);
});


test("report: a held claim without an artifact is not counted as a supported pass", async () => {
  const { root, lock } = await setup([]);
  await runWithLock(root, lock.id, [NODE, "-e", "0"], { stdio: "pipe" });
  const item: VerificationItem = { source: "keep-clause", clauseKind: "api-unchanged", subject: "unsupported claim", verdict: "held", evidenceClass: "proven", detail: "signature unchanged" };
  const report = await buildReport(root, lock.id, { verification: { lockId: lock.id, verifiedAt: new Date().toISOString(), items: [item], violations: [], counts: { proven: 1, measured: 0, asserted: 0, unchecked: 0 } } });
  const summary = summarizeReport(report);
  assert.doesNotMatch(summary, /promise held \(checked\)/);
  assert.match(summary, /Goal achievement requires judgment/);
  assert.match(summary, /unsupported claim — no supported evidence/);
});

test("report: changed tests are visible as verification review signals", async () => {
  const { root, lock } = await setup([], (l) => { l.budget.files.push("test/math.test.js"); });
  const outcome = await runWithLock(root, lock.id, [NODE, "-e", append("test/math.test.js", "// changed check\n")], { stdio: "pipe" });
  const report = await buildReport(root, lock.id, { run: outcome.record, verification: outcome.record.verification, findings: false });
  assert.ok(report.findings.some((f) => f.text.includes("Recognized verification inputs changed: test/math.test.js") && f.evidenceClass === "asserted"));
});
