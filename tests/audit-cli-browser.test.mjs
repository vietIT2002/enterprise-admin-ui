// scripts/audit-cli.mjs and its browser: redirects, slow, broken and stalled pages, temp profiles and stopping a run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../tools/build-adapters.mjs';
import { findBrowser } from '../skills/enterprise-admin-ui/scripts/audit-cli.mjs';
import { FIXTURES } from './fixture-pages.mjs';
import { CLEAN, CLI, ENV, FAKE_BROWSER, POSIX, base, ownTmp, profilesIn, run } from './helpers/audit-cli.mjs';

test('a temp profile left by a killed run is removed by the next run', async () => {
  const own = ownTmp();
  const stale = join(own.dir, `eaui-audit-left-by-a-killed-run-${process.pid}`);
  mkdirSync(stale, { recursive: true });
  const old = Date.now() / 1000 - 2 * 24 * 3600;
  utimesSync(stale, old, old);
  try {
    assert.equal((await run([CLEAN, '--type', 'list'], { env: own.env })).code, 0);
    assert.equal(existsSync(stale), false);
  } finally {
    rmSync(own.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('Ctrl+C stops the run and removes its temp profile', { skip: !POSIX && 'Windows cannot send SIGINT to a child process' }, async () => {
  const own = ownTmp();
  const child = spawn(process.execPath, [CLI, `${base}/never`], { cwd: ROOT, env: { ...ENV, ...own.env }, stdio: 'ignore' });
  await new Promise((resolve) => setTimeout(resolve, 3000)); // the browser is up and the page is settling
  child.kill('SIGINT');
  const code = await new Promise((resolve) => child.once('exit', (c, signal) => resolve(c ?? signal)));
  assert.equal(code, 130);
  try {
    assert.deepEqual(profilesIn(own.dir), [], 'no temp profile left behind');
  } finally {
    rmSync(own.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('a browser that sends a message that is not JSON exits 2', { skip: !POSIX && 'the fake browser is a script, which Windows cannot run as a program' }, async () => {
  chmodSync(FAKE_BROWSER, 0o755);
  const r = await run([CLEAN, '--browser', FAKE_BROWSER], { env: { FAKE_BROWSER_MODE: 'garbage' } });
  assert.equal(r.code, 2, r.output);
  assert.match(r.output, /not JSON/);
});

test('a browser that ignores SIGTERM is killed, and the CLI exits', { skip: !POSIX && 'the fake browser is a script, which Windows cannot run as a program' }, async () => {
  chmodSync(FAKE_BROWSER, 0o755);
  const dir = mkdtempSync(join(tmpdir(), 'eaui-fake-'));
  const pidFile = join(dir, 'pid');
  // The same run with 2 s for the start instead of 60.
  const script = join(dir, 'run.mjs');
  writeFileSync(script, `import { auditTargets } from ${JSON.stringify(pathToFileURL(CLI).href)};
await auditTargets([${JSON.stringify(CLEAN)}], { browser: ${JSON.stringify(FAKE_BROWSER)}, startTimeoutMs: 2000 }).catch((err) => { console.error(err.message); process.exitCode = 2; });`);
  try {
    const r = await run([], { cli: script, env: { FAKE_BROWSER_MODE: 'stubborn', FAKE_BROWSER_PID_FILE: pidFile }, timeout: 60000 });
    assert.equal(r.code, 2, r.output || `(no output; killed after ${r.ms} ms)`);
    assert.match(r.output, /Browser could not start \(no answer in 2 s\)/);
    const pid = Number(readFileSync(pidFile, 'utf8'));
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' }, 'the fake browser is no longer running');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a browser that needs 16 s to start, as Chrome can on a cold CI machine, is waited for', { skip: !POSIX && 'the fake browser is a script, which Windows cannot run as a program' }, async () => {
  chmodSync(FAKE_BROWSER, 0o755);
  const r = await run([CLEAN, '--browser', FAKE_BROWSER], { env: { FAKE_BROWSER_MODE: 'slow', FAKE_BROWSER_DELAY_MS: '16000' } });
  assert.match(r.output, /Could not audit: [^\n]*the fake browser has no tabs/, 'the browser started, and refused to open a tab');
});

// A browser that is killed while it loads an address `crashes` matches, as the system does when memory runs out. The
// wrapper becomes the real browser, so the process id it writes is the browser's.
async function runWithCrash(args, crashes, names = ['one', 'two', 'three']) {
  const dir = mkdtempSync(join(tmpdir(), 'eaui-crash-'));
  const pidFile = join(dir, 'pid');
  const wrapper = join(dir, 'browser.sh');
  writeFileSync(wrapper, `#!/bin/sh\necho $$ > '${pidFile}'\nexec '${findBrowser()}' "$@"\n`, { mode: 0o755 });
  const page = readFileSync(CLEAN);
  const server = createServer((req, res) => {
    if (crashes(req.url)) process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGKILL');
    else res.setHeader('content-type', 'text/html').end(page);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const own = ownTmp();
  try {
    const r = await run([...names.map((name) => `http://127.0.0.1:${server.address().port}/${name}`), '--json', '--browser', wrapper, ...args], { env: own.env });
    assert.deepEqual(profilesIn(own.dir), [], 'no temp profile left behind');
    return { code: r.code, report: JSON.parse(r.stdout) };
  } finally {
    server.close();
    for (const folder of [dir, own.dir]) rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
const CRASHED = /^The browser crashed while this page was open \(SIGKILL\)$/;
const noWrapper = { skip: !POSIX && 'the browser is started by a shell script, which Windows cannot run as a program' };

test('after a browser crash only the page that was open has an error', noWrapper, async () => {
  const { code, report } = await runWithCrash(['--type', 'list'], (url) => url === '/one');
  assert.equal(code, 2);
  assert.match(report[0].error, CRASHED);
  assert.deepEqual(report.slice(1).map((page) => [page.error, page.result?.score]), [[null, 100], [null, 100]]);
});

test('after a browser crash --consistency reads the other pages', noWrapper, async () => {
  const { report } = await runWithCrash(['--consistency'], (url) => url === '/one');
  assert.match(report.pages[0].error, CRASHED);
  assert.deepEqual(report.pages.slice(1).map((page) => [page.error, Boolean(page.signatures)]), [[null, true], [null, true]]);
});

test('after a browser crash in a state or a check, the others run', noWrapper, async () => {
  let loads = 0; // of the page itself: for the audit, for what the checks look for, then for the search
  const { report } = await runWithCrash(['--type', 'list', '--states', '--checks'], (url) => url === '/one?state=empty' || (url === '/one' && ++loads === 3), ['one']);
  const [one] = report;
  assert.equal(one.error, null);
  assert.match(one.states[0].error, CRASHED);
  assert.deepEqual(one.states.slice(1).map((state) => state.error), [null, null]);
  const failed = one.checks.filter((check) => check.status === 'error');
  assert.equal(failed.length, 1, JSON.stringify(one.checks));
  assert.match(failed[0].error, CRASHED);
});

test('a redirect is followed and the final page audited', async () => {
  const r = await run([`${base}/old`, '--type', 'list', '--json']);
  assert.equal(r.code, 0, r.output);
  assert.match(JSON.parse(r.stdout)[0].url, /\/new$/);
});

test('mock data that loads after a skeleton is audited once loaded', async () => {
  const r = await run([`${base}/skeleton`, '--type', 'list', '--json']);
  const [page] = JSON.parse(r.stdout);
  assert.equal(page.error, null);
  assert.ok(page.result.violations.some((v) => v.rule === 'numeric-align'), page.result.summary);
  assert.equal(page.loadingPlaceholders, 0);
});

test('a page that never settles is audited after the 8 s cap', async () => {
  const json = await run([`${base}/never`, '--json']);
  assert.ok(json.ms < 25000, `took ${json.ms} ms`);
  const [page] = JSON.parse(json.stdout);
  assert.equal(page.error, null);
  assert.ok(page.loadingPlaceholders >= 1);
  const text = await run([`${base}/never`]);
  assert.match(text.stdout, /Still loading after 8 s/);
});

test('a relative path and a path with a space work', async () => {
  const relative = await run(['list-clean.html', '--type', 'list'], { cwd: FIXTURES });
  assert.equal(relative.code, 0, relative.output);
  assert.match(relative.stdout, /Score 100\/100/);
  const dir = mkdtempSync(join(tmpdir(), 'eaui-cli-'));
  try {
    mkdirSync(join(dir, 'with space'));
    copyFileSync(CLEAN, join(dir, 'with space', 'page.html'));
    const r = await run([join(dir, 'with space', 'page.html'), '--type', 'list']);
    assert.equal(r.code, 0, r.output);
    assert.match(r.stdout, /Score 100\/100/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a program that is not a browser exits 2', async () => {
  const r = await run([CLEAN, '--browser', process.execPath]);
  assert.equal(r.code, 2, r.output);
  assert.match(r.output, /Browser could not start/);
  assert.ok(r.ms < 20000, `took ${r.ms} ms`);
});

test('the CLI runs when the skill folder is a link, as npx skills add installs it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'eaui-link-'));
  const link = join(dir, 'enterprise-admin-ui');
  try {
    symlinkSync(join(ROOT, 'skills/enterprise-admin-ui'), link, 'junction'); // a junction on Windows, a symlink elsewhere
    const r = await run([join(FIXTURES, 'list-template-tells.html'), '--type', 'list'], { cli: join(link, 'scripts', 'audit-cli.mjs') });
    assert.equal(r.code, 1, r.output || '(no output)');
    assert.match(r.stdout, /✗ table-above-fold/);
  } finally {
    // Remove the link itself first, and only then the folder, so nothing is ever deleted through the link.
    try {
      unlinkSync(link);
    } catch {
      // not created
    }
    let linkGone = true;
    try {
      lstatSync(link);
      linkGone = false;
    } catch {
      // gone
    }
    if (linkGone) rmSync(dir, { recursive: true, force: true });
  }
});

test('data that arrives 1 s after load, behind a text placeholder, is audited', async () => {
  const r = await run([`${base}/late`, '--type', 'list', '--json']);
  const [page] = JSON.parse(r.stdout);
  assert.equal(page.error, null);
  assert.ok(page.result.violations.some((v) => v.rule === 'numeric-align'), page.result.summary);
});

test('the page sees a light colour scheme and a 1440×900 screen, as in the benchmark', async () => {
  const r = await run([`${base}/media`]);
  assert.equal(r.code, 0, r.output);
  assert.match(r.stdout, /Score 100\/100/);
});

test('a page that opens an alert is audited', async () => {
  const r = await run([`${base}/alert`]);
  assert.equal(r.code, 0, r.output);
  assert.match(r.stdout, /Score 100\/100/);
  assert.ok(r.ms < 20000, `took ${r.ms} ms`);
});

test('a page whose script never yields exits 2', async () => {
  const r = await run([`${base}/busy`]);
  assert.equal(r.code, 2, r.output);
  assert.match(r.output, /did not respond/);
  assert.ok(r.ms < 45000, `took ${r.ms} ms`);
});

test('a server that accepts the connection and never answers exits 2', async () => {
  const sockets = new Set();
  const silent = createTcpServer((socket) => sockets.add(socket));
  await new Promise((resolve) => silent.listen(0, '127.0.0.1', resolve));
  try {
    const r = await run([`http://127.0.0.1:${silent.address().port}/orders`]);
    assert.equal(r.code, 2, r.output);
    assert.match(r.output, /no response after 30 s/);
    assert.ok(r.ms < 45000, `took ${r.ms} ms`);
  } finally {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => silent.close(resolve));
  }
});

test('a page whose Tailwind CDN did not load exits 2', async () => {
  const r = await run([`${base}/tailwind`]);
  assert.equal(r.code, 2, r.output);
  assert.match(r.output, /Tailwind CDN did not load/);
});

test('a failed Tailwind CDN is fine when a prebuilt stylesheet brings the Tailwind styles', async () => {
  const r = await run([`${base}/tailwind-prebuilt`, '--json']);
  assert.equal(JSON.parse(r.stdout)[0].error, null, r.output);
});

test('the Tailwind v4 browser script is handled like the v3 CDN', async () => {
  const [failed, prebuilt] = JSON.parse((await run([`${base}/tailwind4`, `${base}/tailwind4-prebuilt`, '--json'])).stdout);
  assert.equal(failed.error, `Tailwind CDN did not load, so the page has none of its styles (${base}/npm/@tailwindcss/browser@4). Check the network and run again`);
  assert.equal(prebuilt.error, null);
});

test('a page that lacks its stylesheet exits 2 and names it: its own file, an @import, the app page in its place, a wrong type, a CSS framework', async () => {
  const r = await run([`${base}/css-missing`, `${base}/css-import`, `${base}/css-fallback`, `${base}/css-plain`, `${base}/css-framework`, '--json']);
  assert.equal(r.code, 2, r.output);
  const lost = (url, reason) => `Stylesheet did not load: ${url} (${reason}), so the page lacks its styles. Fix the address or the network and run again`;
  const [missing, imported, fallback, plain, framework] = JSON.parse(r.stdout).map((p) => p.error);
  assert.equal(missing, lost(`${base}/missing.css`, 'HTTP 404'));
  assert.equal(imported, lost(`${base}/missing-tokens.css`, 'HTTP 404'));
  assert.equal(fallback, lost(`${base}/clean`, 'text/html'));
  assert.equal(plain, lost(`${base}/plain.css`, 'text/plain'));
  assert.match(String(framework), /^Stylesheet did not load: https:\/\/cdn\.example\.invalid\/framework\.min\.css \(net::ERR_[A-Z_]+\), so the page lacks its styles/);
});

test('a failed font, image, analytics request, print stylesheet or font stylesheet of another site does not stop the audit', async () => {
  const r = await run([`${base}/css-spare`, '--json']);
  const [spare] = JSON.parse(r.stdout);
  assert.equal(spare.error, null, r.output);
  assert.equal(r.code, 0, r.output);
  assert.deepEqual(spare.missingStyles.map((s) => s.url), ['https://fonts.example.invalid/inter.css']);
});

test('a font whose server never answers does not stop the audit', async () => {
  const r = await run([`${base}/slow-font`, '--json']);
  assert.equal(JSON.parse(r.stdout)[0].error, null, r.output);
});

test('a browser path that does not exist exits 2', async () => {
  const r = await run([CLEAN, '--browser', join(tmpdir(), 'nope', 'chrome')]);
  assert.equal(r.code, 2);
  assert.match(r.output, /Browser not found/);
});
