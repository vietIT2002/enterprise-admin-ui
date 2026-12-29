// scripts/audit-cli.mjs --checks end to end: search, export, print, delete and live regions, on pages served locally.
import test from 'node:test';
import assert from 'node:assert/strict';
import { base, beacons, mutations, run } from './helpers/audit-cli.mjs';

// The test server's data is disposable, so --checks may click Delete; pass [] for the default, which does not.
const checksOf = async (path, type = 'list', extra = ['--disposable']) => {
  const r = await run([`${base}${path}`, '--type', type, '--checks', ...extra, '--json']);
  const [page] = JSON.parse(r.stdout || '[]');
  assert.ok(page && page.checks, `${path}: no checks in the output after ${r.ms} ms (exit ${r.code})\n${r.output}`);
  return Object.fromEntries(page.checks.map((c) => [c.check, c]));
};

test('--checks passes a list page that searches, exports, prints, confirms and announces as SKILL.md asks', async () => {
  const c = await checksOf('/checks');
  for (const id of ['search', 'export', 'print', 'confirm', 'live-region']) {
    assert.equal(c[id].ok && !c[id].skipped && !c[id].error, true, `${id}: ${JSON.stringify(c[id])}`);
  }
  const r = await run([`${base}/checks`, '--type', 'list', '--checks', '--disposable']);
  assert.match(r.stdout, /Checks:\n✓ search: [^\n]+\n✓ export: "Export 3 orders"\n✓ print: [^\n]+\n✓ confirm: "Delete" opens a dialog first\n✓ live-region:/);
});

test('--checks fails each part a page leaves out, and only that part', async () => {
  for (const [path, id, problem] of [
    ['/checks-no-count', 'search', /no count changed/],
    ['/checks-no-message', 'search', /no "no results" message/],
    ['/checks-export', 'export', /"Export" does not name/],
    ['/checks-print', 'print', /navigation element|buttons? still print/],
    ['/checks-no-confirm', 'confirm', /"Delete" acts at once/],
    ['/checks-no-live', 'live-region', /no role="status"/],
  ]) {
    const c = await checksOf(path);
    assert.equal(c[id].ok, false, `${path}: ${id} should fail`);
    assert.match(c[id].problems.join('; '), problem, path);
    const others = Object.values(c).filter((x) => x.check !== id && !x.ok);
    assert.deepEqual(others.map((x) => x.check), [], `${path}: only ${id} fails`);
  }
  const r = await run([`${base}/checks-export`, '--type', 'list', '--checks']);
  assert.equal(r.code, 1, r.output);
});

test('--checks accepts the browser\'s own confirm() before a delete', async () => {
  const c = await checksOf('/checks-native');
  assert.equal(c.confirm.ok, true, JSON.stringify(c.confirm));
  assert.match(c.confirm.note, /confirm\(\)/);
});

test('--checks marks what a page does not have as not verified, and does not take removing a line or a filter for a delete', async () => {
  const settings = await checksOf('/checks-settings', 'settings');
  for (const id of ['search', 'export', 'print', 'confirm']) assert.equal(settings[id].skipped, true, id);
  assert.equal(settings['live-region'].ok, true);
  const form = await checksOf('/checks-remove-line', 'form');
  assert.equal(form.confirm.skipped, true, JSON.stringify(form.confirm));
});

test('--checks types in the search box of the list, not in the one of the app header, and names it', async () => {
  const both = await checksOf('/checks-global-search', 'list', []);
  assert.deepEqual([both.search.status, both.search.note], ['pass', 'typing "zzqxwv" in "Search orders" empties the list and says so, and the count changes']);
  const only = await checksOf('/checks-header-search', 'list', []);
  assert.equal(only.search.status, 'pass', JSON.stringify(only.search));
});

test('--checks presses Enter when typing changes nothing: a key handler, a form, and a GET form that loads the page again', async () => {
  for (const path of ['/checks-enter-key', '/checks-enter-form', '/checks-enter-get']) {
    const c = await checksOf(path, 'list', []);
    assert.deepEqual([c.search.status, c.search.note], ['pass', 'typing "zzqxwv" in "Search orders" and pressing Enter empties the list and says so, and the count changes'], path);
  }
});

test('--checks waits for a search that the server answers after 9 s, and does not press Enter meanwhile', async () => {
  const { search } = await checksOf('/checks-slow-search', 'list', []);
  assert.deepEqual([search.status, search.note], ['pass', 'typing "zzqxwv" in "Search orders" empties the list and says so, and the count changes']);
});

test('--checks fails a search that ignores typing and Enter', async () => {
  const { search } = await checksOf('/checks-search-none', 'list', []);
  assert.equal(search.status, 'fail');
  assert.match(search.problems[0], /^after a search that matches nothing \(typing "zzqxwv" in "Search orders" and pressing Enter\), 3 data rows still show$/);
});

test('--checks does not press Enter when that would click a button that does not search', async () => {
  beacons.length = 0;
  const { search } = await checksOf('/checks-search-unsafe', 'list', []);
  assert.deepEqual(beacons, [], '"Delete selected" was not clicked');
  assert.deepEqual([search.status, search.note], ['not_verified', 'typing "zzqxwv" in "Search orders" changed nothing, and Enter was not pressed because it would click "Delete selected"']);
});

test('--checks: sign out, a goods issue and a nav link are not Export controls; "Xuất Excel" is', async () => {
  const none = await checksOf('/checks-xuat', 'list', []);
  assert.deepEqual([none.export.status, none.export.note], ['not_verified', 'no Export control']);
  const bare = await checksOf('/checks-xuat-excel', 'list', []);
  assert.match(bare.export.problems.join(), /^"Xuất Excel" does not name what it exports/);
});

test('--checks skips a disabled Delete and tests the first one that can be clicked', async () => {
  const c = await checksOf('/checks-bulk-disabled');
  assert.deepEqual([c.confirm.status, c.confirm.note], ['pass', '"Delete" opens a dialog first']);
  const r = await run([`${base}/checks-all-disabled`, '--checks', '--disposable', '--require', 'confirm']);
  assert.match(r.stdout, /\n\? confirm \(required\): every delete, remove or deactivate action is disabled, such as "Delete selected", so none was clicked\n/);
  assert.match(r.stdout, /Required but not shown to pass: confirm \(every delete[^\n]* is disabled/);
});

test('--checks does not take clearing a filter, a chip or the search for a delete, and goes on to the real one', async () => {
  const bar = await checksOf('/checks-filter-bar');
  assert.deepEqual([bar.confirm.status, bar.confirm.note], ['pass', '"Delete" opens a dialog first']);
  const all = await checksOf('/checks-delete-all');
  assert.match(all.confirm.problems.join(), /^"Xóa tất cả" acts at once/);
});

test('--checks does not click Delete unless the data is declared --disposable, so a page that deletes at once changes nothing', async () => {
  mutations.length = 0;
  const r = await run([`${base}/checks-api-now`, '--type', 'list', '--checks']);
  assert.deepEqual(mutations, [], 'no request reached the server');
  assert.match(r.stdout, /\n\? confirm: "Delete" was not clicked[^\n]*--disposable/, r.output);
  const c = await checksOf('/checks-api-now', 'list', []);
  assert.equal(c.confirm.unverified, true, JSON.stringify(c.confirm));
  assert.deepEqual(mutations, [], 'no request reached the server');
});

test('--disposable: Delete is clicked, a page that deletes at once fails, and the request it sends is blocked', async () => {
  mutations.length = 0;
  const c = await checksOf('/checks-api-now');
  assert.equal(c.confirm.ok, false, JSON.stringify(c.confirm));
  assert.match(c.confirm.problems[0], /"Delete" acts at once/);
  assert.deepEqual(c.confirm.blocked, [`DELETE ${base}/api/orders/SO-1`]);
  assert.match(c.confirm.problems[0], /DELETE http:\/\/127\.0\.0\.1:\d+\/api\/orders\/SO-1/);
  assert.deepEqual(mutations, [], 'the blocked request never reached the server');
});

test('--disposable: neither a dialog\'s own Delete button nor a dismissed confirm() sends anything', async () => {
  mutations.length = 0;
  const dialog = await checksOf('/checks-api-dialog');
  assert.equal(dialog.confirm.ok && !dialog.confirm.skipped, true, JSON.stringify(dialog.confirm));
  const native = await checksOf('/checks-api-native');
  assert.equal(native.confirm.ok && !native.confirm.skipped, true, JSON.stringify(native.confirm));
  // Nothing was even attempted: the page itself sent no request, so none needed blocking.
  assert.deepEqual([dialog.confirm.blocked, native.confirm.blocked], [[], []]);
  assert.deepEqual(mutations, []);
});

test('--require: a required check with no control fails, and the text names it', async () => {
  const r = await run([`${base}/checks-settings-clean`, '--type', 'settings', '--checks', '--require', 'export', '--json']);
  const c = Object.fromEntries(JSON.parse(r.stdout)[0].checks.map((x) => [x.check, x]));
  assert.equal(c.export.status, 'fail', JSON.stringify(c.export));
  assert.equal(c.export.required, true);
  assert.equal(r.code, 1, r.output);
  const t = await run([`${base}/checks-settings-clean`, '--type', 'settings', '--checks', '--require', 'export']);
  assert.equal(t.code, 1, t.output);
  assert.match(t.stdout, /Required but not shown to pass: export/);
});

test('--not-applicable: a declared check is not_applicable and exit is 0; undeclared is not_verified', async () => {
  const r = await run([`${base}/checks-settings-clean`, '--type', 'settings', '--checks', '--not-applicable', 'export', '--json']);
  const c = Object.fromEntries(JSON.parse(r.stdout)[0].checks.map((x) => [x.check, x]));
  assert.equal(c.export.status, 'not_applicable');
  assert.equal(r.code, 0, r.output);
  const plain = await checksOf('/checks-settings-clean', 'settings');
  assert.equal(plain.export.status, 'not_verified');
  const r2 = await run([`${base}/checks-settings-clean`, '--type', 'settings', '--checks']);
  assert.equal(r2.code, 0, r2.output);
});

test('--require confirm: not_verified without --disposable (exit 1), pass with it', async () => {
  const without = await run([`${base}/checks`, '--type', 'list', '--checks', '--require', 'confirm', '--json']);
  const c = Object.fromEntries(JSON.parse(without.stdout)[0].checks.map((x) => [x.check, x]));
  assert.equal(c.confirm.status, 'not_verified');
  assert.equal(without.code, 1, without.output);
  assert.equal((await run([`${base}/checks`, '--type', 'list', '--checks'])).code, 0, 'the page itself audits clean, so the exit 1 above is the requirement');
  const withIt = await checksOf('/checks', 'list', ['--disposable', '--require', 'confirm']);
  assert.equal(withIt.confirm.status, 'pass');
});

test('--not-applicable confirm --disposable does not click Delete', async () => {
  // Positive control: without --not-applicable the click is made and its GET beacon reaches the server (the DELETE is blocked).
  mutations.length = 0;
  beacons.length = 0;
  const clicked = await checksOf('/checks-api-beacon', 'list', ['--disposable']);
  assert.equal(clicked.confirm.ok, false, JSON.stringify(clicked.confirm));
  assert.deepEqual(beacons, ['/api/beacon?delete=SO-1'], 'the click path reaches the beacon');
  assert.deepEqual(mutations, []);
  mutations.length = 0;
  beacons.length = 0;
  const c = await checksOf('/checks-api-beacon', 'list', ['--disposable', '--not-applicable', 'confirm']);
  assert.equal(c.confirm.status, 'not_applicable');
  assert.deepEqual(beacons, [], 'Delete was never clicked');
  assert.deepEqual(mutations, []);
  assert.deepEqual(c.confirm.blocked ?? [], [], 'the click was never made, so nothing was blocked');
});

test('--require applies to every URL: pass on the page with a search, fail on the one without', async () => {
  const r = await run([`${base}/checks`, `${base}/checks-settings-clean`, '--type', 'list', '--checks', '--disposable', '--require', 'search', '--json']);
  const pages = JSON.parse(r.stdout);
  assert.equal(pages[0].checks.find((x) => x.check === 'search').status, 'pass');
  assert.equal(pages[1].checks.find((x) => x.check === 'search').status, 'fail');
  assert.equal(r.code, 1, r.output);
});

test('without --checks, no behaviour is checked', async () => {
  const [page] = JSON.parse((await run([`${base}/checks`, '--type', 'list', '--json'])).stdout);
  assert.equal(page.checks, null);
});

test('repeated --require and --not-applicable accumulate: both repeats take effect', async () => {
  mutations.length = 0;
  beacons.length = 0;
  const c = await checksOf('/checks-api-beacon', 'list', ['--disposable', '--not-applicable', 'confirm', '--not-applicable', 'print', '--require', 'search', '--require', 'export']);
  assert.deepEqual([c.confirm.status, c.print.status], ['not_applicable', 'not_applicable']);
  assert.deepEqual([c.search.required, c.export.required], [true, true]);
  assert.deepEqual(beacons, [], 'confirm was declared in the first of two --not-applicable flags, and Delete was not clicked');
});

test('--not-applicable print: print is not run, and the other checks still pass', async () => {
  const c = await checksOf('/checks', 'list', ['--not-applicable', 'print']);
  assert.equal(c.print.status, 'not_applicable');
  for (const id of ['search', 'export', 'live-region']) assert.equal(c[id].status, 'pass', id);
});

test('status: an unverified confirm has dom/heuristic evidence', async () => {
  const c = await checksOf('/checks', 'list', []);
  assert.deepEqual([c.confirm.evidence.method, c.confirm.evidence.basis], ['dom', 'heuristic']);
});
