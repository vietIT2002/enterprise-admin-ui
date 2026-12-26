// scripts/audit-cli.mjs behind a sign-in (--cookie, --expect-text), against the fixture app.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp } from './app/server.mjs';
import { base, run } from './helpers/audit-cli.mjs';

// Signed-in mode, against the fixture app.
let app;
const sessionCookie = async (user) => {
  const res = await fetch(`${app.url}/__test/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user }) });
  return (await res.json()).cookie;
};
before(async () => {
  app = await startApp();
});
after(() => app.close());

test('Setup: a signed-out page with --expect-text exits 2 with the redirect named', async () => {
  const r = await run([`${app.url}/orders`, '--expect-text', 'Signed in as']);
  assert.equal(r.code, 2, r.output);
  assert.match(r.output, /Setup: redirected to \/login/);
});

test('signed-in: the admin cookie and the right text audit the page', async () => {
  const r = await run([`${app.url}/orders`, '--cookie', await sessionCookie('lan'), '--expect-text', 'Signed in as Lan · Admin', '--json']);
  const [page] = JSON.parse(r.stdout);
  assert.equal(page.error, null, r.output);
  assert.ok(page.result);
});

test('signed-in: --cookie-env and --cookie-file sign in with the cookie off the command line', async () => {
  const cookie = await sessionCookie('lan');
  const env = await run([`${app.url}/orders`, '--cookie-env', 'EAUI_TEST_SESSION', '--expect-text', 'Signed in as Lan · Admin', '--json'], { env: { EAUI_TEST_SESSION: cookie } });
  assert.equal(JSON.parse(env.stdout)[0].error, null, env.output);
  const dir = mkdtempSync(join(tmpdir(), 'eaui-cookie-'));
  try {
    writeFileSync(join(dir, 'session.txt'), `# test session\n${cookie}\n`);
    const file = await run([`${app.url}/orders`, '--cookie-file', join(dir, 'session.txt'), '--expect-text', 'Signed in as Lan · Admin', '--json']);
    assert.equal(JSON.parse(file.stdout)[0].error, null, file.output);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Setup: the viewer is not the admin text', async () => {
  const r = await run([`${app.url}/orders`, '--cookie', await sessionCookie('minh'), '--expect-text', 'Lan · Admin']);
  assert.equal(r.code, 2, r.output);
  assert.match(r.output, /Setup: "Lan · Admin" not found/);
});

test('signed-in: the cookie reaches the --checks tabs (no setup error)', async () => {
  const r = await run([`${app.url}/orders`, '--cookie', await sessionCookie('lan'), '--expect-text', 'Signed in as Lan', '--checks', '--disposable', '--require', 'search', '--json']);
  const [page] = JSON.parse(r.stdout);
  assert.equal(page.error, null, r.output);
  assert.ok(page.checks, r.output);
  assert.ok(!JSON.stringify(page.checks).includes('Setup:'), JSON.stringify(page.checks));
});

test('signed-in: the cookie is sent to /api fetches on a deep route (path /)', async () => {
  const r = await run([`${base}/deep/a/b`, '--cookie', 'a=b', '--expect-text', 'echo:b', '--json']);
  const [page] = JSON.parse(r.stdout);
  assert.equal(page.error, null, r.output);
});

test('Setup: a client-side redirect after load is a setup failure with --cookie', async () => {
  const r = await run([`${base}/js-redirect`, '--cookie', 'a=b']);
  assert.equal(r.code, 2, r.output);
  assert.match(r.output, /Setup: redirected to \/login-page/);
});

test('Setup: an app with hash routes that goes from #/orders to #/login is a setup failure', async () => {
  const expired = await run([`${base}/spa#/orders`, '--cookie', 'sid=expired']);
  assert.equal(expired.code, 2, expired.output);
  assert.match(expired.output, /Setup: redirected to \/spa#\/login —/);
  const text = await run([`${base}/spa#/orders`, '--expect-text', 'Kho']);
  assert.match(text.output, /Setup: redirected to \/spa#\/login —/);
  // Neither a new query in the route (#/orders?page=1) nor a plain anchor is a redirect.
  const ok = await run([`${base}/spa#/orders`, `${base}/spa#t`, '--cookie', 'sid=ok', '--json']);
  assert.deepEqual(JSON.parse(ok.stdout).map((p) => p.error), [null, null], ok.output);
});

test('a client-side redirect without the new flags is audited as before', async () => {
  const r = await run([`${base}/js-redirect`, '--json']);
  const [page] = JSON.parse(r.stdout);
  assert.ok(!String(page.error).startsWith('Setup:'), r.output);
});

test('signed-in: --cookie alone reaches the --states and --checks tabs', async () => {
  const r = await run([`${app.url}/orders`, '--cookie', await sessionCookie('lan'), '--states', '--checks', '--disposable', '--json']);
  const [page] = JSON.parse(r.stdout);
  assert.equal(page.error, null, r.output);
  assert.equal(page.states.length, 3, r.output);
  assert.ok(!JSON.stringify([page.states, page.checks]).includes('Setup:'), r.output);
});

test('Setup: without the cookie the --states and --checks run is a setup failure', async () => {
  const r = await run([`${app.url}/orders`, '--expect-text', 'Signed in as', '--states', '--checks', '--disposable']);
  assert.equal(r.code, 2, r.output);
  assert.match(r.output, /Setup: redirected to \/login/);
});

test('reference UI: /orders and the edit form audit with no error', async () => {
  const cookie = await sessionCookie('lan');
  for (const [path, type] of [['/orders', 'list'], ['/orders/SO-1005/edit', 'form']]) {
    const r = await run([`${app.url}${path}`, '--cookie', cookie, '--type', type, '--expect-text', 'Signed in as Lan', '--json']);
    const [page] = JSON.parse(r.stdout);
    assert.equal(page.error, null, r.output);
    const errors = page.result.violations.filter((v) => v.severity === 'error');
    assert.deepEqual(errors, [], path);
  }
});

test('reference UI: the search check passes on /orders', async () => {
  const r = await run([`${app.url}/orders`, '--cookie', await sessionCookie('lan'), '--checks', '--disposable', '--require', 'search', '--json']);
  const [page] = JSON.parse(r.stdout);
  assert.equal(page.error, null, r.output);
  assert.equal(page.checks.find((c) => c.check === 'search').status, 'pass', r.output);
});
