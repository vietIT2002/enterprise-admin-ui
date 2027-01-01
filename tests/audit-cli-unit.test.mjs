// Unit tests for the browser-free helpers of scripts/audit-cli.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  CHECKS,
  PAGE_TYPES,
  PATTERNS,
  UsageError,
  browserArgs,
  checkState,
  createMessageReader,
  exitCode,
  expandFolders,
  failedCheck,
  findBrowser,
  formatGithub,
  formatMarkdown,
  formatText,
  judgeConfirm,
  judgeExport,
  judgeLive,
  judgePrint,
  judgeSearch,
  notApplicable,
  parseCli,
  samePath,
  searchApplied,
  stateUrl,
  sandboxBlocked,
  sweepStaleProfiles,
  toUrl,
  withRequirement,
} from '../skills/enterprise-admin-ui/scripts/audit-cli.mjs';
import { ROOT } from '../tools/build-adapters.mjs';

const FIXTURES = join(ROOT, 'tests/fixtures');

test('PAGE_TYPES lists the 11 page types in order', () => {
  assert.deepEqual([...PAGE_TYPES], ['list', 'detail', 'form', 'dashboard', 'settings', 'wizard', 'report', 'document', 'calendar', 'board', 'tree']);
});

test('parseCli: targets and flags', () => {
  assert.deepEqual(parseCli(['a.html', '--type', 'list']), { targets: ['a.html'], pageType: 'list', format: 'text', strict: false, states: false, checks: false, require: [], notApplicable: [], disposable: false, cookies: [], expectText: [], timeout: 90, viewport: { width: 1440, height: 900 }, browser: null, noSandbox: false, consistency: false, help: false });
  const all = parseCli(['--json', '--strict', '--states', '--checks', '--disposable', '--timeout', '120', '--browser', '/x/chrome', '--no-sandbox', 'a', 'b']);
  assert.deepEqual(all, { targets: ['a', 'b'], pageType: null, format: 'json', strict: true, states: true, checks: true, require: [], notApplicable: [], disposable: true, cookies: [], expectText: [], timeout: 120, viewport: { width: 1440, height: 900 }, browser: '/x/chrome', noSandbox: true, consistency: false, help: false });
});

test('parseCli: viewport accepts complete positive pixel dimensions only', () => {
  assert.deepEqual(parseCli(['a']).viewport, { width: 1440, height: 900 });
  assert.deepEqual(parseCli(['a', '--viewport', '390x844']).viewport, { width: 390, height: 844 });
  assert.deepEqual(parseCli(['a', '--viewport=320x180']).viewport, { width: 320, height: 180 });
  for (const bad of ['', '0x844', '390x0', '390.5x844', '390x844extra', '390x844\n', '390x844\r\n', '390x-1', '390X844', 'Infinityx844', '10001x844', '390 x844', '390', '390x844x1', '999999999999999999999x844']) {
    assert.throws(() => parseCli(['a', '--viewport', bad]), (err) => err instanceof UsageError && /--viewport/.test(err.message), bad);
  }
  assert.throws(() => parseCli(['a', '--viewport']), (err) => err instanceof UsageError && /--viewport takes/.test(err.message));
  assert.throws(() => parseCli(['a', '--viewport-width', '390']), (err) => err instanceof UsageError && /Unknown option '--viewport-width'/.test(err.message));
  assert.throws(() => parseCli(['a', '--viewport', '--strict']), (err) => err instanceof UsageError && /--viewport takes/.test(err.message));
  assert.throws(() => parseCli(['--consistency', 'a', 'b', '--viewport', '390x844']), /--consistency.*no --viewport/);
});

test('parseCli: --require and --not-applicable take check names', () => {
  const o = parseCli(['a', '--checks', '--require', 'export,confirm', '--not-applicable', 'print']);
  assert.deepEqual([o.require, o.notApplicable], [['export', 'confirm'], ['print']]);
});

test('parseCli: repeated --require and --not-applicable accumulate, without duplicates', () => {
  const o = parseCli(['a', '--checks', '--require', 'export', '--require', 'confirm,export', '--not-applicable', 'print', '--not-applicable', 'search']);
  assert.deepEqual([o.require, o.notApplicable], [['export', 'confirm'], ['print', 'search']]);
});

test('parseCli: an empty --require or --not-applicable list is a usage error', () => {
  for (const flag of ['--require', '--not-applicable']) {
    for (const value of ['', ' , ']) {
      assert.throws(() => parseCli(['a', '--checks', flag, value]), (err) => err instanceof UsageError && err.message.includes(`${flag} takes check names, such as ${flag} export,confirm`), `${flag} "${value}"`);
    }
  }
  assert.throws(() => parseCli(['a', '--require', '']), (err) => err instanceof UsageError);
});

test('parseCli: --require and --not-applicable usage errors', () => {
  assert.throws(() => parseCli(['a', '--checks', '--require', 'export,nope']), (err) => err instanceof UsageError && /Unknown check "nope"/.test(err.message) && /search, export, print, confirm, live-region/.test(err.message));
  assert.throws(() => parseCli(['a', '--checks', '--not-applicable', 'nope']), (err) => err instanceof UsageError && /Unknown check "nope"/.test(err.message));
  assert.throws(() => parseCli(['a', '--checks', '--require', 'print', '--not-applicable', 'print,export']), (err) => err instanceof UsageError && /both --require and --not-applicable: print/.test(err.message));
  assert.throws(() => parseCli(['a', '--require', 'print']), (err) => err instanceof UsageError && /--require needs --checks/.test(err.message));
  assert.throws(() => parseCli(['a', '--not-applicable', 'print']), (err) => err instanceof UsageError && /--not-applicable needs --checks/.test(err.message));
});

test('parseCli: --timeout takes a positive number of seconds', () => {
  assert.equal(parseCli(['a', '--timeout', '2.5']).timeout, 2.5);
  for (const bad of ['abc', '0', '-3', '']) {
    assert.throws(() => parseCli(['a', '--timeout', bad]), (err) => err instanceof UsageError && /--timeout takes a number of seconds/.test(err.message), bad);
  }
});

test('stateUrl sets ?state= and keeps the rest of the URL', () => {
  assert.equal(stateUrl('http://localhost:3000/orders', 'empty'), 'http://localhost:3000/orders?state=empty');
  assert.equal(stateUrl('http://localhost:3000/orders?status=late', 'error'), 'http://localhost:3000/orders?status=late&state=error');
  assert.equal(stateUrl('http://localhost:3000/orders?state=error', 'empty'), 'http://localhost:3000/orders?state=empty');
  assert.equal(stateUrl('http://localhost:3000/orders#top', 'loading'), 'http://localhost:3000/orders?state=loading#top');
  assert.equal(stateUrl('file:///D:/my%20app/orders.html', 'loading'), 'file:///D:/my%20app/orders.html?state=loading');
});

// Snapshots as the page reports them: main-content text, visible actions by name with their count, data rows,
// visible role="alert" texts and loading placeholders.
const BASE = { text: 'Đơn hàng 96 đơn hàng DH-1043 Minh Phát', actions: { 'Tạo đơn hàng': 1, 'Xuất CSV': 1 }, rows: 4, alerts: [], placeholders: 0 };
const snap = (over) => ({ ...BASE, ...over });

test('checkState: every state must change the page', () => {
  for (const state of ['empty', 'error', 'loading']) {
    const r = checkState(state, BASE, snap({}));
    assert.equal(r.ok, false, state);
    assert.match(r.problems.join('\n'), new RegExp(`\\?state=${state} shows the same page as without it`));
  }
});

test('checkState empty: no data rows, and an action of its own', () => {
  const ok = checkState('empty', BASE, snap({ text: 'Đơn hàng Chưa có đơn hàng nào', actions: { 'Tạo đơn hàng': 2, 'Xuất CSV': 1 }, rows: 0 }));
  assert.deepEqual(ok, { state: 'empty', ok: true, problems: [], details: { actions: ['Tạo đơn hàng'] } });
  const rows = checkState('empty', BASE, snap({ text: 'Đơn hàng Chưa có đơn hàng nào', actions: { 'Tạo đơn hàng': 2 }, rows: 2 }));
  assert.match(rows.problems.join('\n'), /2 data rows still show/);
  const noAction = checkState('empty', BASE, snap({ text: 'Đơn hàng Chưa có đơn hàng nào', rows: 0 }));
  assert.equal(noAction.ok, false);
  assert.match(noAction.problems.join('\n'), /no action of its own/);
  const clear = checkState('empty', BASE, snap({ text: 'Không có đơn hàng nào khớp bộ lọc', actions: { ...BASE.actions, 'Xoá bộ lọc': 1 }, rows: 0 }));
  assert.equal(clear.ok, true, 'a new name counts too');
});

test('checkState empty: a tab or an export whose number became 0 is not an action of its own', () => {
  const base = { ...BASE, actions: { 'All 1,245': 1, 'Active 38': 1, 'Export 1.245 customers': 1 } };
  const zeros = { 'All 0': 1, 'Active 0': 1, 'Export 0 customers': 1 };
  const bare = checkState('empty', base, snap({ text: 'Customers No customers yet', actions: zeros, rows: 0 }));
  assert.match(bare.problems.join('\n'), /no action of its own/);
  const own = checkState('empty', base, snap({ text: 'Customers No customers yet', actions: { ...zeros, 'Create customer': 1 }, rows: 0 }));
  assert.deepEqual(own.details.actions, ['Create customer']);
});

test('checkState error: a role="alert" message and a Retry action', () => {
  for (const retry of ['Retry', 'Try again', 'Thử lại', 'Tải lại trang', '重试']) {
    const r = checkState('error', BASE, snap({ text: 'Đơn hàng Không tải được', alerts: ['Không tải được danh sách đơn hàng'], actions: { ...BASE.actions, [retry]: 1 } }));
    assert.equal(r.ok, true, retry);
  }
  const bare = checkState('error', BASE, snap({ text: 'Đơn hàng Có lỗi xảy ra' }));
  assert.equal(bare.ok, false);
  assert.match(bare.problems.join('\n'), /no visible role="alert" message/);
  assert.match(bare.problems.join('\n'), /no Retry action/);
});

test('checkState loading: skeleton placeholders, not only a spinner', () => {
  assert.equal(checkState('loading', BASE, snap({ text: 'Đơn hàng', placeholders: 6 })).ok, true);
  const spinner = checkState('loading', BASE, snap({ text: 'Đơn hàng Đang tải', placeholders: 0 }));
  assert.equal(spinner.ok, false);
  assert.match(spinner.problems.join('\n'), /no skeleton/);
});

test('parseCli: usage errors', () => {
  assert.throws(() => parseCli(['a', '--type', 'lists']), (err) => err instanceof UsageError && /Unknown --type "lists"/.test(err.message) && /list, detail, form/.test(err.message));
  assert.throws(() => parseCli([]), (err) => err instanceof UsageError && /Give a URL, an HTML file or a folder/.test(err.message));
  assert.throws(() => parseCli(['a', '--bogus']), UsageError);
  assert.equal(parseCli(['--help']).help, true);
});

const fakeFs = (paths, dirs = {}) => ({
  exists: (p) => paths.includes(p),
  list: (dir) => {
    if (!dirs[dir]) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    return dirs[dir];
  },
});

const WIN_ENV = { PROGRAMFILES: 'C:\\Program Files', 'PROGRAMFILES(X86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local' };
const WIN_CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const WIN_EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

test('findBrowser: flag and CHROME_PATH win, and must exist', () => {
  const fs = fakeFs(['/x/chrome', '/env/chrome', '/usr/bin/chromium']);
  const linux = { platform: 'linux', home: '/home/a', ...fs };
  assert.equal(findBrowser({ ...linux, flag: '/x/chrome', env: { CHROME_PATH: '/env/chrome', PATH: '/usr/bin' } }), '/x/chrome');
  assert.throws(() => findBrowser({ ...linux, flag: '/y/chrome', env: { PATH: '/usr/bin' } }), /Browser not found: \/y\/chrome/);
  assert.equal(findBrowser({ ...linux, env: { CHROME_PATH: '/env/chrome', PATH: '/usr/bin' } }), '/env/chrome');
  assert.throws(() => findBrowser({ ...linux, env: { CHROME_PATH: '/gone/chrome', PATH: '/usr/bin' } }), /Browser not found: \/gone\/chrome/);
});

test('findBrowser: platform order', () => {
  const win = { platform: 'win32', home: 'C:\\Users\\a', env: WIN_ENV };
  assert.equal(findBrowser({ ...win, ...fakeFs([WIN_EDGE]) }), WIN_EDGE);
  assert.equal(findBrowser({ ...win, ...fakeFs([WIN_EDGE, WIN_CHROME]) }), WIN_CHROME);
  const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  assert.equal(findBrowser({ platform: 'darwin', home: '/Users/a', env: {}, ...fakeFs([mac]) }), mac);
  assert.equal(findBrowser({ platform: 'linux', home: '/home/a', env: { PATH: '/usr/local/bin:/usr/bin' }, ...fakeFs(['/usr/bin/chromium']) }), '/usr/bin/chromium');
  assert.equal(findBrowser({ platform: 'linux', home: '/home/a', env: { PATH: '/usr/bin' }, ...fakeFs([]) }), null);
  assert.equal(findBrowser({ ...win, ...fakeFs([]) }), null);
});

test('findBrowser: Playwright cache, newest revision', () => {
  const cache = '/home/a/.cache/ms-playwright';
  const chrome = `${cache}/chromium-1200/chrome-linux/chrome`;
  const fs = fakeFs([chrome, `${cache}/chromium-1100/chrome-linux/chrome`], { [cache]: ['chromium-1100', 'chromium-1200', 'ffmpeg-1010'] });
  assert.equal(findBrowser({ platform: 'linux', home: '/home/a', env: { PATH: '/usr/bin' }, ...fs }), chrome);
  const custom = '/opt/pw';
  const fs2 = fakeFs([`${custom}/chromium-1300/chrome-linux64/chrome`], { [custom]: ['chromium-1300'] });
  assert.equal(findBrowser({ platform: 'linux', home: '/home/a', env: { PATH: '', PLAYWRIGHT_BROWSERS_PATH: custom }, ...fs2 }), `${custom}/chromium-1300/chrome-linux64/chrome`);
});

test('findBrowser: the Chromium that npx playwright install chromium puts in the cache, on each platform', () => {
  const testing = 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
  const older = 'Chromium.app/Contents/MacOS/Chromium';
  const mac = '/Users/a/Library/Caches/ms-playwright';
  const linux = '/home/a/.cache/ms-playwright';
  const cases = [
    ['darwin', '/Users/a', mac, [`chrome-mac-arm64/${testing}`, `chrome-mac-x64/${testing}`, `chrome-mac/${older}`, `chrome-mac-arm64/${older}`, `chrome-mac-x64/${older}`]],
    ['linux', '/home/a', linux, ['chrome-linux64/chrome', 'chrome-linux-arm64/chrome', 'chrome-linux/chrome']],
  ];
  for (const [platform, home, cache, binaries] of cases) {
    for (const binary of binaries) {
      const path = `${cache}/chromium-1300/${binary}`;
      assert.equal(findBrowser({ platform, home, env: {}, ...fakeFs([path], { [cache]: ['chromium-1300'] }) }), path);
    }
  }
});

test('toUrl: URLs unchanged, paths resolved against cwd and encoded, missing files rejected', () => {
  for (const url of ['http://localhost:3000/orders', 'https://example.com/a?b=1', 'file:///C:/a.html']) assert.equal(toUrl(url), url);
  assert.equal(toUrl('list-clean.html', FIXTURES), pathToFileURL(join(FIXTURES, 'list-clean.html')).href);
  const dir = mkdtempSync(join(tmpdir(), 'eaui-tourl-'));
  try {
    mkdirSync(join(dir, 'with space'));
    writeFileSync(join(dir, 'with space', 'page.html'), '<!doctype html>');
    assert.match(toUrl(join(dir, 'with space', 'page.html')), /^file:\/\/.*with%20space\/page\.html$/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.throws(() => toUrl('no-such-page.html', FIXTURES), /File not found: .*no-such-page\.html/);
});

test('toUrl: a folder is not a page', () => {
  assert.throws(() => toUrl(FIXTURES), /Not a file: .*fixtures/);
});

test('a folder stands for the HTML files in it and its subfolders', () => {
  const dir = mkdtempSync(join(tmpdir(), 'eaui-folder-'));
  try {
    for (const folder of ['pages/orders', 'pages/node_modules/lib', 'pages/.cache', 'pages/build', 'empty/node_modules', 'one']) mkdirSync(join(dir, folder), { recursive: true });
    for (const file of ['pages/Zones.html', 'pages/customers.HTM', 'pages/orders/new.html', 'pages/orders/detail.htm', 'pages/build/index.html', 'pages/node_modules/lib/demo.html', 'pages/.cache/old.html', 'pages/app.js', 'pages/orders.html.bak', 'empty/node_modules/demo.html', 'empty/notes.txt', 'one/page.html']) writeFileSync(join(dir, file), '');
    const inside = ['build/index.html', 'customers.HTM', 'orders/detail.htm', 'orders/new.html', 'Zones.html'];
    const expected = inside.map((file) => join('pages', file));
    assert.deepEqual(expandFolders(['pages'], dir), expected);
    assert.deepEqual(expandFolders([join('pages', '/')], dir), expected, 'a trailing slash changes nothing');
    assert.deepEqual(expandFolders([join(dir, 'pages')], ROOT), inside.map((file) => join(dir, 'pages', file)), 'an absolute path');
    assert.deepEqual(expandFolders(['.'], join(dir, 'one')), ['page.html']);
    for (const page of expandFolders(['pages'], dir)) assert.match(toUrl(page, dir), /^file:/, page);

    const others = ['http://localhost:3000/pages', 'localhost:3000/orders', 'missing.html', join('one', 'page.html')];
    assert.deepEqual(expandFolders(others, dir), others, 'anything but a folder stays as it is');
    assert.deepEqual(expandFolders(['one', 'http://localhost:3000/', 'one'], dir), [join('one', 'page.html'), 'http://localhost:3000/', join('one', 'page.html')]);

    const noPages = (err) => err instanceof UsageError && err.message === 'No HTML files in this folder: empty';
    assert.throws(() => expandFolders(['pages', 'empty'], dir), noPages);
    assert.throws(() => parseCli(['empty'], { cwd: dir }), noPages);
    for (const flags of [['--type', 'list'], ['--states'], ['--checks'], ['--consistency']]) {
      assert.deepEqual(parseCli(['pages', ...flags], { cwd: dir }).targets, expected, flags.join(' '));
    }
    assert.throws(() => parseCli(['--consistency', 'one'], { cwd: dir }), /--consistency compares pages: give two or more/);
    assert.throws(() => parseCli(['pages', '--cookie', 'sid=1'], { cwd: dir }), /A cookie .* needs http\(s\) URLs/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('toUrl: a URL without http:// gets a hint, not just "File not found"', () => {
  assert.throws(() => toUrl('localhost:3000/orders', FIXTURES), /write the URL with http:\/\/, e\.g\. http:\/\/localhost:3000\/orders/);
  assert.throws(() => toUrl('127.0.0.1:8080', FIXTURES), /http:\/\/127\.0\.0\.1:8080/);
  assert.throws(() => toUrl('pages/orders.html', FIXTURES), (err) => /File not found/.test(err.message) && !/http:\/\//.test(err.message));
});

test('createMessageReader: NUL-separated JSON, split anywhere; text that is not JSON is an error, not a throw', () => {
  const messages = [];
  const errors = [];
  const read = createMessageReader((m) => messages.push(m), (e) => errors.push(e));
  read('{"id":1,"result":{}}\0{"id":');
  assert.deepEqual(messages, [{ id: 1, result: {} }]);
  read('2,"result":{"a":"Hà Nội"}}\0');
  assert.deepEqual(messages[1], { id: 2, result: { a: 'Hà Nội' } });
  assert.doesNotThrow(() => read('this is not json\0'));
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /not JSON/);
});

test('sweepStaleProfiles removes only eaui-audit-* folders older than the limit', () => {
  const dir = mkdtempSync(join(tmpdir(), 'eaui-sweep-'));
  try {
    const old = Date.now() / 1000 - 2 * 24 * 3600;
    for (const name of ['eaui-audit-old', 'eaui-audit-new', 'other-old']) mkdirSync(join(dir, name));
    utimesSync(join(dir, 'eaui-audit-old'), old, old);
    utimesSync(join(dir, 'other-old'), old, old);
    sweepStaleProfiles({ dir });
    assert.equal(existsSync(join(dir, 'eaui-audit-old')), false, 'a profile older than a day is removed');
    assert.equal(existsSync(join(dir, 'eaui-audit-new')), true, 'a recent profile may belong to a run in progress');
    assert.equal(existsSync(join(dir, 'other-old')), true, 'other folders are never touched');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('browserArgs: headless over a pipe, plus what each platform needs (as Playwright launches Chromium)', () => {
  for (const platform of ['linux', 'darwin', 'win32']) {
    const args = browserArgs({ platform });
    for (const flag of ['--headless=new', '--remote-debugging-pipe', '--hide-scrollbars', '--disable-dev-shm-usage']) assert.ok(args.includes(flag), `${platform}: ${flag}`);
  }
  for (const platform of ['linux', 'darwin', 'win32']) {
    assert.ok(!browserArgs({ platform }).includes('--no-sandbox'), `${platform}: the sandbox stays on by default`);
    assert.ok(browserArgs({ platform, sandbox: false }).includes('--no-sandbox'), `${platform}: sandbox false turns it off`);
  }
  for (const flag of ['--use-mock-keychain', '--password-store=basic']) assert.ok(browserArgs({ platform: 'darwin' }).includes(flag), `darwin: ${flag}`);
  assert.ok(browserArgs({ platform: 'win32' }).includes('--edge-skip-compat-layer-relaunch'));
  const disabled = (platform) => (browserArgs({ platform }).find((a) => a.startsWith('--disable-features=')) || '').slice('--disable-features='.length).split(',');
  assert.ok(disabled('win32').includes('AutoDeElevate'), 'win32: AutoDeElevate');
});

test('browserArgs: a fresh profile does no background work (default apps, model downloads, component extensions), as with Playwright', () => {
  for (const platform of ['linux', 'darwin', 'win32']) {
    const args = browserArgs({ platform });
    for (const flag of ['--disable-default-apps', '--disable-component-extensions-with-background-pages', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-hang-monitor', '--disable-field-trial-config']) {
      assert.ok(args.includes(flag), `${platform}: ${flag}`);
    }
    const features = args.filter((a) => a.startsWith('--disable-features='));
    assert.equal(features.length, 1, 'one --disable-features flag: Chrome reads only the last one');
    for (const feature of ['OptimizationHints', 'NetworkTimeServiceQuerying', 'Translate', 'MediaRouter']) assert.ok(features[0].split(/[=,]/).includes(feature), `${platform}: ${feature}`);
  }
});

const page = (violations, error = null) => ({ target: 'p', url: 'u', error, loadingPlaceholders: 0, result: error ? null : { violations } });

test('exitCode: 0 clean, 1 on errors (or warnings with strict), 2 when a page could not be audited', () => {
  assert.equal(exitCode([page([])], false), 0);
  assert.equal(exitCode([page([{ rule: 'uppercase-text', severity: 'warn' }])], false), 0);
  assert.equal(exitCode([page([{ rule: 'uppercase-text', severity: 'warn' }])], true), 1);
  assert.equal(exitCode([page([{ rule: 'numeric-align', severity: 'error' }])], false), 1);
  assert.equal(exitCode([page([]), page(null, 'HTTP 404 from u')], false), 2);
  assert.equal(exitCode([page([{ rule: 'numeric-align', severity: 'error' }]), page(null, 'HTTP 404 from u')], true), 2);
});

test('exitCode: a state that fails exits 1; a state page that could not load exits 2', () => {
  const withStates = (states) => ({ ...page([]), states });
  assert.equal(exitCode([withStates([{ state: 'empty', ok: true, problems: [], error: null }])], false), 0);
  assert.equal(exitCode([withStates([{ state: 'error', ok: false, problems: ['no Retry action'], error: null }])], false), 1);
  assert.equal(exitCode([withStates([{ state: 'loading', ok: false, problems: [], error: 'HTTP 500 from u' }])], false), 2);
});

// ------------------------------------------------------------------ behaviour checks (--checks)

test('CHECKS lists the five behaviour checks in the order they print', () => {
  assert.deepEqual([...CHECKS], ['search', 'export', 'print', 'confirm', 'live-region']);
});

test('judgeSearch: skipped without a search box', () => {
  const r = judgeSearch({ found: false });
  assert.equal(r.check, 'search');
  assert.equal(r.skipped, true);
  assert.equal(r.ok, true);
});

test('judgeSearch: a search that matches nothing must clear the rows, say so, and change the count of a list', () => {
  const before = { rows: 3, numbers: ['3'], noResults: false };
  const good = judgeSearch({ found: true, before, after: { rows: 0, numbers: ['0'], noResults: true }, pageType: 'list' });
  assert.equal(good.ok, true, good.problems.join('; '));
  assert.equal(good.skipped, false);

  const bad = judgeSearch({ found: true, before, after: { rows: 3, numbers: ['3'], noResults: false }, pageType: 'list' });
  assert.equal(bad.ok, false);
  assert.equal(bad.problems.length, 3);
  assert.match(bad.problems[0], /3 data rows still show/);
  assert.match(bad.problems[1], /no "no results" message/);
  assert.match(bad.problems[2], /no count changed/);

  // Only a list must show a count; a tree or a board with a search box need not.
  const tree = judgeSearch({ found: true, before, after: { rows: 0, numbers: ['3'], noResults: true }, pageType: 'tree' });
  assert.equal(tree.ok, true, tree.problems.join('; '));
});

test('judgeSearch names the search box and what applied the search, or why Enter was not pressed', () => {
  const before = { rows: 3, numbers: ['3'], noResults: false };
  const after = { rows: 0, numbers: ['0'], noResults: true };
  assert.equal(judgeSearch({ found: true, box: 'Search orders', before, after }).note, 'typing "zzqxwv" in "Search orders" empties the list and says so, and the count changes');
  assert.match(judgeSearch({ found: true, box: 'Search orders', enter: true, before, after }).note, /^typing "zzqxwv" in "Search orders" and pressing Enter empties the list/);
  const bad = judgeSearch({ found: true, box: 'Search orders', enter: true, before, after: before });
  assert.match(bad.problems[0], /^after a search that matches nothing \(typing "zzqxwv" in "Search orders" and pressing Enter\), 3 data rows still show$/);
  assert.equal(bad.note, 'searched by typing "zzqxwv" in "Search orders" and pressing Enter', 'the note of a failed search does not say that it worked');
  const unsafe = withRequirement(judgeSearch({ found: true, box: 'Search orders', unsafe: 'Save' }), { required: true });
  assert.equal(unsafe.status, 'not_verified');
  assert.match(unsafe.note, /Enter was not pressed because it would click "Save"/);
});

test('searchApplied: rows that went, or on a page without rows a message that came', () => {
  const page = (rows, noResults = false) => ({ rows, numbers: [], noResults });
  assert.equal(searchApplied(page(25), page(0)), true);
  assert.equal(searchApplied(page(25), page(25, true)), false, '"No suggestions" in a popover does not filter the list');
  assert.equal(searchApplied(page(0), page(0, true)), true, 'cards or a board');
  assert.equal(searchApplied(page(0), page(0)), false);
});

test('judgeExport: an Export control names what it exports, with a number', () => {
  assert.equal(judgeExport([]).skipped, true);
  assert.equal(judgeExport(['Export 1.245 orders']).ok, true);
  const bare = judgeExport(['Xuất 12 đơn hàng', 'Download']);
  assert.equal(bare.ok, false);
  assert.match(bare.problems[0], /"Download" does not name/);
});

test('PATTERNS: "xuất" exports data only in a name such as "Xuất Excel", not in sign out, production or a goods issue', () => {
  const exports = (name) => new RegExp(PATTERNS.exportRe, 'iu').test(name);
  for (const name of ['Export 3 orders', 'Xuất', 'Xuất ▾', 'Xuất Excel', 'Xuất ra Excel', 'Xuất 245 đơn hàng', 'Xuất file', 'Xuất dữ liệu', 'Xuất nhân viên (48)', 'Xuất 3 phiếu xuất kho', 'Kết xuất dữ liệu', 'Nhập/Xuất', '导出 48 条']) assert.equal(exports(name), true, name);
  for (const name of ['Đăng xuất', 'Sản xuất', 'Xuất kho', 'Xuất kho (3)', 'Phiếu xuất', 'Phiếu xuất kho', 'Đề xuất', 'Truy xuất nguồn gốc', 'Xuất nhập khẩu', 'Xuất hàng', 'Xuất vật tư', 'Xuất hóa đơn']) assert.equal(exports(name), false, name);
});

test('PATTERNS: a delete by name, and what only clears a filter, a search or a line', () => {
  const re = (source) => new RegExp(source, 'iu');
  const deletes = (name) => re(PATTERNS.destructiveRe).test(name) && !re(PATTERNS.notDestructiveRe).test(name);
  for (const name of ['Xóa', 'Xoá', 'Xóa đơn hàng', 'Xóa 3 dòng đã chọn', 'Delete order DH-1', 'Remove member', '删除订单']) assert.equal(deletes(name), true, name);
  for (const name of ['Xóa bộ lọc', 'Xoá tất cả bộ lọc', 'Xóa tìm kiếm', 'Xóa dòng', 'Remove all filters', 'Remove filter Status: Late', 'Đã xóa (3)', '已删除', '删除筛选条件']) assert.equal(deletes(name), false, name);
  // These clear a filter only in a filter bar, which the page decides.
  for (const name of ['Xóa tất cả', 'Remove all', 'Remove Status: Pending', '移除 状态：待处理']) assert.equal(re(PATTERNS.clearsRe).test(name), true, name);
  for (const name of ['Xóa', 'Xóa đơn hàng', 'Delete order: DH-1', 'Remove selected']) assert.equal(re(PATTERNS.clearsRe).test(name), false, name);
});

test('judgePrint: printing keeps the title and hides navigation and buttons', () => {
  assert.equal(judgePrint(null).skipped, true);
  assert.equal(judgePrint({ h1: true, nav: 0, buttons: 0 }).ok, true);
  const bad = judgePrint({ h1: false, nav: 1, buttons: 2 });
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.problems.map((p) => p.split(' ').slice(0, 3).join(' ')), ['the title (h1)', '1 navigation element', '2 buttons still']);
});

test('judgeConfirm: a destructive action opens a dialog first; the browser confirm() also counts', () => {
  assert.equal(judgeConfirm({ label: null }).skipped, true);
  assert.equal(judgeConfirm({ label: 'Delete SO-1', dialog: true, native: false }).ok, true);
  const native = judgeConfirm({ label: 'Delete SO-1', dialog: false, native: true });
  assert.equal(native.ok, true);
  assert.match(native.note, /confirm\(\)/);
  const none = judgeConfirm({ label: 'Delete SO-1', dialog: false, native: false });
  assert.equal(none.ok, false);
  assert.match(none.problems[0], /"Delete SO-1" acts at once/);
});

test('judgeConfirm: a Delete that was not clicked is unverified, not passed, and says how to check it', () => {
  const r = judgeConfirm({ label: 'Delete SO-1', clicked: false });
  assert.equal(r.unverified, true);
  assert.equal(r.skipped, true);
  assert.deepEqual(r.problems, []);
  assert.match(r.note, /"Delete SO-1" was not clicked/);
  assert.match(r.note, /--disposable/);
  // Without a Delete there is nothing to verify: skipped, but not unverified.
  assert.equal(judgeConfirm({ label: null }).unverified, false);
  assert.equal(judgeConfirm({ label: 'Delete SO-1', dialog: true }).unverified, false);
});

test('judgeConfirm: when every Delete is disabled, the check is not verified, even when it is required', () => {
  const r = withRequirement(judgeConfirm({ label: 'Delete selected', disabled: true }), { required: true });
  assert.equal(r.status, 'not_verified');
  assert.match(r.note, /is disabled, such as "Delete selected"/);
  assert.equal(judgeConfirm({ label: null, disabled: true }).unverified, false, 'no Delete at all is a missing control');
});

test('judgeConfirm: names the requests a click on Delete sent, which --checks blocked', () => {
  const now = judgeConfirm({ label: 'Delete', blocked: ['DELETE https://x.test/api/orders/1'] });
  assert.equal(now.ok, false);
  assert.deepEqual(now.blocked, ['DELETE https://x.test/api/orders/1']);
  assert.match(now.problems[0], /^"Delete" acts at once \(it sent DELETE https:\/\/x\.test\/api\/orders\/1, which --checks blocked\): open a dialog/);
  // A dialog that shows after the request went out, such as "Deleted. Undo?", still passes, but the note says what was sent.
  const undo = judgeConfirm({ label: 'Delete', dialog: true, blocked: ['POST https://x.test/api/orders/1/delete', 'POST https://x.test/log'] });
  assert.equal(undo.ok, true);
  assert.match(undo.note, /, but the click also sent POST https:\/\/x\.test\/api\/orders\/1\/delete and 1 more, which --checks blocked/);
  assert.deepEqual(judgeConfirm({ label: null }).blocked, []);
  assert.deepEqual(judgeConfirm({ label: 'Delete', dialog: true }).blocked, []);
});

test('exitCode and formatText: an unverified check does not fail the run, and prints as ? rather than ✓ or –', () => {
  const p = { ...page([]), result: { violations: [], summary: 'Score 100' }, checks: [judgeConfirm({ label: 'Delete', clicked: false }), judgeLive(1)] };
  assert.equal(exitCode([p], false), 0);
  assert.equal(exitCode([p], true), 0);
  assert.match(formatText([p], 'list'), /Checks:\n\? confirm: "Delete" was not clicked[^\n]*\n✓ live-region/);
});

test('judgeLive: a role="status", role="alert" or aria-live region exists', () => {
  assert.equal(judgeLive(2).ok, true);
  assert.equal(judgeLive(0).ok, false);
});

test('exitCode: a failed check exits 1, a skipped one passes, a check that could not run exits 2', () => {
  const withChecks = (checks) => ({ ...page([]), checks });
  assert.equal(exitCode([withChecks([judgeExport([]), judgeLive(1)])], false), 0);
  assert.equal(exitCode([withChecks([judgeLive(0)])], false), 1);
  assert.equal(exitCode([withChecks([{ check: 'search', ok: false, skipped: false, problems: [], note: '', error: 'The page did not respond' }])], false), 2);
});

test('formatText: one line per check, ✓ passed, ✗ failed, ? not found (not verified)', () => {
  const p = { ...page([]), result: { violations: [], summary: 'Score 100' }, checks: [judgeSearch({ found: false }), judgeExport(['Export']), judgeLive(1)] };
  const text = formatText([p], 'list');
  assert.match(text, /Checks:\n\? search: no search box\n✗ export: "Export" does not name[^\n]*\n✓ live-region: 1 live region/);
});

// ------------------------------------------------------------------ status, requirement and evidence (R4)

test('withRequirement: status follows the spec table', () => {
  const absent = judgeExport([]);
  assert.equal(withRequirement(absent).status, 'not_verified');
  assert.equal(withRequirement(absent).required, false);
  const req = withRequirement(absent, { required: true });
  assert.equal(req.status, 'fail');
  assert.equal(req.required, true);
  assert.equal(req.ok, false);
  assert.ok(req.problems.some((p) => /required export/.test(p)), req.problems.join('; '));
  assert.equal(withRequirement(judgeConfirm({ label: 'Delete', clicked: false }), { required: true }).status, 'not_verified');
  assert.equal(withRequirement(judgeLive(1)).status, 'pass');
  assert.equal(withRequirement(judgeLive(0)).status, 'fail');
  assert.equal(withRequirement({ ...judgeLive(1), error: 'boom', ok: false }).status, 'error');
  assert.equal(judgeExport([]).status, undefined, 'the judge functions alone leave status unset');
});

test('notApplicable: a declared check has the manual shape', () => {
  assert.deepEqual(notApplicable('print'), {
    check: 'print', ok: true, skipped: true, unverified: false, blocked: [], problems: [], note: 'declared not applicable with --not-applicable', error: null,
    status: 'not_applicable', required: false,
    evidence: { method: 'manual', basis: 'manual', observed: 'declared not applicable with --not-applicable', limitation: null },
  });
});

test('every judge result carries evidence', () => {
  const results = [
    judgeSearch({ found: false }), judgeSearch({ found: true, before: { rows: 1, numbers: [], noResults: false }, after: { rows: 0, numbers: [], noResults: true } }),
    judgeExport([]), judgeExport(['Export 3 orders']), judgePrint(null), judgePrint({ h1: true, nav: 0, buttons: 0 }),
    judgeConfirm({ label: null }), judgeConfirm({ label: 'Delete', clicked: false }), judgeConfirm({ label: 'Delete', dialog: true }), judgeLive(0), judgeLive(2),
  ];
  for (const r of results) {
    const e = r.evidence;
    assert.ok(e, r.check);
    assert.ok(['interaction', 'dom', 'print-media', 'manual'].includes(e.method), r.check);
    assert.ok(['direct', 'heuristic', 'manual'].includes(e.basis), r.check);
    assert.equal(typeof e.observed, 'string');
    assert.ok(e.limitation === null || typeof e.limitation === 'string');
  }
  assert.match(judgeExport(['Export 3 orders']).evidence.limitation, /not run/);
  const none = judgeExport([]).evidence;
  assert.deepEqual([none.method, none.basis, none.observed, none.limitation], ['dom', 'heuristic', 'no Export control matched the name patterns', 'the control may exist under another name']);
});

test('exitCode: a required not_verified exits 1; optional not_verified and not_applicable exit 0', () => {
  const withChecks = (checks) => ({ ...page([]), checks });
  const nv = judgeConfirm({ label: 'Delete', clicked: false });
  assert.equal(exitCode([withChecks([withRequirement(nv, { required: true })])], false), 1);
  assert.equal(exitCode([withChecks([withRequirement(nv)])], false), 0);
  assert.equal(exitCode([withChecks([notApplicable('print')])], false), 0);
  assert.equal(exitCode([withChecks([withRequirement(judgeLive(0))])], false), 1);
  assert.equal(exitCode([withChecks([nv])], false), 0, 'a result without status is read as undeclared');
});

test('formatText: summary line and unresolved requirements', () => {
  const checks = [
    withRequirement(judgeLive(1)),
    withRequirement(judgeExport([]), { required: true }),
    withRequirement(judgeConfirm({ label: 'Delete', clicked: false }), { required: true }),
    notApplicable('print'),
  ];
  const text = formatText([{ ...page([]), result: { violations: [], summary: 'Score 100' }, checks }], 'list');
  assert.match(text, /✓ live-region: 1 live region/);
  assert.match(text, /✗ export \(required\): /);
  assert.match(text, /\? confirm \(required\): /);
  assert.match(text, /– print: /);
  assert.match(text, /Checks: 1 pass · 1 fail · 1 not verified · 1 not applicable\n/);
  assert.match(text, /Required but not shown to pass: export \(no matching control found\), confirm \(not clicked: needs --disposable, on mock data or a test copy only\)/);
});

test('formatText: a required check with no control says so once', () => {
  const text = formatText([{ ...page([]), result: { violations: [], summary: 'Score 100' }, checks: [withRequirement(judgeExport([]), { required: true })] }], 'list');
  assert.match(text, /\n✗ export \(required\): no matching control found\n/);
  assert.doesNotMatch(text, /required export:/);
});

test('formatText: the summary reason for each way a required check is not shown to pass', () => {
  const reasonOf = (check) => formatText([{ ...page([]), result: { violations: [], summary: 'Score 100' }, checks: [check] }], 'list').match(/Required but not shown to pass: (.*)/)[1];
  assert.equal(reasonOf(withRequirement(judgeExport([]), { required: true })), 'export (no matching control found)');
  assert.equal(reasonOf(withRequirement(judgeConfirm({ label: 'Delete', clicked: false }), { required: true })), 'confirm (not clicked: needs --disposable, on mock data or a test copy only)');
  assert.equal(reasonOf(withRequirement(judgeLive(0), { required: true })), 'live-region (failed)');
  assert.equal(reasonOf(withRequirement(failedCheck('search', new Error('boom')), { required: true })), 'search (could not run)');
});

test('failedCheck: a check that could not run has an error and no evidence', () => {
  assert.deepEqual(failedCheck('print', new Error('boom')), { check: 'print', ok: false, skipped: false, unverified: false, blocked: [], problems: [], note: '', error: 'boom', evidence: null });
  const r = withRequirement(failedCheck('print', new Error('boom')));
  assert.equal(r.status, 'error');
  assert.equal(r.evidence, null);
});

test('evidence: [method, basis] of every judge output and path', () => {
  const found = { rows: 1, numbers: [], noResults: false };
  const none = { rows: 0, numbers: [], noResults: true };
  const table = [
    ['search absent', judgeSearch({ found: false }), ['dom', 'heuristic']],
    ['search found', judgeSearch({ found: true, before: found, after: none }), ['interaction', 'direct']],
    ['export without control', judgeExport([]), ['dom', 'heuristic']],
    ['export with control', judgeExport(['Export 3 orders']), ['dom', 'direct']],
    ['print without control', judgePrint(null), ['dom', 'heuristic']],
    ['print with control', judgePrint({ h1: true, nav: 0, buttons: 0 }), ['print-media', 'direct']],
    ['confirm absent', judgeConfirm({ label: null }), ['dom', 'heuristic']],
    ['confirm not clicked', judgeConfirm({ label: 'Delete', clicked: false }), ['dom', 'heuristic']],
    ['confirm clicked, dialog', judgeConfirm({ label: 'Delete', dialog: true }), ['interaction', 'direct']],
    ['confirm clicked, native', judgeConfirm({ label: 'Delete', native: true }), ['interaction', 'direct']],
    ['confirm clicked, acts at once', judgeConfirm({ label: 'Delete' }), ['interaction', 'direct']],
    ['live-region', judgeLive(1), ['dom', 'direct']],
  ];
  for (const [name, r, expected] of table) assert.deepEqual([r.evidence.method, r.evidence.basis], expected, name);
});

test('parseCli: --cookie and --expect-text repeat, and are empty by default', () => {
  const none = parseCli(['http://x/']);
  assert.deepEqual([none.cookies, none.expectText], [[], []]);
  const o = parseCli(['http://x/', '--cookie', 'sid=a', '--cookie', 'b=c=d', '--expect-text', 'Signed in', '--expect-text', 'Lan · Admin']);
  assert.deepEqual(o.cookies, ['sid=a', 'b=c=d']);
  assert.deepEqual(o.expectText, ['Signed in', 'Lan · Admin']);
});

test('parseCli: a cookie needs a name and an =; --cookie needs an http(s) target', () => {
  for (const bad of ['nope', '=v', ' =v']) assert.throws(() => parseCli(['http://x/', '--cookie', bad]), UsageError, bad);
  assert.throws(() => parseCli(['page.html', '--cookie', 'sid=1']), UsageError);
  assert.throws(() => parseCli(['file:///tmp/p.html', '--cookie', 'sid=1']), UsageError);
  assert.throws(() => parseCli(['http://x/', '--expect-text', '']), UsageError);
  assert.doesNotThrow(() => parseCli(['page.html', '--expect-text', 'x']));
});

test('parseCli: --cookie-file and --cookie-env read cookies without putting them on the command line', () => {
  const files = { 'c.txt': '# test session\nsid=abc\n\ntheme=light; lang=vi\n' };
  const readFile = (path) => {
    if (!(path in files)) throw Object.assign(new Error('no such file'), { code: 'ENOENT' });
    return files[path];
  };
  const env = { SESSION: 'sid=from-env; b=c=d', EMPTY: '' };
  const o = parseCli(['http://x/', '--cookie', 'a=1', '--cookie-file', 'c.txt', '--cookie-env', 'SESSION'], { env, readFile });
  assert.deepEqual(o.cookies, ['a=1', 'sid=abc', 'theme=light', 'lang=vi', 'sid=from-env', 'b=c=d']);
  assert.throws(() => parseCli(['http://x/', '--cookie-file', 'missing.txt'], { env, readFile }), /--cookie-file: cannot read missing\.txt \(ENOENT\)/);
  assert.throws(() => parseCli(['http://x/', '--cookie-env', 'NOPE'], { env, readFile }), /NOPE is not set/);
  assert.throws(() => parseCli(['http://x/', '--cookie-env', 'EMPTY'], { env, readFile }), /EMPTY is not set/);
  files['bad.txt'] = 'sid=ok\nsecret-without-equals\n';
  assert.throws(() => parseCli(['http://x/', '--cookie-file', 'bad.txt'], { env, readFile }), (err) => err instanceof UsageError && !err.message.includes('secret'), 'the message never repeats a value');
  files['blank.txt'] = '# nothing\n\n';
  assert.throws(() => parseCli(['http://x/', '--cookie-file', 'blank.txt'], { env, readFile }), /holds no cookie/);
  assert.throws(() => parseCli(['page.html', '--cookie-env', 'SESSION'], { env, readFile }), /needs http\(s\) URLs/, 'a file target still cannot take a cookie');
  assert.doesNotThrow(() => parseCli(['--help', '--cookie-file', 'missing.txt'], { env, readFile }), '--help reads nothing');
});

test('sandboxBlocked: only on Linux as root, in a container or on CI; a personal machine keeps the sandbox', () => {
  const none = () => false;
  const linux = (over = {}) => sandboxBlocked({ platform: 'linux', uid: 1000, env: {}, exists: none, ...over });
  assert.equal(linux(), null, 'a user on a Linux desktop');
  assert.equal(linux({ uid: 0 }), 'root');
  assert.equal(linux({ exists: (path) => path === '/.dockerenv' }), 'container', 'Docker');
  assert.equal(linux({ exists: (path) => path === '/run/.containerenv' }), 'container', 'Podman');
  assert.equal(linux({ env: { container: 'podman' } }), 'container', 'the container variable');
  assert.equal(linux({ env: { CI: 'true' } }), 'CI', 'GitHub Actions sets CI=true');
  assert.equal(linux({ env: { CI: 'false' } }), null, 'CI=false is not CI');
  for (const platform of ['win32', 'darwin']) assert.equal(sandboxBlocked({ platform, uid: 0, env: { CI: 'true' }, exists: () => true }), null, platform);
});

test('samePath compares pathnames, ignoring one trailing slash, the query and the hash', () => {
  assert.equal(samePath('/orders', '/orders/'), true);
  assert.equal(samePath('/orders', '/orders?x=1'), true);
  assert.equal(samePath('http://h/orders#a', 'http://h/orders'), true);
  assert.equal(samePath('/orders', '/login'), false);
});

test('samePath compares the hash route when the requested URL has one; a plain anchor is not a route', () => {
  assert.equal(samePath('http://h/app#/orders', 'http://h/app#/login'), false);
  assert.equal(samePath('http://h/app#!/orders', 'http://h/app#!/login'), false);
  assert.equal(samePath('http://h/app#/orders', 'http://h/app'), false, 'the route is gone');
  assert.equal(samePath('http://h/app#/orders', 'http://h/app#/orders?page=1'), true);
  assert.equal(samePath('http://h/app#/orders', 'http://h/app#/orders/'), true);
  assert.equal(samePath('http://h/app', 'http://h/app#/orders'), true, 'the default route');
  assert.equal(samePath('http://h/app#section-2', 'http://h/app#section-3'), true);
});

test('every report names a stylesheet that the page was judged without', () => {
  const p = { ...page([]), target: 'p.html', result: { score: 100, violations: [], summary: 'Score 100' }, missingStyles: [{ url: 'https://fonts.test/inter.css', reason: 'HTTP 503' }] };
  assert.match(formatText([p]), /\n! Stylesheet did not load: https:\/\/fonts\.test\/inter\.css \(HTTP 503\)\. The page was judged without it\.$/);
  assert.match(formatMarkdown([p]), /\| ⚠️ \| `p\.html` \| 100 \| 0 \| 1 \|[\s\S]*\| ⚠️ \| missing stylesheet \| Stylesheet did not load: https:\/\/fonts\.test\/inter\.css/);
  assert.match(formatGithub([p]), /^::warning file=p\.html,title=missing stylesheet on p\.html::Stylesheet did not load/);
  assert.equal(exitCode([p], true), 0, 'it is not a violation of the page, even with --strict');
});

test('parseCli: --format names an output; --json is short for --format json', () => {
  assert.equal(parseCli(['a', '--format', 'markdown']).format, 'markdown');
  assert.equal(parseCli(['a', '--json']).format, 'json');
  assert.throws(() => parseCli(['a', '--format', 'xml']), /Unknown --format "xml"\. Use one of: text, json, markdown, github\./);
});

test('a part of the page that was not audited is a warning in each report and does not fail the run', () => {
  const message = 'The iframe main > iframe (800×600px) shows https://crm.test/orders, which the score leaves out: audit that address too';
  const p = { ...page([]), target: 'p.html', result: { score: 100, violations: [], summary: `Score 100\n! Not audited: ${message}`, metrics: { notAudited: [{ message }] } } };
  assert.match(formatText([p]), /^! Not audited: The iframe main > iframe/m);
  assert.match(formatMarkdown([p]), /\| ⚠️ \| `p\.html` \| 100 \| 0 \| 1 \|[\s\S]*\| ⚠️ \| not audited \| The iframe main > iframe \(800×600px\) shows https:\/\/crm\.test\/orders/);
  assert.match(formatGithub([p]), /^::warning file=p\.html,title=not audited on p\.html::The iframe main > iframe/);
  assert.equal(exitCode([p]), 0);
});

test('formatMarkdown and formatGithub carry every problem of a page: rules, states, checks and a page that did not load', () => {
  const violation = { rule: 'numeric-align', severity: 'error', count: 3, message: 'Right-align | numbers', examples: [{ selector: 'td', actual: 'left', expected: 'right' }] };
  const pages = [
    {
      target: 'pages/orders.html',
      error: null,
      result: { score: 90, summary: 'Score 90/100', violations: [violation] },
      states: [{ state: 'empty', ok: true, problems: [], details: { actions: ['Create order'] } }, { state: 'error', ok: false, problems: ['no Retry action'], details: {} }],
      checks: [withRequirement(judgeExport(['Export CSV']))],
    },
    { target: 'http://localhost:3000/customers', error: 'HTTP 404', result: null, states: null, checks: null },
    { target: 'http://localhost:3000/ok', error: null, result: { score: 100, summary: 'Score 100/100', violations: [] }, states: null, checks: null },
  ];
  const md = formatMarkdown(pages, 'list');
  assert.match(md, /^### Audit \(list\)\n/);
  assert.match(md, /\| ❌ \| `pages\/orders\.html` \| 90 \| 3 \| 0 \| 1 of 2 \| 1 fail \|/);
  assert.match(md, /\| ✅ \| `http:\/\/localhost:3000\/ok` \| 100 \| 0 \| 0 \| – \| – \|/);
  assert.match(md, /\| ❌ \| numeric-align ×3 \| Right-align \\\| numbers \| `td: left \(expected right\)` \|/);
  assert.match(md, /state error \| no Retry action/);
  assert.match(md, /could not audit \| HTTP 404/);
  const gh = formatGithub(pages, 'list');
  assert.match(gh, /^::error file=pages\/orders\.html,title=numeric-align ×3 on pages\/orders\.html::Right-align \| numbers\. For example td: left \(expected right\)\n/);
  assert.match(gh, /\n::error title=could not audit on http%3A\/\/localhost%3A3000\/customers::HTTP 404\n/);
  assert.match(gh, /pages\/orders\.html {2}\(pageType: list\)/, 'the text report follows');
});
