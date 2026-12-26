// The GitHub Action: action.yml and tools/audit-action.mjs agree on the inputs, the arguments are built without a
// shell, the cookie never reaches a command line, and a run exits as audit-cli does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { INPUTS, actionArgs, badSwitch, scanArgs } from '../tools/audit-action.mjs';
import { ROOT } from '../tools/build-adapters.mjs';

const ACTION = readFileSync(join(ROOT, 'action.yml'), 'utf8').replace(/\r\n?/g, '\n');
const RUNNER = join(ROOT, 'tools/audit-action.mjs');

// The input names: the two-space keys between "inputs:" and "runs:".
const declared = () => {
  const block = ACTION.slice(ACTION.indexOf('\ninputs:\n'), ACTION.indexOf('\nruns:\n'));
  return Array.from(block.matchAll(/^ {2}([a-z-]+):$/gm), (m) => m[1]);
};

test('action.yml declares every input the runner reads, and nothing else', () => {
  assert.deepEqual(declared().sort(), Object.keys(INPUTS).sort());
});

test('action.yml hands each input to the runner as its environment variable, never inside the script', () => {
  for (const [name, variable] of Object.entries(INPUTS)) {
    assert.ok(ACTION.includes(`${variable}: \${{ inputs.${name} }}`), `${name} → ${variable}`);
  }
  const run = ACTION.slice(ACTION.indexOf('- name: Audit'));
  assert.doesNotMatch(run.slice(run.indexOf('run:')), /\$\{\{/, 'the Audit step script has no ${{ }} expression');
  assert.match(ACTION, /run: node "\$GITHUB_ACTION_PATH\/tools\/audit-action\.mjs"/);
});

test('actionArgs: targets and extra args split on spaces; other inputs stay one argument', () => {
  const env = {
    EAUI_TARGETS: 'http://localhost:3000/orders\n  http://localhost:3000/customers ',
    EAUI_TYPE: 'list',
    EAUI_STATES: 'true',
    EAUI_CHECKS: 'TRUE',
    EAUI_DISPOSABLE: 'false',
    EAUI_REQUIRE: 'search,export',
    EAUI_EXPECT_TEXT: 'Signed in as Lan · Admin',
    EAUI_STRICT: '',
    EAUI_ARGS: '--timeout 120',
  };
  assert.deepEqual(actionArgs(env), [
    'http://localhost:3000/orders',
    'http://localhost:3000/customers',
    '--format', 'github',
    '--type', 'list',
    '--states',
    '--checks',
    '--require', 'search,export',
    '--expect-text', 'Signed in as Lan · Admin',
    '--timeout', '120',
  ]);
});

test('badSwitch: states, checks, disposable and strict take true or false, in any case, or nothing', () => {
  for (const name of ['states', 'checks', 'disposable', 'strict']) {
    for (const value of ['true', 'false', 'True', 'FALSE', ' true ', '', undefined]) assert.equal(badSwitch({ [INPUTS[name]]: value }), null, `${name}: ${value}`);
    for (const value of ['yes', 'on', '1', 'no']) assert.equal(badSwitch({ [INPUTS[name]]: value }), `The input "${name}" takes true or false, not "${value}".`);
  }
});

test('actionArgs: the cookie stays in its environment variable and the audit reads it with --cookie-env', () => {
  const args = actionArgs({ EAUI_TARGETS: 'http://x/', EAUI_COOKIE: 'sid=secret-value' });
  assert.deepEqual(args, ['http://x/', '--format', 'github', '--cookie-env', 'EAUI_COOKIE']);
  assert.ok(!args.join(' ').includes('secret-value'));
});

test('scanArgs: folders and extra args split on spaces; no folder means no scan; strict reaches the scan too', () => {
  assert.equal(scanArgs({ EAUI_TARGETS: 'http://x/' }), null);
  assert.deepEqual(scanArgs({ EAUI_SCAN: 'src\n apps/admin ', EAUI_SCAN_ARGS: '--exclude marketing', EAUI_STRICT: 'true' }), ['src', 'apps/admin', '--format', 'github', '--strict', '--exclude', 'marketing']);
});

const runAction = (env) =>
  new Promise((resolve) => {
    execFile(process.execPath, [RUNNER], { cwd: ROOT, env: { ...process.env, ...env }, timeout: 180000 }, (err, stdout, stderr) => {
      resolve({ code: err ? err.code : 0, output: stdout + stderr });
    });
  });

test('a run exits as audit-cli does: 0 for a clean page, 1 for an ✗ error, 2 with no targets', async () => {
  const clean = await runAction({ EAUI_TARGETS: 'tests/fixtures/list-clean.html', EAUI_TYPE: 'list' });
  assert.equal(clean.code, 0, clean.output);
  const broken = await runAction({ EAUI_TARGETS: 'tests/fixtures/form-mistakes.html', EAUI_TYPE: 'form' });
  assert.equal(broken.code, 1, broken.output);
  assert.match(broken.output, /✗ sticky-inert/);
  const none = await runAction({ EAUI_TARGETS: ' ' });
  assert.equal(none.code, 2, none.output);
  assert.match(none.output, /Nothing to check/);
});

test('an input that is neither true nor false stops the step, before anything runs', async () => {
  const strict = await runAction({ EAUI_TARGETS: 'tests/fixtures/list-pager-no-size.html', EAUI_TYPE: 'list', EAUI_STRICT: 'yes' });
  assert.deepEqual([strict.code, strict.output.trim()], [2, 'The input "strict" takes true or false, not "yes".']);
  const states = await runAction({ EAUI_SCAN: 'tests/fixtures/list-clean.html', EAUI_STATES: '1' });
  assert.deepEqual([states.code, states.output.trim()], [2, 'The input "states" takes true or false, not "1".'], 'also when only the scan runs');
});

test('the scan runs alone, without a browser, and with the audit the step ends with the worse exit code', async () => {
  const summary = join(mkdtempSync(join(tmpdir(), 'eaui-action-')), 'summary.md');
  const scan = await runAction({ EAUI_SCAN: 'tests/fixtures/form-mistakes.html', CHROME_PATH: '/no/such/browser', GITHUB_STEP_SUMMARY: summary });
  assert.equal(scan.code, 1, scan.output);
  assert.match(scan.output, /::error file=tests\/fixtures\/form-mistakes\.html,line=\d+,col=\d+,title=icon-button-name::/);
  const both = await runAction({ EAUI_SCAN: 'tests/fixtures/list-clean.html', EAUI_TARGETS: 'tests/fixtures/form-mistakes.html', EAUI_TYPE: 'form', GITHUB_STEP_SUMMARY: summary });
  assert.equal(both.code, 1, both.output);
  assert.match(both.output, /::error file=tests\/fixtures\/form-mistakes\.html,title=sticky-inert on /);
  const text = readFileSync(summary, 'utf8');
  rmSync(dirname(summary), { recursive: true, force: true });
  assert.match(text, /^### Source scan[\s\S]*\n### Audit \(form\)\n/, 'the job summary holds both reports');
});
