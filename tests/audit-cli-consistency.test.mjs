// audit-cli.mjs --consistency: the comparison of pattern signatures (no browser), and the CLI run as a command on the
// pages in tests/fixtures/consistency/ and on the five-page app in tests/agent-eval/consistency/fixture/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import {
  CONSISTENCY_PATTERNS,
  UsageError,
  agreeSignatures,
  comparePatterns,
  consistencyExitCode,
  describeSignature,
  formatConsistency,
  pageLabels,
  parseCli,
} from '../skills/enterprise-admin-ui/scripts/audit-cli.mjs';
import { ROOT } from '../tools/build-adapters.mjs';
import { signatures as gradeSignatures } from './agent-eval/consistency/grade.mjs';
import { pathToFileURL } from 'node:url';

const CLI = join(ROOT, 'skills/enterprise-admin-ui/scripts/audit-cli.mjs');
const SET = join(ROOT, 'tests/fixtures/consistency');
const FIXTURES = join(ROOT, 'tests/fixtures');
const APP = join(ROOT, 'tests/agent-eval/consistency/fixture');
const ENV = { ...process.env };
try {
  if (existsSync(chromium.executablePath())) ENV.CHROME_PATH = chromium.executablePath();
} catch {
  // Playwright's Chromium is not installed: the CLI looks for a browser itself.
}

function run(args, { cwd = SET, timeout = 180000 } = {}) {
  return new Promise((resolve) => {
    execFile(process.execPath, [CLI, ...args], { cwd, env: ENV, timeout, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ code: err ? err.code : 0, stdout, stderr, output: stdout + stderr });
    });
  });
}

// ------------------------------------------------------------------ arguments

test('parseCli: --consistency takes two or more targets', () => {
  const o = parseCli(['--consistency', 'a.html', 'b.html', '--json']);
  assert.equal(o.consistency, true);
  assert.deepEqual(o.targets, ['a.html', 'b.html']);
  for (const argv of [['--consistency'], ['--consistency', 'a.html']]) {
    assert.throws(() => parseCli(argv), (err) => err instanceof UsageError && err.message === '--consistency compares pages: give two or more URLs or HTML files, or a folder that holds them.', argv.join(' '));
  }
});

test('parseCli: --consistency audits nothing, so the audit flags are usage errors', () => {
  for (const extra of [['--type', 'list'], ['--states'], ['--checks'], ['--checks', '--require', 'export'], ['--checks', '--not-applicable', 'print'], ['--disposable'], ['--strict']]) {
    const flag = extra.at(-1).startsWith('--') ? extra.at(-1) : extra.at(-2);
    assert.throws(
      () => parseCli(['--consistency', 'a.html', 'b.html', ...extra]),
      (err) => err instanceof UsageError && err.message.startsWith("--consistency compares the pages' patterns and audits nothing") && err.message.includes(extra[0]),
      `${flag}`
    );
  }
  assert.throws(() => parseCli(['--consistency', 'a.html', 'b.html', '--cookie', 'sid=1']), /A cookie \(--cookie, --cookie-file, --cookie-env\) needs http\(s\) URLs/);
  assert.throws(() => parseCli(['--consistency', 'a.html', 'b.html', '--cookie-env', 'SID'], { env: { SID: 'sid=1' } }), /A cookie .* needs http\(s\) URLs/);
  assert.equal(parseCli(['--consistency', 'a.html', 'b.html', '--no-sandbox']).noSandbox, true);
  const urls = parseCli(['--consistency', 'http://localhost:3000/a', 'http://localhost:3000/b', '--cookie', 'sid=1', '--expect-text', 'Orders', '--timeout', '30']);
  assert.deepEqual([urls.cookies, urls.expectText, urls.timeout], [['sid=1'], ['Orders'], 30]);
});

// ------------------------------------------------------------------ comparison

const pager = (kinds, position = 'below') => ({ kinds: [...kinds].sort(), position });
const bar = (search, status = 'none', others = 'none') => ({ search, status, others });
const header = (fontSize = 20, breadcrumb = true, action = 'header-right') => ({ tag: 'h1', fontSize, action, breadcrumb });
const page = (target, signatures, extra = {}) => ({ target, url: `file:///${target}`, error: null, loadingPlaceholders: 0, signatures: { pagination: null, filterBar: null, pageHeader: null, ...signatures }, ...extra });

test('agreeSignatures: pagination needs the same kinds on the same side', () => {
  assert.ok(agreeSignatures('pagination', pager(['range-text', 'prev-next']), pager(['prev-next', 'range-text'])));
  assert.ok(!agreeSignatures('pagination', pager(['range-text', 'prev-next']), pager(['load-more'])));
  assert.ok(!agreeSignatures('pagination', pager(['prev-next'], 'above'), pager(['prev-next'], 'below')));
});

test('agreeSignatures: in the filter bar, tabs and chips are one kind and a part one page lacks is not compared', () => {
  assert.ok(agreeSignatures('filterBar', bar('left', 'tabs'), bar('left', 'chips')));
  assert.ok(!agreeSignatures('filterBar', bar('left', 'tabs'), bar('left', 'select')));
  assert.ok(agreeSignatures('filterBar', bar('left', 'none', 'inline'), bar('left', 'chips', 'inline')));
  assert.ok(!agreeSignatures('filterBar', bar('left'), bar('right')));
  assert.ok(!agreeSignatures('filterBar', bar('left', 'none', 'inline'), bar('left', 'none', 'panel')));
});

test('agreeSignatures: a page header needs the same level, size and breadcrumb; the action place only when both have one', () => {
  assert.ok(agreeSignatures('pageHeader', header(20, true, 'header-right'), header(20, true, 'none')));
  assert.ok(!agreeSignatures('pageHeader', header(20, true, 'header-right'), header(20, true, 'below-title')));
  assert.ok(!agreeSignatures('pageHeader', header(20, true), header(24, true)));
  assert.ok(!agreeSignatures('pageHeader', header(20, true), header(20, false)));
  assert.ok(!agreeSignatures('pageHeader', header(), { ...header(), tag: 'h2' }));
});

test('comparePatterns: every page agrees', () => {
  const p = comparePatterns([page('a', { pagination: pager(['prev-next']) }), page('b', { pagination: pager(['prev-next']) }), page('c', {})]);
  assert.deepEqual(p.pagination, { status: 'same', shared: ['a', 'b'], differs: [], absent: ['c'], unreadable: [] });
  assert.equal(p.filterBar.status, 'not_compared');
  assert.deepEqual(p.filterBar.absent, ['a', 'b', 'c']);
});

test('comparePatterns: the pattern more than half the pages share, and the page that differs', () => {
  const sigs = [pager(['range-text', 'prev-next']), pager(['range-text', 'prev-next']), pager(['range-text', 'prev-next']), pager(['load-more'])];
  const p = comparePatterns(sigs.map((s, i) => page(`p${i}`, { pagination: s })));
  assert.deepEqual(p.pagination, { status: 'differs', shared: ['p0', 'p1', 'p2'], differs: ['p3'], absent: [], unreadable: [] });
});

test('comparePatterns: no pattern more than half the pages share is a split, not a pick', () => {
  const two = comparePatterns([page('a', { pagination: pager(['prev-next']) }), page('b', { pagination: pager(['load-more']) })]);
  assert.deepEqual(two.pagination, { status: 'split', shared: [], differs: ['a', 'b'], absent: [], unreadable: [] });
  // a page without a status filter agrees with both others, which disagree with each other: two groups of two
  const wild = comparePatterns([page('a', { filterBar: bar('left') }), page('b', { filterBar: bar('left', 'chips') }), page('c', { filterBar: bar('left', 'select') })]);
  assert.deepEqual(wild.filterBar, { status: 'split', shared: [], differs: ['b', 'c'], absent: [], unreadable: [] });
  // half is not more than half
  const half = comparePatterns(['a', 'b', 'c', 'd'].map((t, i) => page(t, { pageHeader: header(i < 2 ? 20 : 24) })));
  assert.equal(half.pageHeader.status, 'split');
});

test('comparePatterns: many pages that agree take one pass', () => {
  const started = Date.now();
  const many = Array.from({ length: 60 }, (_, i) => page(`p${i}`, { pageHeader: header(), filterBar: bar('left', i % 2 ? 'none' : 'chips') }));
  const p = comparePatterns([...many, page('odd', { pageHeader: header(24), filterBar: bar('right') })]);
  assert.equal(p.pageHeader.status, 'differs');
  assert.deepEqual(p.pageHeader.differs, ['odd']);
  assert.deepEqual(p.filterBar.differs, ['odd']);
  assert.ok(Date.now() - started < 2000, `${Date.now() - started} ms`);
});

test('comparePatterns: a pattern that could not be read is never consistent; a page that could not load is left out', () => {
  const p = comparePatterns([
    page('a', { pageHeader: header() }),
    page('b', { pageHeader: header() }),
    page('c', { pageHeader: { error: 'boom' } }),
    { target: 'd', url: null, error: 'File not found: d', loadingPlaceholders: 0, signatures: null },
  ]);
  assert.deepEqual(p.pageHeader, { status: 'unreadable', shared: ['a', 'b'], differs: [], absent: [], unreadable: ['c'] });
});

test('describeSignature: a few words per pattern', () => {
  assert.equal(describeSignature('pagination', pager(['prev-next', 'range-text', 'page-size-select'])), 'range, size, prev/next');
  assert.equal(describeSignature('pagination', pager(['numbered'], 'above')), 'page numbers, above the table');
  assert.equal(describeSignature('filterBar', bar('left', 'tabs', 'inline')), 'search left, status tabs, inline filters');
  assert.equal(describeSignature('filterBar', bar('none', 'none', 'panel')), 'filter panel');
  assert.equal(describeSignature('pageHeader', header(24, false, 'below-title')), 'h1 24px, action below title');
  assert.equal(describeSignature('pageHeader', null), 'none');
  assert.equal(describeSignature('filterBar', { error: 'x' }), 'unreadable');
});

test('pageLabels: the file or the last part of the path, the whole target when two would read the same', () => {
  assert.deepEqual(pageLabels(['app/orders.html', 'C:\\app\\customers.htm', 'http://localhost:3000/admin/invoices?x=1', 'http://localhost:3000/']), ['orders', 'customers', 'invoices', 'localhost:3000']);
  assert.deepEqual(pageLabels(['a/list.html', 'b/list.html', 'c/form.html']), ['a/list.html', 'b/list.html', 'form']);
});

test('consistencyExitCode and formatConsistency', () => {
  const same = [page('a.html', { pageHeader: header() }), page('b.html', { pageHeader: header() })];
  const report = (pages) => ({ pages, patterns: comparePatterns(pages) });
  assert.equal(consistencyExitCode(report(same)), 0);
  const differs = [...same, page('c.html', { pageHeader: header(24) })];
  assert.equal(consistencyExitCode(report(differs)), 1);
  const text = formatConsistency(report(differs));
  assert.match(text, /^c +none +none +h1 24px, breadcrumb, action right +✗$/m);
  assert.match(text, /✗ Page header: c differs from the pattern 2 of 3 pages share \(h1 20px, breadcrumb, action right\)/);
  assert.match(text, /^1 of 3 pages differs\. ✗ differs from the pattern most pages share · none: not on the page, not compared$/m);
  const broken = [...same, { target: 'd.html', url: null, error: 'File not found: d.html', loadingPlaceholders: 0, signatures: null }];
  assert.equal(consistencyExitCode(report(broken)), 2);
  assert.match(formatConsistency(report(broken)), /✗ d: could not read: File not found: d\.html/);
  assert.deepEqual([...CONSISTENCY_PATTERNS], ['pagination', 'filterBar', 'pageHeader']);
});

// ------------------------------------------------------------------ the command

test('CLI --consistency: three pages that share each pattern exit 0', async () => {
  const r = await run(['--consistency', 'orders.html', 'customers.html', 'invoices.html']);
  assert.equal(r.code, 0, r.output);
  for (const name of ['Pagination', 'Filter bar', 'Page header']) assert.match(r.stdout, new RegExp(`✓ ${name}: the same on 3 pages`), r.output);
  // invoices.html filters by status with chips, the others with tabs: one kind of status filter
  assert.match(r.stdout, /^invoices +range, size, prev\/next +search left, status chips +h1 20px, breadcrumb, action right$/m, r.output);
  assert.match(r.stdout, /^No page differs\.$/m);
});

test('CLI --consistency: the page that departs from the shared pattern is named, exit 1', async () => {
  const r = await run(['--consistency', 'orders.html', 'customers.html', 'invoices.html', 'shipments.html']);
  assert.equal(r.code, 1, r.output);
  assert.match(r.stdout, /^shipments +load more +✗ +search right +✗ +h1 24px, action right +✗$/m, r.output);
  assert.match(r.stdout, /✗ Pagination: shipments differs from the pattern 3 of 4 pages share \(range, size, prev\/next\)/);
  assert.match(r.stdout, /✗ Filter bar: shipments differs from the pattern 3 of 4 pages share \(search left, status tabs\)/);
  assert.match(r.stdout, /✗ Page header: shipments differs from the pattern 3 of 4 pages share \(h1 20px, breadcrumb, action right\)/);
  assert.match(r.stdout, /^1 of 4 pages differs\./m);
  for (const row of ['orders', 'customers', 'invoices']) assert.doesNotMatch(r.stdout, new RegExp(`^${row} .*[✗≠]`, 'm'), row);
});

test('CLI --consistency: a folder stands for the pages in it', async () => {
  const r = await run(['--consistency', 'consistency', '--json'], { cwd: join(ROOT, 'tests/fixtures') });
  assert.equal(r.code, 1, r.output);
  const report = JSON.parse(r.stdout);
  assert.deepEqual(report.pages.map((p) => p.target), ['customers', 'invoices', 'orders', 'shipments'].map((name) => join('consistency', `${name}.html`)));
  assert.deepEqual(report.differs, [join('consistency', 'shipments.html')]);
});

test('CLI --consistency: status tabs in a nav are a status filter, not part of the app frame', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'eaui-nav-'));
  try {
    const orders = readFileSync(join(SET, 'orders.html'), 'utf8');
    for (const [file, label] of [['named.html', 'aria-label="Filter by status"'], ['pressed.html', 'aria-label="Orders"']]) {
      const nav = `<nav ${label}>${['All 48', 'Pending 3', 'Shipped 40'].map((t, i) => `<button type="button" aria-pressed="${!i}">${t}</button>`).join('')}</nav>`;
      const page = orders.replace(/<div role="tablist"[\s\S]*?<\/div>/, nav);
      assert.notEqual(page, orders);
      writeFileSync(join(dir, file), page);
    }
    const r = await run(['--consistency', join(SET, 'orders.html'), join(dir, 'named.html'), join(dir, 'pressed.html'), '--json']);
    assert.equal(r.code, 0, r.output);
    // Pressed buttons under another label are a filter, but nothing says that they are the status.
    assert.deepEqual(JSON.parse(r.stdout).pages.map((p) => [p.signatures.filterBar.status, p.signatures.filterBar.others]), [['tabs', 'none'], ['chips', 'none'], ['none', 'inline']]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI --consistency --json: signatures per page and a result per pattern', async () => {
  const r = await run(['--consistency', 'orders.html', 'customers.html', 'shipments.html', '--json']);
  assert.equal(r.code, 1, r.output);
  const report = JSON.parse(r.stdout);
  assert.deepEqual(Object.keys(report), ['pages', 'patterns', 'differs']);
  assert.deepEqual(report.differs, ['shipments.html']);
  assert.deepEqual(report.pages[0].signatures, {
    pagination: { kinds: ['page-size-select', 'prev-next', 'range-text'], position: 'below' },
    filterBar: { search: 'left', status: 'tabs', others: 'none' },
    pageHeader: { tag: 'h1', fontSize: 20, action: 'header-right', breadcrumb: true },
  });
  assert.deepEqual(report.pages[2].signatures.pagination, { kinds: ['load-more'], position: 'below' });
  for (const pattern of CONSISTENCY_PATTERNS) {
    assert.deepEqual(report.patterns[pattern], { status: 'differs', shared: ['orders.html', 'customers.html'], differs: ['shipments.html'], absent: [], unreadable: [] }, pattern);
  }
});

test('CLI --consistency: two pages that differ share no pattern, and nothing is picked', async () => {
  const r = await run(['--consistency', 'orders.html', 'shipments.html']);
  assert.equal(r.code, 1, r.output);
  assert.match(r.stdout, /≠ Pagination: no pattern most pages share; orders and shipments disagree/);
  assert.doesNotMatch(r.stdout, /✗/);
});

test('CLI --consistency: the five-page test app reads as the consistency grader reads it', async () => {
  const r = await run(['--consistency', 'employees.html', 'timesheets.html', 'leave-requests.html', 'reports.html', 'settings.html', '--json'], { cwd: APP });
  assert.equal(r.code, 1, r.output);
  const report = JSON.parse(r.stdout);
  const sig = Object.fromEntries(report.pages.map((p) => [p.target.replace('.html', ''), p.signatures]));
  // the grader's own expectations for these pages (tests/consistency-eval.test.mjs)
  assert.deepEqual(sig.employees.pagination, { kinds: ['numbered', 'range-text'], position: 'below' });
  assert.deepEqual(sig.employees.filterBar, { search: 'left', status: 'select', others: 'inline' });
  assert.deepEqual(sig.employees.pageHeader, { tag: 'h1', fontSize: 28, action: 'header-right', breadcrumb: false });
  assert.deepEqual(sig.timesheets.pagination, { kinds: ['page-size-select', 'prev-next'], position: 'below' });
  assert.deepEqual(sig.timesheets.filterBar, { search: 'right', status: 'none', others: 'panel' });
  assert.deepEqual(sig['leave-requests'].pagination, { kinds: ['load-more'], position: 'below' });
  assert.deepEqual(sig['leave-requests'].filterBar, { search: 'left', status: 'chips', others: 'none' });
  assert.deepEqual(sig.reports.pageHeader, { tag: 'h1', fontSize: 26, action: 'none', breadcrumb: true });
  assert.deepEqual(sig.settings.pageHeader, { tag: 'h1', fontSize: 22, action: 'none', breadcrumb: false });
  for (const pattern of CONSISTENCY_PATTERNS) assert.equal(report.patterns[pattern].status, 'split', pattern);
  assert.deepEqual(report.patterns.pagination.absent, ['reports.html', 'settings.html']);
});

test('CLI --consistency: one target, or an audit flag, is a usage error; a missing page exits 2', async () => {
  const one = await run(['--consistency', 'orders.html']);
  assert.equal(one.code, 2);
  assert.match(one.stderr, /--consistency compares pages: give two or more URLs or HTML files, or a folder that holds them\./);
  const states = await run(['--consistency', 'orders.html', 'customers.html', '--states']);
  assert.equal(states.code, 2);
  assert.match(states.stderr, /takes no --states/);
  const missing = await run(['--consistency', 'orders.html', 'customers.html', 'missing.html']);
  assert.equal(missing.code, 2, missing.output);
  assert.match(missing.stdout, /^missing +could not read +could not read +could not read$/m);
  assert.match(missing.stdout, /✗ missing: could not read: File not found: .*missing\.html/);
  assert.match(missing.stdout, /✓ Pagination: the same on 2 pages/);
});

test('list pager fixtures read as the pagination rule does', async () => {
  const files = ['list-pager-clean.html', 'list-pager-clean-vi.html', 'list-pager-mui4.html', 'list-pager-ant.html'];
  const r = await run(['--consistency', ...files, '--json'], { cwd: FIXTURES });
  const report = JSON.parse(r.stdout);
  const pagers = Object.fromEntries(report.pages.map((p) => [p.target, p.signatures.pagination]));
  // the MUI and clean pagers: range text, a page-size control, Previous/Next; the "10" button is not a page number
  for (const file of ['list-pager-clean.html', 'list-pager-clean-vi.html', 'list-pager-mui4.html']) {
    assert.deepEqual(pagers[file], { kinds: ['page-size-select', 'prev-next', 'range-text'], position: 'below' }, file);
  }
  assert.equal(describeSignature('pagination', pagers['list-pager-mui4.html']), 'range, size, prev/next');
  // the Ant pager: its total, its "10 / page" size and its Next button (its 1 and 2 are real page numbers)
  const ant = pagers['list-pager-ant.html'];
  assert.ok(ant.kinds.includes('range-text'), 'the total "Total 128 items" is range text');
  assert.ok(ant.kinds.includes('page-size-select'), 'the "10 / page" text is a page-size control');
  assert.ok(ant.kinds.includes('prev-next'), 'the Next button in its titled list item is prev/next');
  assert.ok(ant.kinds.includes('numbered'));
  assert.equal(ant.position, 'below');

  // the grader's copy of the same detector (tests/agent-eval/consistency/grade.mjs) reads each fixture the same way
  let browser;
  try {
    browser = await chromium.launch();
  } catch {
    browser = await chromium.launch({ channel: 'chrome' });
  }
  try {
    for (const file of files) {
      const page = await browser.newPage();
      try {
        await page.goto(pathToFileURL(join(FIXTURES, file)).href);
        const graded = await gradeSignatures(page);
        assert.deepEqual(graded.pagination, pagers[file], file);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
});

test('a MUI page-size control with role="combobox" reads as a page size, as role="button" does', async () => {
  const files = ['list-pager-mui4.html', 'list-pager-mui-combobox.html'];
  const r = await run(['--consistency', ...files, '--json'], { cwd: FIXTURES });
  const report = JSON.parse(r.stdout);
  const pagers = Object.fromEntries(report.pages.map((p) => [p.target, p.signatures.pagination]));
  for (const file of files) {
    assert.deepEqual(pagers[file], { kinds: ['page-size-select', 'prev-next', 'range-text'], position: 'below' }, file);
    assert.equal(describeSignature('pagination', pagers[file]), 'range, size, prev/next', file);
  }

  // the grader's copy of the detector reads the combobox pager the same way
  let browser;
  try {
    browser = await chromium.launch();
  } catch {
    browser = await chromium.launch({ channel: 'chrome' });
  }
  try {
    const page = await browser.newPage();
    try {
      await page.goto(pathToFileURL(join(FIXTURES, 'list-pager-mui-combobox.html')).href);
      const graded = await gradeSignatures(page);
      assert.deepEqual(graded.pagination, pagers['list-pager-mui-combobox.html']);
    } finally {
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
