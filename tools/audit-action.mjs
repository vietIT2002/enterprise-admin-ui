#!/usr/bin/env node
// Runs the source scan and the audit for the GitHub Action in action.yml. The action passes its inputs as EAUI_*
// environment variables, never inside the script, so an input cannot inject shell code; this builds the argument lists
// from them. The cookie input stays in EAUI_COOKIE and reaches the audit through --cookie-env, never on a command line.
// Both print annotations and add their report to the job summary (--format github).
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'enterprise-admin-ui', 'scripts');
export const CLI = join(SCRIPTS, 'audit-cli.mjs');
export const SCAN = join(SCRIPTS, 'scan.mjs');

// The action's inputs, by environment variable. Keep in step with action.yml (tests/action.test.mjs checks both ways).
export const INPUTS = {
  targets: 'EAUI_TARGETS',
  scan: 'EAUI_SCAN',
  'scan-args': 'EAUI_SCAN_ARGS',
  type: 'EAUI_TYPE',
  states: 'EAUI_STATES',
  checks: 'EAUI_CHECKS',
  disposable: 'EAUI_DISPOSABLE',
  require: 'EAUI_REQUIRE',
  'not-applicable': 'EAUI_NOT_APPLICABLE',
  'expect-text': 'EAUI_EXPECT_TEXT',
  cookie: 'EAUI_COOKIE',
  strict: 'EAUI_STRICT',
  args: 'EAUI_ARGS',
};

const words = (text) => (text || '').split(/\s+/).filter(Boolean);
const yes = (text) => /^true$/i.test((text || '').trim());

// The inputs that are true or false. A workflow passes every input as text, so "yes", "on" or 1 would read as false.
const SWITCHES = ['states', 'checks', 'disposable', 'strict'];

// What is wrong with the first of them that is neither, or null. An empty value is false.
export function badSwitch(env) {
  for (const name of SWITCHES) {
    const value = (env[INPUTS[name]] || '').trim();
    if (!/^(?:true|false)?$/i.test(value)) return `The input "${name}" takes true or false, not "${value}".`;
  }
  return null;
}

// The scan arguments for these inputs, or null when there is nothing to scan. Folders split on spaces and new lines.
export function scanArgs(env) {
  const targets = words(env[INPUTS.scan]);
  if (!targets.length) return null;
  return [...targets, '--format', 'github', ...(yes(env[INPUTS.strict]) ? ['--strict'] : []), ...words(env[INPUTS['scan-args']])];
}

// The audit-cli arguments for these inputs. Targets and extra args split on spaces and new lines; every other input is
// one argument, so text with spaces stays whole. args comes last, so a --format in it replaces this one.
export function actionArgs(env) {
  const get = (name) => (env[INPUTS[name]] || '').trim();
  const args = [...words(get('targets')), '--format', 'github'];
  if (get('type')) args.push('--type', get('type'));
  for (const flag of SWITCHES) if (yes(get(flag))) args.push(`--${flag}`);
  for (const flag of ['require', 'not-applicable', 'expect-text']) if (get(flag)) args.push(`--${flag}`, get(flag));
  if (get('cookie')) args.push('--cookie-env', INPUTS.cookie);
  args.push(...words(get('args')));
  return args;
}

function isMain() {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isMain()) {
  const bad = badSwitch(process.env);
  if (bad) {
    process.stderr.write(`${bad}\n`);
    process.exit(2);
  }
  const scan = scanArgs(process.env);
  const audit = words(process.env[INPUTS.targets]).length ? actionArgs(process.env) : null;
  if (!scan && !audit) {
    process.stderr.write('Nothing to check: give source folders in the scan input, or URLs or HTML files in the targets input.\n');
    process.exit(2);
  }
  // Both run, so one job shows every finding; the step ends with the worse of the two exit codes.
  const run = (script, args) => spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' }).status ?? 2;
  process.exit(Math.max(scan ? run(SCAN, scan) : 0, audit ? run(CLI, audit) : 0));
}
