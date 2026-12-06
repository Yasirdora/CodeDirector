/**
 * `cdir run <lock-id> -- <command...>` — the verified-execution wrapper.
 *
 * Loop (blueprint §16, descoped to Stage 2):
 *   1. Load the ACTIVE Lock (drafts must be activated first).
 *   2. Checkpoint (git tag) before anything.
 *   3. Refresh the index; capture the KEEP baseline (signatures, manifests,
 *      git status) to .codedirector/baselines/ — outside the source tree.
 *   4. Execute the command with inherited stdio.
 *   5. Classify every changed file against the Lock; diff the baseline.
 *      Denied changes always violate the lock; --allow-expand waives only
 *      budget overruns (a logged override). A check the repo requires for a changed file and
 *      the verifyCommand leaves out is a violation too, and no override.
 *      Nothing is auto-reverted — the human decides.
 *   6. Write the run record to .codedirector/runs/.
 *
 * Exit code: 0 only if the command succeeded AND no violations.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { spawnSync } from "node:child_process";
import { RepoIndex } from "../core/types";
import { buildIndex } from "../core/builder";
import { buildGraph } from "../core/graph";
import { ensureCodedirectorIgnore, indexDir, stableStringify } from "../core/store";
import { newRecordId, writeFileAtomic } from "../core/ids";
import { createCheckpoint, Checkpoint } from "../checkpoint";
import { VibeCheck } from "../lock/types";
import { defaultDomains, DomainRegistry } from "../domain/registry";
import { loadLock, saveLock } from "../lock/store";
import { canonicalLockHash, sealViolation, verificationContractHash } from "../lock/seal";
import { signatureHash } from "../lock/check";
import {
  appearedManifests,
  Baseline,
  BaselineOptions,
  baselineFileHash,
  captureBaseline,
  deriveTaskBaselineFromLegacy,
  loadTaskBaseline,
  saveTaskBaseline,
  taskBaselinePath,
} from "./baseline";
import {
  changedFiles,
  changedLineCount,
  ClassifiedChange,
  classifyChanges,
  requiredCheckViolationsForRun,
  scopeViolations,
} from "./classify";
import { sha256Bytes } from "./tree";
import { claimRoot, ClaimError, type ClaimHandle } from "./claim";
import { closedRunRefusal, closingLock } from "./closing";
import { verifyWithBaseline, VerifyOptions } from "../verify/verify";
import { declaredButUnrunnable, ProbePutBack, VerificationReport } from "../verify/types";

export interface KeepResult {
  kind: string;
  detail: string;
  /** ok = verified held · violated = proven broken · deferred = no check could run · custom = human judges */
  status: "ok" | "violated" | "deferred" | "custom";
}

export interface BudgetStats {
  filesChanged: number;
  maxFiles: number;
  linesChanged: number;
  maxLines: number;
}

export interface RunRecord {
  lockId: string;
  /** Unique id of this attempt (IL-0031); absent on records written before it. */
  attemptId?: string;
  command: string[];
  startedAt: string;
  finishedAt: string;
  exitCode: number;
  checkpoint: Checkpoint;
  /** Repo-relative path of the task baseline this attempt was judged against. */
  baselinePath: string;
  /** sha256 of the baseline file at capture time — tamper detection. */
  baselineSha256?: string;
  /** Verification agreement used by this attempt; absent in legacy records. */
  verificationContractSha256?: string;
  /** Where the task baseline came from when this attempt first used it ("captured" · "legacy:<file>"). */
  taskBaselineSource?: string;
  changed: ClassifiedChange[];
  budget: BudgetStats;
  keepResults: KeepResult[];
  violations: string[];
  /** True when --allow-expand waived budget overruns (never DENY). */
  allowExpand: boolean;
  /**
   * The tree as the attempt left it, after the checks: repo-relative path ->
   * sha256. A path the attempt deleted has no entry (its absence is the
   * state). `report` shows these checks again only while every hash holds
   * and nothing outside this set differs from the task baseline.
   */
  afterHashes?: Record<string, string>;
  /** A stale claim this attempt found and set aside — said once, then never again. */
  staleClaim?: string;
  /** Full verification-ladder result (present unless run with verify disabled). */
  verification?: VerificationReport;
}

export class RunError extends Error {}

export function runsDir(rootDir: string): string {
  return path.join(indexDir(rootDir), "runs");
}

/** All run records for a lock, oldest first (the filename embeds the attempt id). */
export function listRunRecords(rootDir: string, lockId: string): { record: RunRecord; recordPath: string }[] {
  const dir = runsDir(rootDir);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.startsWith(`${lockId}-`) && f.endsWith(".json"))
    .sort()
    .map((f) => {
      const p = path.join(dir, f);
      return { record: JSON.parse(fs.readFileSync(p, "utf8")) as RunRecord, recordPath: p };
    });
}

/** Latest run record for a lock, or null when none was recorded. */
export function latestRunRecord(rootDir: string, lockId: string): { record: RunRecord; recordPath: string } | null {
  const all = listRunRecords(rootDir, lockId);
  return all.length > 0 ? all[all.length - 1] : null;
}

export interface RunOptions {
  allowExpand?: boolean;
  /** stdio for the child command (default "inherit"; tests may use "pipe"). */
  stdio?: "inherit" | "pipe";
  /** Run the verification ladder after execution (default true). */
  verify?: boolean;
  /** Options passed through to the verifier (timeouts, env, typecheck toggle). */
  verifyOptions?: VerifyOptions;
  /** Update the Lock's status after the run (verified/failed; default true). */
  updateStatus?: boolean;
}

export interface RunOutcome {
  record: RunRecord;
  recordPath: string;
  /** Process exit code: 0 only when command succeeded and no violations. */
  exitCode: number;
}

/**
 * The task baseline: the one reference every attempt of a lock is judged
 * against. Created once — by the first run, or by `cdir checkpoint IL-XXXX`
 * for a direct-edit task — then immutable; a retry reuses it, so running
 * again cannot launder a break into truth. A legacy lock (recorded before
 * the task baseline existed) adopts its OLDEST recorded baseline instead of
 * silently accepting the present tree; `cdir lock rebase --accept-current`
 * is the explicit way to move the reference.
 */
export interface TaskBaselineResult {
  baseline: Baseline;
  path: string;
  /** "existing" · "captured" · "legacy:<baseline file>" */
  source: string;
}

export async function ensureTaskBaseline(
  rootDir: string,
  lock: VibeCheck,
  checkpointTag?: string,
  opts: BaselineOptions = {},
): Promise<TaskBaselineResult> {
  const existing = loadTaskBaseline(rootDir, lock.id);
  if (existing) return { baseline: existing, path: taskBaselinePath(rootDir, lock.id), source: "existing" };

  const legacy = deriveTaskBaselineFromLegacy(rootDir, lock.id);
  if (legacy) {
    return { baseline: legacy.baseline, path: taskBaselinePath(rootDir, lock.id), source: `legacy:${legacy.source}` };
  }

  const domains = opts.domains ?? defaultDomains();
  const { index } = await buildIndex(rootDir, { domains });
  const fresh = captureBaseline(rootDir, lock, index, checkpointTag, opts);
  const saved = saveTaskBaseline(rootDir, fresh);
  const stored = loadTaskBaseline(rootDir, lock.id);
  return { baseline: stored ?? fresh, path: saved.path, source: saved.created ? "captured" : "existing" };
}

function checkKeepClauses(
  rootDir: string,
  lock: VibeCheck,
  baseline: Baseline,
  indexAfter: RepoIndex,
  domains: DomainRegistry,
): KeepResult[] {
  const results: KeepResult[] = [];
  const graphAfter = buildGraph(indexAfter, domains);
  for (const clause of lock.keep) {
    switch (clause.kind) {
      case "api-unchanged": {
        for (const id of clause.symbols ?? []) {
          const before = baseline.signatures[id];
          const sym = graphAfter.symbols.get(id);
          if (before === undefined) continue; // not captured (did not resolve pre-run)
          if (!sym) {
            results.push({ kind: clause.kind, detail: `${id} no longer exists`, status: "violated" });
          } else if (signatureHash(sym.signature) !== before) {
            results.push({ kind: clause.kind, detail: `signature changed: ${id}`, status: "violated" });
          } else {
            results.push({ kind: clause.kind, detail: `signature unchanged: ${id}`, status: "ok" });
          }
        }
        break;
      }
      case "no-new-dependency": {
        for (const [m, before] of Object.entries(baseline.manifests)) {
          const p = path.join(rootDir, m);
          if (!fs.existsSync(p)) {
            results.push({ kind: clause.kind, detail: `${m} deleted`, status: "violated" });
            continue;
          }
          // The same fingerprint the baseline took (package.json's is its
          // dependency maps): a raw hash here reported every package.json as
          // changed whenever verification was switched off.
          results.push(
            domains.manifestUnchanged(m, fs.readFileSync(p, "utf8"), before)
              ? { kind: clause.kind, detail: `${m} unchanged`, status: "ok" }
              : { kind: clause.kind, detail: `${m} changed`, status: "violated" },
          );
        }
        // a manifest that did not exist before but exists now is a new dependency surface
        for (const m of appearedManifests(rootDir, baseline, domains)) {
          results.push({ kind: clause.kind, detail: `${m} appeared`, status: "violated" });
        }
        break;
      }
      case "output-unchanged":
        results.push({
          kind: clause.kind,
          detail: `${clause.command ?? "(no command)"} — stored; executed by the Stage 3 runner`,
          status: "deferred",
        });
        break;
      case "tests-pass":
        results.push({
          kind: clause.kind,
          detail: `${clause.glob ?? "(no glob)"} — stored; executed by the Stage 3 runner`,
          status: "deferred",
        });
        break;
      case "custom":
        results.push({
          kind: clause.kind,
          detail: `${clause.text ?? ""} — not machine-checkable; human judges`,
          status: "custom",
        });
        break;
    }
  }
  return results;
}

/** Map verification items back onto the Stage 2 KeepResult record shape. */
function keepResultsFromVerification(report: VerificationReport): KeepResult[] {
  return report.items
    .filter((i) => i.source === "keep-clause")
    .map((i) => {
      const kind = i.clauseKind ?? "custom";
      if (i.verdict === "held") return { kind, detail: i.detail, status: "ok" as const };
      if (i.verdict === "violated") return { kind, detail: i.detail, status: "violated" as const };
      if (kind === "custom") {
        const text = i.subject.replace(/^custom · /, "");
        return { kind, detail: `${text} — not machine-checkable; human judges`, status: "custom" as const };
      }
      const label = i.subject.includes(" · ") ? i.subject.slice(i.subject.indexOf(" · ") + 3) : i.subject;
      return { kind, detail: `${label} — unchecked: ${i.reason ?? i.detail}`, status: "deferred" as const };
    });
}

/** The run's claim on the root, or the refusal a second process deserves. */
function openClaim(rootDir: string, lock: VibeCheck, command: string[]): ClaimHandle {
  try {
    return claimRoot(rootDir, { kind: "run", lockId: lock.id, command, phase: "checkpoint and baseline" });
  } catch (e) {
    if (e instanceof ClaimError) throw new RunError(e.message);
    throw e;
  }
}

export async function runWithLock(
  rootDir: string,
  lockId: string,
  command: string[],
  opts: RunOptions = {},
): Promise<RunOutcome> {
  if (command.length === 0) throw new RunError("no command given — usage: cdir run <lock-id> -- <command...>");

  const lock = loadLock(rootDir, lockId);
  if (!lock) throw new RunError(`no such lock: ${lockId} (see \`cdir lock ls\`)`);
  if (lock.status === "draft") {
    throw new RunError(`lock ${lockId} is a draft — review it and run \`cdir lock activate ${lockId}\` first`);
  }
  if (lock.status === "abandoned") {
    throw new RunError(`lock ${lockId} has status "abandoned" — it cannot run again`);
  }
  // Sealed contract: an active Lock whose content drifted from the approved
  // hash refuses to run until the user re-approves (lock check + activate).
  const seal = sealViolation(rootDir, lock);
  if (seal) throw new RunError(seal);

  // A lock answers for the tree only until the next lock starts (see
  // closingLock). A new attempt now would be judged against this lock's task
  // baseline, so the later lock's changes would be counted as this one's.
  // Refused before the claim and before any checkpoint, record or status write.
  const lastAttempt = latestRunRecord(rootDir, lockId);
  const existingBaseline = loadTaskBaseline(rootDir, lockId);
  if (lastAttempt !== null) {
    const closed = closingLock(rootDir, lockId, lastAttempt.record, existingBaseline);
    if (closed !== null) {
      throw new RunError(
        closedRunRefusal(lockId, closed, existingBaseline?.capturedAt ?? null, true),
      );
    }
  } else if (existingBaseline !== null) {
    const closed = closingLock(rootDir, lockId, { finishedAt: existingBaseline.capturedAt }, existingBaseline);
    if (closed !== null) {
      throw new RunError(
        closedRunRefusal(lockId, closed, existingBaseline.capturedAt, false),
      );
    }
  }

  ensureCodedirectorIgnore(rootDir);

  // One claim for the tree, from every process: a second run on the same
  // root would corrupt this one's baseline. Taken after the contract is
  // checked (a draft or a seal mismatch claims nothing) and before any work;
  // released however this ends.
  const claim = openClaim(rootDir, lock, command);
  try {
    return await runClaimed(rootDir, lock, command, opts, claim);
  } finally {
    claim.release();
  }
}

/** The body of a claimed run: everything here holds the claim and moves its phase. */
async function runClaimed(
  rootDir: string,
  lock: VibeCheck,
  command: string[],
  opts: RunOptions,
  claim: ClaimHandle,
): Promise<RunOutcome> {
  // 1. checkpoint before anything
  const checkpoint = createCheckpoint(rootDir);

  const domains = opts.verifyOptions?.domains ?? defaultDomains();
  const vo = opts.verify === false ? { typecheck: false } : (opts.verifyOptions ?? {});
  // What any probe — before the command or after it — changed and had put back: the report names it.
  const putBack: ProbePutBack[] = [];

  // 2. the task baseline — the one reference every attempt of this lock is
  //    judged against. Captured once (first attempt, or cdir checkpoint
  //    IL-XXXX); a retry reuses it, so running again cannot launder a break
  //    into truth. A legacy lock adopts its oldest recorded baseline.
  const task = await ensureTaskBaseline(rootDir, lock, checkpoint.tag, {
    typecheck: vo.typecheck,
    typecheckTimeoutMs: vo.typecheckTimeoutMs,
    env: vo.env,
    putBack,
    domains,
  });
  const baseline: Baseline = task.baseline;
  const baselinePath = task.path;
  // Hash the baseline at capture: the executed command could edit files under
  // .codedirector/baselines/ and fake a "held" verdict. The hash goes into
  // the run record; verify re-hashes and invalidates on mismatch. (True
  // oracle separation — baseline outside the writable tree — is a later phase.)
  const baselineSha256 = baselineFileHash(baselinePath);
  // The baseline is captured; the command is what runs next.
  claim.phase("command");

  // 3. execute
  const attemptId = newRecordId();
  const startedAt = new Date().toISOString();
  const child = spawnSync(command[0], command.slice(1), {
    cwd: rootDir,
    stdio: opts.stdio ?? "inherit",
    shell: false,
  });
  const finishedAt = new Date().toISOString();
  const commandExit = child.error ? 127 : (child.status ?? 1);
  claim.phase("classifying changes");

  // 4. classify changes against the Lock (delta vs pre-run baseline, not vs HEAD)
  const changed = classifyChanges(rootDir, lock, baseline);
  const untracked = changed
    .filter((c) => c.status === "??" || c.status === "!!")
    .map((c) => c.path);
  const linesChanged = changedLineCount(rootDir, untracked, baseline);
  const budget: BudgetStats = {
    filesChanged: changed.length,
    maxFiles: lock.budget.maxFiles,
    linesChanged,
    maxLines: lock.budget.maxLines,
  };

  // 5. verification ladder against the baseline (Stage 3): structural diffs,
  //    typecheck, tests, verifyCommand, output hashes, custom. keepResults on
  //    the record are derived from it; with verify disabled we fall back to
  //    the Stage 2 structural-only diff.
  const { index: indexAfter } = await buildIndex(rootDir, { domains });
  const baselineRel = path.relative(rootDir, baselinePath).split(path.sep).join("/");
  const verification =
    opts.verify === false
      ? undefined
      : verifyWithBaseline(rootDir, lock, baseline, baselineRel, indexAfter, {
          expectedBaselineSha256: baselineSha256,
          ...opts.verifyOptions,
          putBack,
        });
  const keepResults = verification
    ? keepResultsFromVerification(verification)
    : checkKeepClauses(rootDir, lock, baseline, indexAfter, domains);

  // One wording, one place: a standalone verify rebuilds these from the same
  // function when it judges this run against a Lock that has since changed.
  const allowExpand = opts.allowExpand === true;
  const scope = scopeViolations(changed, budget, allowExpand);
  const checks = requiredCheckViolationsForRun(rootDir, changed, lock.verifyCommand, baseline);
  const keepViolations = verification
    ? verification.violations
    : keepResults
        .filter((r) => r.status === "violated")
        .map((r) => `KEEP ${r.kind}: ${r.detail}`);

  // Expansion permits discovery beyond the budget, not changes to protected paths.
  // The working agent can edit its own agreement. Record that fact instead
  // of overwriting it with the original lock during the status write.
  let agreementChanged = true;
  try {
    const currentLock = loadLock(rootDir, lock.id);
    agreementChanged = !currentLock || currentLock.status !== lock.status ||
      canonicalLockHash(currentLock) !== canonicalLockHash(lock) || sealViolation(rootDir, currentLock) !== null;
  } catch {
    // Missing or malformed lock: keep the attempt's evidence, never rewrite it.
  }
  const violations = [...scope, ...checks, ...keepViolations];
  if (agreementChanged) violations.push("AGREEMENT CHANGED: lock or approval changed during the attempt; review before accepting.");

  // The tree as this attempt leaves it, after the checks: every file the
  // task baseline now shows, hashed at the state a later report may reuse. A
  // deleted path has no hash — its absence is the recorded state.
  const afterHashes: Record<string, string> = {};
  for (const c of changedFiles(rootDir, baseline)) {
    try {
      afterHashes[c.path] = sha256Bytes(fs.readFileSync(path.join(rootDir, c.path)));
    } catch {
      // a directory, or a path that vanished between the scan and the hash
    }
  }

  const record: RunRecord = {
    lockId: lock.id,
    attemptId,
    command,
    startedAt,
    finishedAt,
    exitCode: commandExit,
    checkpoint,
    baselinePath: path.relative(rootDir, baselinePath),
    baselineSha256,
    verificationContractSha256: verificationContractHash(lock),
    ...(task.source !== "existing" ? { taskBaselineSource: task.source } : {}),
    changed,
    budget,
    keepResults,
    violations,
    allowExpand,
    afterHashes,
    ...(claim.stale !== undefined ? { staleClaim: claim.stale } : {}),
    ...(verification ? { verification } : {}),
  };
  claim.phase("writing the record");
  fs.mkdirSync(runsDir(rootDir), { recursive: true });
  // The record id is millisecond-stamped and process-unique: two runs in the
  // same second are two records, and the name still sorts in run order.
  const recordPath = path.join(runsDir(rootDir), `${lock.id}-${newRecordId(new Date(startedAt))}.json`);
  writeFileAtomic(recordPath, stableStringify(record));

  // A declared check that could not run blocks success: not a violation, but
  // not verified either — the verdict is incomplete (spec 02, IL-0034).
  const unrunnable = verification ? declaredButUnrunnable(verification.items) : [];
  const exitCode = commandExit === 0 && violations.length === 0 && unrunnable.length === 0 ? 0 : 1;

  // The Lock's status reflects the latest verdict: everything passed →
  // verified; a violation or a failed command → failed; otherwise an
  // unfinished declared check → incomplete.
  if (opts.updateStatus !== false && !agreementChanged) {
    lock.status =
      commandExit === 0 && violations.length === 0
        ? unrunnable.length > 0
          ? "incomplete"
          : "verified"
        : "failed";
    saveLock(rootDir, lock);
  }

  return { record, recordPath, exitCode };
}

/** Human-readable violation report printed after a failed run. */
/**
 * What a run says about itself. With `brief`, the Change Report follows and
 * says the promises, the changed files and the violations itself, so they
 * are left out here rather than printed twice; what only the run can say —
 * its exit, its checkpoint, its record and what you can do next — stays.
 */
export function formatRunReport(outcome: RunOutcome, opts: { brief?: boolean } = {}): string {
  const r = outcome.record;
  const lines: string[] = [];
  lines.push(
    `run ${r.lockId} · command exited ${r.exitCode} · ` +
      `${r.changed.length} file(s) changed (${r.budget.filesChanged}/${r.budget.maxFiles} files, ` +
      `${r.budget.linesChanged}/${r.budget.maxLines} lines)`,
  );
  lines.push(`checkpoint: ${r.checkpoint.tag} — restore with \`cdir undo\``);
  lines.push(`record: ${outcome.recordPath}`);
  if (r.staleClaim) lines.push(`note: ${r.staleClaim}`);
  if (opts.brief) {
    // The violations are the Change Report's to list; the way out is ours.
  } else if (r.keepResults.length > 0) {
    lines.push(`KEEP:`);
    for (const k of r.keepResults) {
      const mark = k.status === "ok" ? "✓" : k.status === "violated" ? "✗" : k.status === "deferred" ? "~" : "?";
      lines.push(`  ${mark} ${k.kind}: ${k.detail}`);
    }
  }
  if (!opts.brief && r.changed.length > 0) {
    lines.push(`changed files:`);
    for (const c of r.changed) {
      const tag =
        c.class === "denied" ? "DENIED" : c.class === "out-of-budget" ? "OUT-OF-BUDGET" : "in-budget";
      lines.push(`  ${c.path}  [${tag}]`);
    }
  }
  if (r.violations.length > 0) {
    if (opts.brief) {
      // A damaged/edited agreement may prevent the follow-up report from loading.
      const integrity = r.violations.filter((v) => v.startsWith("AGREEMENT CHANGED:"));
      for (const v of integrity) lines.push(`  ✗ ${v}`);
      lines.push(``, `${r.violations.length} violation(s) — ${integrity.length ? "see run record and Change Report." : "listed in the Change Report below."}`);
    } else {
      lines.push(``, `VIOLATIONS (${r.violations.length}):`);
      for (const v of r.violations) lines.push(`  ✗ ${v}`);
    }
    lines.push(
      ``,
      `Nothing was reverted automatically — you decide:`,
      `  cdir undo            restore the checkpoint (${r.checkpoint.tag})`,
    );
    // --allow-expand accepts scope growth and nothing else: offered for a
    // failed check or a broken promise, it points at an override that
    // cannot help.
    if (!r.allowExpand && !r.changed.some((c) => c.class === "denied") && scopeViolations(r.changed, r.budget).length > 0) {
      lines.push(`  cdir run ${r.lockId} --allow-expand -- ...   re-run accepting the expanded scope (logged override)`);
    }
  } else if (r.allowExpand) {
    lines.push(``, `note: --allow-expand was passed; out-of-budget scope was accepted (logged override).`);
  }
  return lines.join("\n");
}
