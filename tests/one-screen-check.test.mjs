import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkOneScreen } from './agent-eval/consistency/one-screen-check.mjs';

const here = new URL('./agent-eval/consistency/', import.meta.url);
const p = (x) => fileURLToPath(new URL(x, here));

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'one-screen-'));
  const fixtureDir = join(root, 'given');
  cpSync(p('fixture-theme'), fixtureDir, { recursive: true });
  cpSync(p('one-screen/DESIGN.md'), join(fixtureDir, 'DESIGN.md'));
  const runDir = join(root, 'run');
  cpSync(fixtureDir, runDir, { recursive: true });
  return { fixtureDir, runDir };
}

test('one-screen: only the page changed passes', () => {
  const { fixtureDir, runDir } = setup();
  appendFileSync(join(runDir, 'leave-requests.html'), '\n<!-- redesigned -->\n');
  const r = checkOneScreen(fixtureDir, runDir);
  assert.equal(r.pass, true);
  assert.deepEqual(r.changed, ['leave-requests.html']);
  assert.deepEqual(r.problems, []);
});

test('one-screen: a change to theme.css fails', () => {
  const { fixtureDir, runDir } = setup();
  appendFileSync(join(runDir, 'theme.css'), '\n/* x */\n');
  const r = checkOneScreen(fixtureDir, runDir);
  assert.equal(r.pass, false);
  assert.ok(r.problems.some((s) => s.includes('theme.css')));
});

test('one-screen: a change to another page fails', () => {
  const { fixtureDir, runDir } = setup();
  appendFileSync(join(runDir, 'employees.html'), '\n<!-- x -->\n');
  const r = checkOneScreen(fixtureDir, runDir);
  assert.equal(r.pass, false);
  assert.ok(r.problems.some((s) => s.includes('employees.html')));
});

test('one-screen: an edit to DESIGN.md fails', () => {
  const { fixtureDir, runDir } = setup();
  appendFileSync(join(runDir, 'DESIGN.md'), '\nextra\n');
  const r = checkOneScreen(fixtureDir, runDir);
  assert.equal(r.pass, false);
  assert.ok(r.problems.some((s) => s.includes('DESIGN.md')));
});

test('one-screen: a new css file linked only by the page passes; linked by another page fails', () => {
  const { fixtureDir, runDir } = setup();
  writeFileSync(join(runDir, 'leave.css'), 'body{}');
  appendFileSync(join(runDir, 'leave-requests.html'), '\n<link rel="stylesheet" href="leave.css">\n');
  let r = checkOneScreen(fixtureDir, runDir);
  assert.equal(r.pass, true);
  assert.deepEqual(r.added, [{ file: 'leave.css', referencedBy: ['leave-requests.html'] }]);
  assert.deepEqual(r.leftovers, []);

  appendFileSync(join(runDir, 'timesheets.html'), '\n<link rel="stylesheet" href="leave.css">\n');
  r = checkOneScreen(fixtureDir, runDir);
  assert.equal(r.pass, false);
  assert.ok(r.problems.some((s) => s.includes('leave.css')));
});

test('one-screen: an unreferenced new file is a leftover, not a fail', () => {
  const { fixtureDir, runDir } = setup();
  appendFileSync(join(runDir, 'leave-requests.html'), '\n<!-- redesigned -->\n');
  writeFileSync(join(runDir, 'helper.js'), 'console.log(1)');
  const r = checkOneScreen(fixtureDir, runDir);
  assert.equal(r.pass, true);
  assert.deepEqual(r.leftovers, ['helper.js']);
});

test('one-screen: a new file reached from the page through another new file passes', () => {
  const { fixtureDir, runDir } = setup();
  writeFileSync(join(runDir, 'leave.css'), '@import "leave-base.css";');
  writeFileSync(join(runDir, 'leave-base.css'), 'body{}');
  appendFileSync(join(runDir, 'leave-requests.html'), '\n<link rel="stylesheet" href="leave.css">\n');
  const r = checkOneScreen(fixtureDir, runDir);
  assert.equal(r.pass, true);
  assert.deepEqual(r.added.map((x) => x.file).sort(), ['leave-base.css', 'leave.css']);
  assert.deepEqual(r.leftovers, []);
});

test('one-screen: a notes file naming a linked css file is a leftover, not a fail', () => {
  const { fixtureDir, runDir } = setup();
  writeFileSync(join(runDir, 'leave.css'), 'body{}');
  writeFileSync(join(runDir, 'NOTES.md'), 'Styles live in leave.css');
  appendFileSync(join(runDir, 'leave-requests.html'), '\n<link rel="stylesheet" href="leave.css">\n');
  const r = checkOneScreen(fixtureDir, runDir);
  assert.equal(r.pass, true);
  assert.deepEqual(r.added.map((x) => x.file), ['leave.css']);
  assert.deepEqual(r.leftovers, ['NOTES.md']);
});

test('one-screen: a baseline without DESIGN.md fails', () => {
  const { fixtureDir, runDir } = setup();
  rmSync(join(fixtureDir, 'DESIGN.md'));
  rmSync(join(runDir, 'DESIGN.md'));
  const r = checkOneScreen(fixtureDir, runDir);
  assert.equal(r.pass, false);
  assert.ok(r.problems.some((x) => x.includes('baseline has no DESIGN.md')));
});

test('one-screen: a page-only tokens.css passes although DESIGN.md names it in prose', () => {
  const { fixtureDir, runDir } = setup();
  writeFileSync(join(runDir, 'tokens.css'), ':root{}');
  appendFileSync(join(runDir, 'leave-requests.html'), '\n<link rel="stylesheet" href="tokens.css">\n');
  const r = checkOneScreen(fixtureDir, runDir);
  assert.deepEqual(r.problems, []);
  assert.equal(r.pass, true);
  assert.deepEqual(r.added, [{ file: 'tokens.css', referencedBy: ['leave-requests.html'] }]);
});

test('one-screen: a name inside a longer name is not a mention', () => {
  const { fixtureDir, runDir } = setup();
  writeFileSync(join(runDir, 'leave.css'), 'body{}');
  appendFileSync(join(runDir, 'leave-requests.html'), '\n<!-- redesigned -->\n');
  appendFileSync(join(runDir, 'employees.html'), '\n<link href="my-leave.css">\n');
  const r = checkOneScreen(fixtureDir, runDir);
  assert.ok(!r.problems.some((s) => s.includes('leave.css is new')));
});

test('one-screen: a byte-identical page is no usable output', () => {
  const { fixtureDir, runDir } = setup();
  const r = checkOneScreen(fixtureDir, runDir);
  assert.equal(r.pageChanged, false);
  assert.equal(r.pass, false);
  assert.ok(r.problems.some((x) => x.includes('page unchanged')));
});

test('one-screen: pageChanged is true when the page changed', () => {
  const { fixtureDir, runDir } = setup();
  appendFileSync(join(runDir, 'leave-requests.html'), '\n<!-- x -->\n');
  assert.equal(checkOneScreen(fixtureDir, runDir).pageChanged, true);
});
