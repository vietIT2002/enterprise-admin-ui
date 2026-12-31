// scripts/audit-cli.mjs end to end: the fixtures, the exit codes and the page states (--states).
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FIXTURES, loadFixtures } from './fixture-pages.mjs';
import { CLEAN, CLI, base, ownTmp, profilesIn, run } from './helpers/audit-cli.mjs';

test('fixtures through the CLI match their declared rules', async () => {
  const groups = new Map();
  for (const f of loadFixtures()) groups.set(f.pageType, [...(groups.get(f.pageType) || []), f]);
  for (const [pageType, fixtures] of groups) {
    const { stdout, stderr } = await run(['--json', ...(pageType ? ['--type', pageType] : []), ...fixtures.map((f) => f.path)]);
    const pages = JSON.parse(stdout || '[]');
    assert.equal(pages.length, fixtures.length, `pageType ${pageType}: one result per fixture\n${stderr}`);
    fixtures.forEach((f, i) => {
      assert.equal(pages[i].error, null, `${f.file}: ${pages[i].error}`);
      assert.deepEqual(pages[i].result.violations.map((v) => v.rule).sort(), f.expected, f.file);
    });
  }
});

test('exit 0 on a clean page, 1 on an error', async () => {
  assert.equal((await run([CLEAN, '--type', 'list'])).code, 0);
  const tells = await run([join(FIXTURES, 'list-template-tells.html'), '--type', 'list']);
  assert.equal(tells.code, 1, tells.output);
  assert.match(tells.stdout, /✗ table-above-fold/);
});

test('warnings fail only with --strict', async () => {
  const relaxed = await run([`${base}/caps`]);
  assert.equal(relaxed.code, 0, relaxed.output);
  assert.match(relaxed.stdout, /! uppercase-text/);
  assert.equal((await run([`${base}/caps`, '--strict'])).code, 1);
});

test('a folder: every HTML file in it is audited and named, and one with an error decides the exit code', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'eaui-pages-'));
  try {
    mkdirSync(join(dir, 'pages', 'old'), { recursive: true });
    mkdirSync(join(dir, 'empty'));
    copyFileSync(CLEAN, join(dir, 'pages', 'orders.html'));
    copyFileSync(join(FIXTURES, 'list-template-tells.html'), join(dir, 'pages', 'old', 'orders.html'));
    const names = [join('pages', 'old', 'orders.html'), join('pages', 'orders.html')];
    const text = await run(['pages', '--type', 'list'], { cwd: dir });
    assert.equal(text.code, 1, text.output);
    for (const name of names) assert.ok(text.stdout.includes(`${name}  (pageType: list)`), text.output);
    const pages = JSON.parse((await run(['pages', '--type', 'list', '--states', '--checks', '--json'], { cwd: dir })).stdout);
    assert.deepEqual(pages.map((p) => [p.target, p.error, p.states.length, p.checks.length > 0]), names.map((name) => [name, null, 3, true]));

    const none = await run(['empty'], { cwd: dir });
    assert.equal(none.code, 2, none.output);
    assert.match(none.stderr, /^No HTML files in this folder: empty$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a missing file exits 2', async () => {
  const r = await run(['no-such-page.html']);
  assert.equal(r.code, 2);
  assert.match(r.output, /File not found/);
});

test('an unknown --type exits 2 and lists the types', async () => {
  const r = await run([CLEAN, '--type', 'lists']);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /list, detail, form, dashboard/);
});

test('an HTTP error exits 2', async () => {
  const r = await run([`${base}/missing`]);
  assert.equal(r.code, 2, r.output);
  assert.match(r.output, /HTTP 404/);
});

test('a source file, a data file or an API answer is not a page: exit 2, not a score of 100', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'eaui-source-'));
  try {
    const sources = {
      'orders.tsx': 'export default function Orders() { return <main><h1>Orders</h1></main>; }',
      'orders.ts': 'export const orders = [];',
      'Orders.vue': '<script setup>\nconst n = 1\n</script>\n<template><h1>Orders</h1></template>',
      'notes.md': '<h1 align="center">Notes</h1>\n\nSome *notes*.',
      'orders.json': '{"orders":[]}',
    };
    for (const [name, text] of Object.entries(sources)) writeFileSync(join(dir, name), text);
    copyFileSync(CLEAN, join(dir, 'page.htm'));
    const files = await run([...Object.keys(sources), 'page.htm', '--type', 'list', '--json'], { cwd: dir });
    assert.equal(files.code, 2, files.output);
    const pages = JSON.parse(files.stdout);
    for (const page of pages.slice(0, -1)) assert.match(String(page.error), /^Not an HTML page \([\w./+-]+\)\. To audit what a source file renders, run the app and give the URL/, page.target);
    assert.equal(pages.at(-1).result?.score, 100, 'an .htm file is a page');
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  const urls = await run([`${base}/unauthorized.json`, `${base}/orders.csv`, `${base}/xhtml`, '--json']);
  assert.equal(urls.code, 2, urls.output);
  const [json, csv, xhtml] = JSON.parse(urls.stdout);
  assert.equal(json.error, `Not an HTML page (application/json) from ${base}/unauthorized.json`);
  assert.equal(csv.error, `Not an HTML page (text/csv) from ${base}/orders.csv`);
  assert.equal(xhtml.error, null);
});

test('a page that shows nothing, as after a crash, is not audited: exit 2, with its first error', async () => {
  const blank = await run([`${base}/blank-crash`, `${base}/blank-no-script`, `${base}/blank-main`, '--type', 'list', '--json']);
  assert.equal(blank.code, 2, blank.output);
  assert.deepEqual(JSON.parse(blank.stdout).map((p) => [p.error, p.result]), [
    ['The page is empty: no visible text, form control or canvas in its main region. It threw "Error: render failed"', null],
    [`The page is empty: no visible text, form control or canvas. Its script ${base}/assets/gone.js did not load (HTTP 404)`, null],
    ['The page is empty: no visible text, form control or canvas in its main region. It threw "TypeError: orders is undefined"', null],
  ]);
  const text = await run([`${base}/blank-crash`]);
  assert.match(text.stdout, /✗ Could not audit: The page is empty: [^\n]*render failed/);
});

test('a page that shows little is audited: an empty state with an unrelated error, a canvas, a message beside a hidden main', async () => {
  const pages = JSON.parse((await run([`${base}/empty-state`, `${base}/canvas`, `${base}/hidden-main`, '--json'])).stdout);
  assert.deepEqual(pages.map((p) => [p.error, p.result && p.result.score]), [[null, 100], [null, 100], [null, 100]]);
});

test('--consistency does not read a page that shows nothing', async () => {
  const r = await run(['--consistency', `${base}/checks`, `${base}/blank-main`]);
  assert.equal(r.code, 2, r.output);
  assert.match(r.stdout, /✗ blank-main: could not read: The page is empty/);
});

test('a refused connection exits 2', async () => {
  const closed = createServer();
  await new Promise((resolve) => closed.listen(0, '127.0.0.1', resolve));
  const port = closed.address().port;
  await new Promise((resolve) => closed.close(resolve));
  const r = await run([`http://127.0.0.1:${port}/orders`]);
  assert.equal(r.code, 2, r.output);
  assert.match(r.output, /ERR_CONNECTION_REFUSED/);
  assert.ok(r.ms < 30000, `took ${r.ms} ms`);
});

test('the CLI exits as soon as its work is done', async () => {
  // A refused connection needs no settling: the run is launch + one failed navigation + close.
  const closed = createServer();
  await new Promise((resolve) => closed.listen(0, '127.0.0.1', resolve));
  const port = closed.address().port;
  await new Promise((resolve) => closed.close(resolve));
  const r = await run([`http://127.0.0.1:${port}/orders`]);
  assert.equal(r.code, 2, r.output);
  assert.ok(r.ms < 8000, `took ${r.ms} ms; a timer left running keeps the process alive`);
});

test('pages in one run do not share storage or cookies', async () => {
  const r = await run([`${base}/store-a`, `${base}/store-b`, '--json']);
  const pages = JSON.parse(r.stdout);
  assert.equal(pages.length, 2);
  assert.deepEqual(pages[1].result.violations.map((v) => v.rule), [], pages[1].result.summary);
});

test('--states checks ?state=empty, error and loading on a page that has them', async () => {
  const r = await run([`${base}/stateful`, '--type', 'list', '--states']);
  assert.equal(r.code, 0, r.output);
  for (const line of [/✓ empty/, /✓ error/, /✓ loading/]) assert.match(r.stdout, line);
  const json = JSON.parse((await run([`${base}/stateful`, '--type', 'list', '--states', '--json'])).stdout);
  assert.deepEqual(json[0].states.map((s) => [s.state, s.ok]), [['empty', true], ['error', true], ['loading', true]]);
  assert.match(json[0].states[0].url, /\/stateful\?state=empty$/);
});

test('--states fails a page that ignores ?state=', async () => {
  const r = await run([`${base}/stateless`, '--type', 'list', '--states']);
  assert.equal(r.code, 1, r.output);
  assert.match(r.stdout, /✗ empty: \?state=empty shows the same page as without it/);
  assert.match(r.stdout, /✗ error:/);
  assert.match(r.stdout, /✗ loading:/);
});

test('a page that does not finish within --timeout stops the browser, and the next page still gets audited', async () => {
  const own = ownTmp();
  let r;
  try {
    r = await run([`${base}/slow-load`, CLEAN, '--type', 'list', '--timeout', '3', '--json'], { env: own.env });
    assert.deepEqual(profilesIn(own.dir), [], "the stopped browser's profile is removed too");
  } finally {
    rmSync(own.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  assert.equal(r.code, 2, r.output);
  assert.ok(r.ms < 20000, `took ${r.ms} ms`);
  const [slow, clean] = JSON.parse(r.stdout);
  assert.match(slow.error, /did not finish within 3 s/);
  assert.equal(clean.error, null, 'a new browser audits the next page');
  assert.equal(clean.result.score, 100);
});

test('--states: a detail page keeps its label–value fields in ?state=empty; they are not data rows', async () => {
  const [page] = JSON.parse((await run([`${base}/detail-states`, '--type', 'detail', '--states', '--json'])).stdout);
  assert.deepEqual(page.states.map((s) => [s.state, s.ok, s.problems.join('; ')]), [['empty', true, ''], ['error', true, ''], ['loading', true, '']]);
});

test('--states: data rows whose first cell is a row header still count as data rows', async () => {
  // The page ignores ?state=, so ?state=empty still shows its 2 order lines (and its 3 fields, which do not count).
  const [page] = JSON.parse((await run([`${base}/detail-stateless-row-headers`, '--type', 'detail', '--states', '--json'])).stdout);
  assert.match(page.states[0].problems.join('; '), /(^|; )2 data rows still show/);
});

test('without --states, no state is checked', async () => {
  const [page] = JSON.parse((await run([`${base}/stateless`, '--type', 'list', '--json'])).stdout);
  assert.equal(page.states, null);
});

test('--states results carry a status', async () => {
  const [page] = JSON.parse((await run([`${base}/stateful`, '--type', 'list', '--states', '--json'])).stdout);
  assert.deepEqual(page.states.map((s) => s.status), ['pass', 'pass', 'pass']);
  const [bad] = JSON.parse((await run([`${base}/stateless`, '--type', 'list', '--states', '--json'])).stdout);
  assert.deepEqual(bad.states.map((s) => s.status), ['fail', 'fail', 'fail']);
});
