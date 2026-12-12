#!/usr/bin/env node
// Exercise the real compiled CLI in disposable Git repositories; no agent or API.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const YAML = require('yaml');

const cli = path.resolve(__dirname, '../dist/src/cli.js');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cdir-demo-'));
const config = path.join(temp, 'gitconfig');
fs.writeFileSync(config, '');
const env = { ...process.env, GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: '1' };
// Avoid accidentally addressing a caller's repository through inherited Git state.
for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete env[key];

function run(root, command, args, expected = 0) {
  const result = spawnSync(command, args, { cwd: root, env, encoding: 'utf8', timeout: 120000 });
  if (result.error) throw result.error;
  assert.equal(result.status, expected, `${command} ${args.join(' ')}\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
}
function cdir(root, args, expected = 0) {
  return run(root, process.execPath, ['--liftoff-only', cli, ...args], expected);
}
function write(root, file, content) {
  const target = path.join(root, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

function scenario(name, bad) {
  const root = path.join(temp, name);
  fs.mkdirSync(root);
  write(root, '.gitignore', '.codedirector/\n');
  write(root, 'src/preview.cjs', 'module.exports = text => text.toUpperCase();\n');
  write(root, 'src/export.cjs', 'console.log("export:v1");\n');
  write(root, 'test/check.cjs', 'const assert = require("node:assert/strict");\nassert.equal(require("../src/preview.cjs")("Hi"), "hi");\n');
  for (const args of [['init', '-q'], ['config', 'user.name', 'Demo'], ['config', 'user.email', 'demo@example.invalid'], ['add', '.'], ['commit', '-qm', 'reference']]) run(root, 'git', args);
  const drafted = cdir(root, ['lock', 'new', 'Render lowercase preview; preserve export', '--goal', 'Preview renders lowercase; export output stays identical', '--budget-files', 'src/preview.cjs', '--deny', 'src/export.cjs', '--keep', 'output-unchanged:node src/export.cjs', '--verify-command', 'node test/check.cjs', '--verify-timeout', '30000']);
  const id = /drafted (IL-\d+)/.exec(drafted)?.[1];
  assert.ok(id, drafted);
  // The script stands in for a human reviewing the fixture's exact agreement.
  const dir = path.join(root, '.codedirector', 'locks');
  const file = path.join(dir, fs.readdirSync(dir).find(f => f.startsWith(`${id}-`) && f.endsWith('.yaml')));
  const lock = YAML.parse(fs.readFileSync(file, 'utf8'));
  lock.interpretation = 'Only change preview casing; export bytes must match.';
  lock.change = 'Change preview.cjs only.';
  lock.accept = ['Confirm the intended preview behavior; broader behavior is not covered.'];
  assert.deepEqual(lock.budget.files, ['src/preview.cjs']);
  assert.deepEqual(lock.deny, ['src/export.cjs']);
  fs.writeFileSync(file, YAML.stringify(lock));
  cdir(root, ['lock', 'check', id]);
  cdir(root, ['lock', 'activate', id]);
  const edit = 'const fs=require("node:fs");fs.writeFileSync("src/preview.cjs", "module.exports = text => text.toLowerCase();\\n");' +
    (bad ? 'fs.writeFileSync("src/export.cjs", "console.log(\\"export:v2\\");\\n");' : '');
  console.log(`\n=== ${name}: actual cdir run output ===`);
  console.log(cdir(root, ['run', id, '--', process.execPath, '-e', edit], bad ? 1 : 0));
  // Report separately for machine-checkable assertions. The run's exit is
  // already asserted, and report must not erase the recorded failure.
  const report = JSON.parse(cdir(root, ['report', id, '--format', 'json'], bad ? 1 : 0));
  assert.equal(report.verdict, bad ? 'failed' : 'verified');
  assert.ok(report.changed.some(c => c.path === 'src/preview.cjs'));
  assert.ok(report.items.some(i => i.source === 'verify-command' && i.verdict === 'held'));
  assert.ok(report.items.some(i => i.clauseKind === 'output-unchanged' && i.verdict === (bad ? 'violated' : 'held')));
  if (bad) {
    assert.ok(report.changed.some(c => c.path === 'src/export.cjs' && c.class === 'denied'));
    assert.match(fs.readFileSync(path.join(root, 'src/export.cjs'), 'utf8'), /export:v2/);
  } else {
    assert.equal(report.changed.length, 1);
  }
}

try {
  scenario('intended-change', false);
  scenario('protected-output-regression', true);
  console.log('Both CLI scenarios met their expected outcomes.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
