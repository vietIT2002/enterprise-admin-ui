// Runs audit.js in Chromium at 1440×900 on every page in tests/fixtures/ and compares the rules it reports with the
// rules the page declares (see tests/fixture-pages.mjs for the <meta> format).
//
// Uses Playwright's Chromium (`npx playwright install chromium`), or an installed Google Chrome when that is missing.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { AUDIT, RULES, loadFixtures } from './fixture-pages.mjs';
import { formatText } from '../skills/enterprise-admin-ui/scripts/audit-cli.mjs';

// Audits a small page given as the HTML of its <main>.
async function auditHtml(main, pageType = null, head = '', viewport = { width: 1440, height: 900 }) {
  const page = await browser.newPage({ viewport });
  try {
    await page.setContent(`<!doctype html><html lang="en"><head><style>html { font: 14px/20px system-ui, sans-serif } button, input, select { font: inherit; height: 32px }</style>${head}</head><body><main>${main}</main></body></html>`);
    await page.addScriptTag({ path: AUDIT });
    return await page.evaluate((type) => enterpriseAdminAudit({ pageType: type }), pageType);
  } finally {
    await page.close();
  }
}
const found = (result, rule) => (result.violations.find((v) => v.rule === rule)?.examples || []).map((e) => e.selector.split(' > ').pop());

const fixtures = loadFixtures();

let browser;

before(async () => {
  try {
    browser = await chromium.launch();
  } catch (err) {
    if (!/Executable doesn't exist|browserType\.launch/i.test(String(err && err.message))) throw err;
    try {
      browser = await chromium.launch({ channel: 'chrome' });
    } catch {
      throw new Error('No browser for the fixture tests. Run: npx playwright install chromium (or install Google Chrome).\n' + err.message);
    }
  }
});

after(async () => {
  if (browser) await browser.close();
});

for (const { file, path, pageType, expected } of fixtures) {
  test(`fixture ${file} (pageType: ${pageType})`, async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await page.goto(pathToFileURL(path).href);
      await page.addScriptTag({ path: AUDIT });
      const result = await page.evaluate((type) => enterpriseAdminAudit({ pageType: type }), pageType);
      const actual = result.violations.map((v) => v.rule).sort();
      assert.deepEqual(actual, expected, `${file}: expected [${expected.join(' ')}], got [${actual.join(' ')}]\n${result.summary}`);
      if (!expected.length) assert.equal(result.score, 100);
    } finally {
      await page.close();
    }
  });
}

test('every audit rule fails on at least one fixture, and at least one fixture is clean', () => {
  const covered = new Set(fixtures.flatMap((f) => f.expected));
  assert.deepEqual(RULES.filter((rule) => !covered.has(rule)), [], 'rules without a failing fixture');
  assert.ok(fixtures.some((f) => !f.expected.length), 'a fixture that expects no violations');
});

test('direct audit summary names the skipped rule at a narrow viewport, even on a clean page', async () => {
  const narrow = { width: 900, height: 900 };
  const fixture = fixtures.find((f) => f.file === 'list-template-tells.html');
  const page = await browser.newPage({ viewport: narrow });
  try {
    await page.goto(pathToFileURL(fixture.path).href);
    await page.addScriptTag({ path: AUDIT });
    const result = await page.evaluate(() => enterpriseAdminAudit({ pageType: 'list' }));
    assert.match(result.summary, /Skipped desktop-density rules: table-above-fold/);
    assert.deepEqual(result.skippedRules, ['table-above-fold']);
  } finally {
    await page.close();
  }

  const clean = await auditHtml('<p>Ready to review the orders.</p>', 'list', '', narrow);
  assert.equal(clean.score, 100);
  assert.match(clean.summary, /Skipped desktop-density rules: table-above-fold/);
  const desktop = await auditHtml('<p>Ready to review the orders.</p>');
  assert.doesNotMatch(desktop.summary, /Skipped desktop-density rules/);
});

test('the multi-line cell density rule still measures a horizontal table at phone width', async () => {
  const result = await auditHtml(
    '<div style="overflow-x:auto"><table><tbody><tr><td>Paper<br>Office<br>Warehouse</td><td>Lan</td></tr><tr><td>Ink<br>Studio<br>Warehouse</td><td>Minh</td></tr></tbody></table></div>',
    'list', '<style>table{width:700px;border-collapse:collapse}td{height:40px;padding:0 8px}</style>', { width: 390, height: 844 });
  assert.equal(result.metrics.applicable['table-row-two-line'], 2);
  assert.equal(result.violations.find((v) => v.rule === 'table-row-two-line')?.examples[0].actual, '2 of 2 rows');
  assert.equal(result.metrics.applicable['table-above-fold'], 0);
});

test('stacked mobile card cells are excluded from row height, not neighbouring real table rows', async () => {
  const main = `<table class="cards"><thead><tr><th>Product</th><th>Customer</th></tr></thead><tbody>
    <tr id="card"><td>Paper</td><td>Lan</td></tr>
  </tbody></table>
  <div role="grid"><div role="row" id="grid-card" class="grid-card">
    <span role="gridcell">Ink<br>Studio</span><span role="gridcell">Minh</span>
  </div></div>
  <table class="regular"><tbody>
    <tr id="tall"><td>Paper</td><td>Lan</td></tr>
    <tr id="normal"><td>Ink</td><td>Minh</td></tr>
    <tr id="hidden-cell"><td>Pen</td><td hidden>Hidden</td></tr>
  </tbody></table>
  <div role="grid"><div role="row" id="grid-tall" class="grid-tall">
    <span role="gridcell">Pen</span><span role="gridcell">An</span>
  </div></div>`;
  const head = `<style>
    table{width:100%;border-collapse:collapse}td,th{height:40px;padding:0 8px;text-align:left}
    .grid-card,.grid-tall{display:flex;align-items:stretch;height:40px}.grid-card span,.grid-tall span{flex:1}
    .grid-tall,#tall td,#hidden-cell td{height:80px}
    @media(max-width:767px){
      .cards,.cards tbody,.cards tr,.cards td{display:block}.cards thead{display:none}.cards td{height:50px}
      .grid-card{display:grid;grid-template-columns:1fr;height:auto}.grid-card span{height:50px}
    }
  </style>`;
  const mobile = await auditHtml(main, 'list', head, { width: 390, height: 844 });
  assert.equal(mobile.metrics.applicable['table-row-height'], 4);
  assert.equal(mobile.metrics.applicable['table-row-two-line'], 6, 'card rows are still checked for multiline cells');
  assert.deepEqual(found(mobile, 'table-row-height'), ['tr#tall', 'tr#hidden-cell', 'div#grid-tall']);
  assert.equal(mobile.metrics.rows.double, 1);
  assert.equal(mobile.metrics.rows.maxHeight, 80);

  const desktop = await auditHtml(main, 'list', head);
  assert.equal(desktop.metrics.applicable['table-row-height'], 6);
  assert.deepEqual(found(desktop, 'table-row-height'), ['tr#tall', 'tr#hidden-cell', 'div#grid-tall']);
});

test('shipped list template: the pager passes the pagination rule', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.route((url) => url.hostname === 'cdn.tailwindcss.com', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
    const template = fileURLToPath(new URL('../skills/enterprise-admin-ui/assets/templates/list.html', import.meta.url));
    await page.goto(pathToFileURL(template).href);
    await page.waitForFunction(() => document.getElementById('page-range')?.textContent.trim());
    await page.addScriptTag({ path: AUDIT });
    const result = await page.evaluate(() => enterpriseAdminAudit({ pageType: 'list' }));
    assert.deepEqual(result.violations.filter((v) => v.rule === 'pagination'), []);
    assert.equal(result.metrics.applicable.pagination, 1);
  } finally {
    await page.close();
  }
});

test('list-pager-arrows: the pagination finding names both gaps, and script text is not a total', async () => {
  const fixture = fixtures.find((f) => f.file === 'list-pager-arrows.html');
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(pathToFileURL(fixture.path).href);
    await page.addScriptTag({ path: AUDIT });
    const result = await page.evaluate(() => enterpriseAdminAudit({ pageType: 'list' }));
    const v = result.violations.find((x) => x.rule === 'pagination');
    assert.equal(v.examples[0].actual, 'no range or total; no page size next to the pager');
  } finally {
    await page.close();
  }
});

test('pager fixtures are measured, not clean because nothing was found', async () => {
  for (const file of ['list-pager-ant.html', 'list-pager-clean-fr.html', 'list-pager-mui4.html', 'list-pager-split-header-clean.html', 'list-pager-tfoot.html']) {
    const fixture = fixtures.find((f) => f.file === file);
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await page.goto(pathToFileURL(fixture.path).href);
      await page.addScriptTag({ path: AUDIT });
      const result = await page.evaluate(() => enterpriseAdminAudit({ pageType: 'list' }));
      assert.equal(result.metrics.applicable.pagination, 1, `${file}: pagination not measured`);
      assert.deepEqual(result.violations.filter((v) => v.rule === 'pagination'), [], file);
    } finally {
      await page.close();
    }
  }
});


test('placeholder-label measures visible text fields and honours rendered labels', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.setContent(`<!doctype html><html lang="en"><body>
      <style>input, textarea { display: block; width: 200px; min-height: 32px; } .gone { display: none; }</style>
      <input id="unlabelled" placeholder="Code">
      <textarea id="note" placeholder="Note"></textarea>
      <input id="search-only" type="search" placeholder="Find">
      <input id="bad-idref" aria-labelledby="missing" placeholder="Name">
      <input id="named-search" type="search" aria-label="Search orders" placeholder="Find">
      <label for="associated">Name</label><input id="associated" placeholder="Example">
      <label>Address<input id="wrapped" placeholder="Example"></label>
      <span id="name-label">Reference</span><input id="by-id" aria-labelledby="name-label" placeholder="Example">
      <input id="hidden-field" class="gone" placeholder="Hidden">
      <input id="not-text" type="checkbox" placeholder="Not a text field">
      <input id="empty-hint" placeholder=" ">
    </body></html>`);
    await page.addScriptTag({ path: AUDIT });
    const result = await page.evaluate(() => enterpriseAdminAudit({ pageType: 'form' }));
    const finding = result.violations.find((v) => v.rule === 'placeholder-label');
    assert.equal(finding.severity, 'warn');
    assert.equal(result.metrics.applicable['placeholder-label'], 8);
    assert.equal(finding.count, 4);
    assert.deepEqual(finding.examples.map((v) => v.selector), ['input#unlabelled', 'textarea#note', 'input#search-only', 'input#bad-idref']);
  } finally {
    await page.close();
  }
});

test('icon-button-name: a name is what a screen reader hears', async () => {
  const result = await auditHtml(`
    <button id="ligature"><i aria-hidden="true">delete</i></button>
    <button id="glyph"><i>&#xf044;</i></button>
    <button id="decorative"><img src="data:," alt=""></button>
    <a id="arrow" href="#next"><span aria-hidden="true">›</span></a>
    <button id="icon-and-label"><i aria-hidden="true">delete</i> Delete</button>
    <button id="glyph-and-title" title="Edit"><i>&#xf044;</i></button>
    <button id="alt"><img src="data:," alt="Edit"></button>
    <button id="svg-title"><svg><title>Edit</title></svg></button>
    <button id="icon-label"><span role="img" aria-label="Edit"></span></button>
    <button id="labelled"></button><label for="labelled">Edit</label>
    <button id="labelledby" aria-labelledby="hint"></button><span id="hint" hidden>Edit</span>
    <input id="submit" type="submit">`);
  assert.equal(result.metrics.applicable['icon-button-name'], 12);
  assert.deepEqual(found(result, 'icon-button-name'), ['button#ligature', 'button#glyph', 'button#decorative', 'a#arrow']);
});

test('field-name reports each unnamed field once, and no field that another rule reports', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(pathToFileURL(fixtures.find((f) => f.file === 'list-unnamed-fields.html').path).href);
    await page.addScriptTag({ path: AUDIT });
    const result = await page.evaluate(() => enterpriseAdminAudit({ pageType: 'list' }));
    assert.equal(result.metrics.applicable['field-name'], 8);
    assert.equal(result.violations.find((v) => v.rule === 'field-name').count, 6);
    assert.deepEqual(found(result, 'field-name'), ['select#status', 'button#owner', 'input#row-1', 'input#reorder', 'button#active']);
  } finally {
    await page.close();
  }
  const result = await auditHtml(`
    <input id="placeholder" placeholder="Search orders">
    <label for="empty"></label><input id="empty" placeholder="Search orders">
    <div role="combobox" aria-expanded="false"><input id="lookup" placeholder="Search customers"></div>
    <input id="bare"> <input id="file" type="file"> <textarea id="note"></textarea>
    <div id="amount" role="spinbutton" tabindex="0">5</div>
    <label><select id="only-options"><option>All statuses</option></select></label>
    <label>Every <input id="wrapped" type="number" value="5"> minutes</label>
    <span role="checkbox" tabindex="0" aria-checked="false">Accept</span>
    <input type="hidden"><input type="checkbox" hidden>`);
  assert.deepEqual(found(result, 'field-name'), ['input#bare', 'input#file', 'textarea#note', 'div#amount', 'select#only-options']);
  assert.deepEqual(found(result, 'placeholder-label'), ['input#placeholder', 'input#empty', 'input#lookup']);
  assert.deepEqual(found(result, 'icon-button-name'), []);
});

const TABLE_CSS = '<style>table{border-collapse:collapse;width:800px}td,th{height:40px;padding:0 12px;text-align:left}.num{text-align:right;font-variant-numeric:tabular-nums}</style>';

test('numeric-align: a cell belongs to the column it stands in, after rowspan, colspan and hidden cells', async () => {
  const result = await auditHtml(`<table>
    <thead>
      <tr><th id="region" rowspan="2">Region</th><th id="code" rowspan="2" hidden>Code</th><th id="product" rowspan="2">Product</th><th id="amount" colspan="2">Amount</th><th id="orders" rowspan="2">Orders</th></tr>
      <tr><th id="net" class="num">Net</th><th id="tax">Tax</th></tr>
    </thead>
    <tbody>
      <tr><td rowspan="3">North</td><td hidden>N1</td><td>Paper</td><td class="num">1,240.00</td><td class="num">99.20</td><td class="num">12</td></tr>
      <tr hidden><td>N2</td><td>Pens</td><td class="num">75.00</td><td class="num">6.00</td><td class="num">1</td></tr>
      <tr><td hidden>N3</td><td>Ink</td><td class="num">310.00</td><td class="num">24.80</td><td class="num">7</td></tr>
      <tr><td hidden>N4</td><td>Lamp</td><td class="num">96.00</td><td class="num">7.68</td><td class="num">3</td></tr>
    </tbody>
    <tbody>
      <tr><td rowspan="0">South</td><td hidden>S1</td><td>Paper</td><td class="num">980.00</td><td class="num">78.40</td><td class="num">9</td></tr>
      <tr><td hidden>S2</td><td>Ink</td><td class="num">205.00</td><td class="num">16.40</td><td class="num">4</td></tr>
    </tbody>
  </table>`, null, TABLE_CSS);
  assert.deepEqual(found(result, 'numeric-align'), ['th#tax', 'th#orders']);
  assert.deepEqual(result.metrics.numericCells, { total: 15, misaligned: 0, nonTabular: 0 });
});

test('numeric-align: totals are measured, labels, pagers and details across columns are not', async () => {
  const result = await auditHtml(`<table>
    <thead><tr><th>Item</th><th>Note</th><th class="num">Price</th><th class="num">Amount</th></tr></thead>
    <tbody>
      <tr><td colspan="4">1,000 series</td></tr>
      <tr><td colspan="4">12.5</td></tr>
      <tr><td>Paper</td><td>A4</td><td class="num">5.50</td><td class="num">220.00</td></tr>
      <tr><td></td><td colspan="3"><table><tbody><tr><td class="num">40.00</td></tr></tbody></table></td></tr>
      <tr><td>Ink</td><td>Black</td><td class="num">29.50</td><td class="num">177.00</td></tr>
      <tr><td colspan="3">Subtotal</td><td id="subtotal">397.00</td></tr>
    </tbody>
    <tfoot>
      <tr><td>Tax</td><td id="tax" colspan="3" class="num">32.75</td></tr>
      <tr><td>Total</td><td id="total" colspan="3">429.75</td></tr>
      <tr id="foot" style="height:90px"><td>Page</td><td colspan="3"><button type="button" style="border:0">2.5</button></td></tr>
    </tfoot>
  </table>`, null, TABLE_CSS);
  assert.deepEqual(found(result, 'numeric-align'), ['td#subtotal', 'td#total']);
  assert.deepEqual(found(result, 'tabular-nums'), ['td#subtotal', 'td#total']);
  assert.deepEqual(result.metrics.numericCells, { total: 8, misaligned: 2, nonTabular: 2 });
  assert.deepEqual(found(result, 'table-row-height'), [], 'the rows of <tfoot> are no records');
});

test('numeric-align: a count below a column of text is no total, unless the header is right-aligned', async () => {
  const result = await auditHtml(`<table>
    <thead><tr><th>Item</th><th>Shift</th><th class="num">Quantity</th></tr></thead>
    <tbody>
      <tr><td>Paper</td><td>Open</td><td class="num"><input aria-label="Quantity of paper" value="40"></td></tr>
      <tr><td>Ink</td><td>Off</td><td class="num"><input aria-label="Quantity of ink" value="6"></td></tr>
      <tr><td colspan="2">Subtotal</td><td id="subtotal">46</td></tr>
    </tbody>
    <tfoot><tr><td>Count</td><td>1</td><td id="total">46</td></tr></tfoot>
  </table>`, null, TABLE_CSS);
  assert.deepEqual(found(result, 'numeric-align'), ['td#subtotal', 'td#total']);
  assert.deepEqual(found(result, 'tabular-nums'), ['td#subtotal', 'td#total']);
  assert.deepEqual(result.metrics.numericCells, { total: 2, misaligned: 2, nonTabular: 2 });
});

test('numeric-align: a total below badges ends with their numbers or at the edge of its cell', async () => {
  const badge = (text) => `<td class="num"><span style="padding:2px 8px;background:#fee2e2">${text}</span></td>`;
  const result = await auditHtml(`<table>
    <thead><tr><th>Customer</th><th class="num">Overdue</th></tr></thead>
    <tbody><tr><td>Westbrook</td>${badge('93%')}</tr><tr><td>Tidewater</td>${badge('100%')}</tr><tr><td>Hill</td><td id="plain" class="num">95%</td></tr></tbody>
    <tfoot>
      <tr><td>Mean</td><td class="num">96%</td></tr>
      <tr><td>Median</td>${badge('95%')}</tr>
      <tr><td>Last year</td><td id="last" style="font-variant-numeric:tabular-nums">97%</td></tr>
    </tfoot>
  </table>`, null, TABLE_CSS);
  assert.deepEqual(found(result, 'numeric-align'), ['td#plain', 'td#last']);
});

test('numeric-align: the value of a select in a cell is no number of the table, a number beside a select is', async () => {
  const result = await auditHtml(`<table>
    <thead><tr><th>Item</th><th>VAT rate</th><th id="price">Price</th></tr></thead>
    <tbody>
      <tr><td>Paper</td><td><button role="combobox" aria-label="VAT rate of paper">19 %</button></td><td id="before">12.50 <button role="combobox" aria-label="Currency of paper">EUR</button></td></tr>
      <tr><td>Ink</td><td><span style="position:relative">7 %<input role="combobox" aria-label="VAT rate of ink" readonly style="position:absolute;inset:0;width:100%;opacity:0"></span></td><td id="after"><button aria-haspopup="listbox" aria-label="Currency of ink">EUR</button> 40.00</td></tr>
    </tbody>
  </table>`, null, TABLE_CSS);
  assert.deepEqual(found(result, 'numeric-align'), ['td#before', 'td#after', 'th#price']);
  assert.deepEqual(result.metrics.numericCells, { total: 2, misaligned: 2, nonTabular: 2 });
});

test('numeric-align: numbers in padded block links are compared with the edge they share', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(pathToFileURL(fixtures.find((f) => f.file === 'list-block-links-misaligned.html').path).href);
    await page.addScriptTag({ path: AUDIT });
    const result = await page.evaluate(() => enterpriseAdminAudit({ pageType: 'list' }));
    // Three left-aligned totals and their header, the number that ends short of the others, and the header at the left.
    assert.equal(result.violations.find((v) => v.rule === 'numeric-align').count, 6);
    assert.deepEqual(found(result, 'numeric-align').slice(0, 4), ['td#left-1', 'td#left-2', 'td#short', 'td#left-3']);
    assert.deepEqual(result.metrics.numericCells, { total: 9, misaligned: 4, nonTabular: 0 });
  } finally {
    await page.close();
  }
});

test('target-size: the 24px circle of a small target meets no other target and no circle of another small one', async () => {
  // Each target is [left, top, width, height] in px.
  const cases = [
    ['16px buttons 4px apart', [[0, 0, 16, 16], [20, 0, 16, 16], [40, 0, 16, 16]], 3],
    ['16px buttons 7px apart', [[0, 0, 16, 16], [23, 0, 16, 16]], 2],
    ['16px buttons 8px apart', [[0, 0, 16, 16], [24, 0, 16, 16]], 0],
    ['two low links 6px apart, one above the other', [[0, 0, 100, 17], [0, 23, 100, 17]], 2],
    ['two low links 4px apart in a row, whose centres are far apart', [[0, 0, 100, 17], [104, 0, 100, 17]], 0],
    ['a 16px button 3px from a 32px one, which has no circle', [[0, 8, 16, 16], [19, 0, 32, 32]], 1],
    ['a 16px button 4px from a 32px one', [[0, 8, 16, 16], [20, 0, 32, 32]], 0],
    ['a 32px button at the corner of the square, outside the circle', [[0, 0, 16, 16], [18, 18, 32, 32]], 0],
    ['a 32px button at the corner, inside the circle', [[0, 0, 16, 16], [16, 16, 32, 32]], 1],
  ];
  for (const [name, boxes, expected] of cases) {
    const buttons = boxes.map(([left, top, width, height], i) => `<button aria-label="Move row ${i + 1}" style="position:absolute;box-sizing:border-box;padding:0;left:${left}px;top:${top}px;width:${width}px;height:${height}px"></button>`);
    const result = await auditHtml(`<div style="position:relative;height:100px">${buttons.join('')}</div>`);
    assert.equal(result.metrics.smallTargets, expected, name);
  }
});

test('table-row-height measures rows that hold a record', async () => {
  const table = (rows, columns = 3) => auditHtml(`<table><thead><tr>${'<th>Name</th>'.repeat(columns)}</tr></thead><tbody>${rows}</tbody></table>`, 'list', '<style>table { border-collapse: collapse; width: 600px } td, th { padding: 0 }</style>');
  const tall = (cells) => `<tr>${cells.map((c) => `<td style="height:60px">${c}</td>`).join('')}</tr>`;
  const count = (result) => result.violations.find((v) => v.rule === 'table-row-height')?.count || 0;
  assert.equal(count(await table(tall(['DH-1043', 'Minh Phat', '04/11/2026']))), 1, 'a one-line record of 60px');
  assert.equal(count(await table(tall(['<input aria-label="Name">', '', '']))), 1, 'a record being edited');
  assert.equal(count(await table(tall(['DH-1043']), 1)), 1, 'a record in a table of one column');
  assert.equal(count(await table(`<tr><td rowspan="2" style="height:120px">North</td><td>DH-1</td></tr><tr><td style="height:60px">DH-2</td></tr>`, 2)), 2, 'a record beside a cell that spans rows');
  assert.equal(count(await table(tall(['', '', '']))), 0, 'an empty row');
  assert.equal(count(await table('<tr><td colspan="3" style="height:60px">No orders yet</td></tr>')), 0, 'one cell across the table');
});

test('text-contrast on a page without a background uses the colour the browser paints', async () => {
  const text = (scheme) => auditHtml('<h1>Orders</h1><p id="dark" style="color: #525252">Newest first</p><p id="light" style="color: #a3a3a3">Newest first</p>', 'list', `<style>:root { color-scheme: ${scheme} }</style>`);
  assert.deepEqual(found(await text('dark'), 'text-contrast'), ['p#dark']);
  assert.deepEqual(found(await text('light'), 'text-contrast'), ['p#light']);
});

test('text-contrast compares text with the box behind it, whichever element that is', async () => {
  const box = (style, content = '') => `<div style="${style}">${content}</div>`;
  const text = (style) => `<p id="text" style="margin:0;${style}">340 of 340 rows imported</p>`;
  const track = (content, style = '') => box(`position:relative;height:20px;width:400px;background:#e2e8f0;${style}`, content);
  const blue = 'height:20px;background:#1d4ed8;';
  const cover = 'position:absolute;inset:0;';
  const [white, dark] = ['color:#fff;', 'color:#0f172a;'];
  const cases = [
    // [name, HTML, what is expected of the text]
    ['white text on a full bar', track(box(cover + blue) + text(cover + white)), 'pass'],
    ['dark text on a full bar', track(box(cover + blue) + text(cover + dark)), 'fail'],
    ['a fill in the flow under positioned text', track(box(blue) + text(cover + dark)), 'fail'],
    ['a fill behind the text by z-index', track(text(dark) + box(cover + blue + 'z-index:-1'), 'z-index:0'), 'fail'],
    ['a fill below the background of the track', track(text(dark) + box(cover + blue + 'z-index:-1')), 'pass'],
    ['a layer above the text', track(text(cover + dark) + box(cover + blue)), 'pass'],
    ['a layer above text in the flow', track(box(cover + blue) + text(dark)), 'pass'],
    ['z-index inside a stacking context stays there', track(box('position:relative;z-index:1', box(cover + blue + 'z-index:9')) + text(cover + dark + 'z-index:2')), 'fail'],
    ['a fill that reaches a part of the text', track(box(cover + blue + 'width:80px') + text(cover + white)), 'unknown'],
    ['a fill that ends before the text', track(box(cover + blue + 'width:80px') + text(cover + 'left:100px;' + dark)), 'pass'],
    ['a fill moved out of a track that hides it', track(box(cover + blue + 'transform:translateX(-100%)') + text(cover + dark), 'overflow:hidden'), 'pass'],
    ['a fill with a gradient', track(box(cover + 'background:linear-gradient(#1d4ed8, #1e40af)') + text(cover + white)), 'unknown'],
    ['a fill you can see through', track(box(cover + blue + 'opacity:.1') + text(cover + dark)), 'pass'],
    ['text with a background of its own', track(box(cover + blue) + text(cover + dark + 'background:#fff')), 'pass'],
    ['a fill and text in one grid cell', track(box('grid-area:1/1;' + blue) + text('grid-area:1/1;' + dark), 'display:grid'), 'fail'],
    ['a line whose box reaches into the block above', box(blue) + text(dark + 'line-height:10px'), 'pass'],
    ['two fills, the upper one counts', track(box(cover + 'background:#fff') + box(cover + blue) + text(cover + dark)), 'fail'],
  ];
  for (const [name, html, expected] of cases) {
    const result = await auditHtml(html);
    const got = result.metrics.contrast.unknown ? 'unknown' : found(result, 'text-contrast').length ? 'fail' : 'pass';
    assert.equal(got, expected, name);
  }
});

test('single-primary-action looks past a Back link to the actions beside the title', async () => {
  const title = '<div class="title"><a href="/">Volver</a><h1>Order</h1></div>';
  const buttons = '<div><button>Approve</button><button>Save</button></div>';
  const css = '<style>.row, .title { display: flex; align-items: center } h1 { margin: 0 } button { color: white; background: #1d4ed8 }</style>';
  const audit = (html) => auditHtml(html, 'detail', css);
  const beside = await audit(`<div class="row">${title}${buttons}</div>`);
  assert.match(beside.metrics.pageHeader, /div\.row$/);
  assert.equal(beside.metrics.headerPrimaryActions, 2);
  const below = await audit(`<div>${title}${buttons}</div>`);
  assert.match(below.metrics.pageHeader, /div\.title/);
  assert.equal(below.metrics.headerPrimaryActions, 0);
  const explicit = await audit(`<div class="row"><div data-page-header>${title}</div>${buttons}</div>`);
  assert.equal(explicit.metrics.headerPrimaryActions, 0);
});

test('the Back link fallback keeps the height and depth limits on the header', async () => {
  const audit = (height, wrappers) => auditHtml(
    `<div class="row" style="display:flex;align-items:center;height:${height}px">${'<div>'.repeat(wrappers)}<div class="title"><a href="/">Back</a><h1 style="display:inline">Order</h1></div>${'</div>'.repeat(wrappers)}<button>Save</button></div>`,
    'detail');
  assert.match((await audit(240, 2)).metrics.pageHeader, /div\.row$/);
  assert.match((await audit(241, 2)).metrics.pageHeader, /div\.title/);
  assert.match((await audit(240, 3)).metrics.pageHeader, /div\.title/);
});

test('single-primary-action counts filled actions, not selected segments', async () => {
  const header = (buttons) => auditHtml(`<div><h1>Overview</h1>${buttons}</div>`, 'dashboard', '<style>.on { background: #1d4ed8; color: #fff }</style>');
  const range = '<button aria-pressed="false">Today</button><button class="on" aria-pressed="true">7 days</button>';
  assert.deepEqual(found(await header(`${range}<button class="on">Create report</button>`), 'single-primary-action'), []);
  assert.deepEqual(found(await header(`${range}<button class="on">Create report</button><button id="second" class="on">Export</button>`), 'single-primary-action'), ['button#second']);
});

test('surface-shadow: both cards in a fixed app shell are reported', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(pathToFileURL(fixtures.find((f) => f.file === 'shell-card-shadow.html').path).href);
    await page.addScriptTag({ path: AUDIT });
    assert.deepEqual(found(await page.evaluate(() => enterpriseAdminAudit({ pageType: 'detail' })), 'surface-shadow'), ['div#side', 'section#card']);
  } finally {
    await page.close();
  }
});

for (const type of ['list', 'detail', 'form']) {
  test(`shipped ${type} template: a toast on screen changes nothing in the result`, async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await page.route((url) => url.protocol !== 'file:', (route) => route.abort());
      await page.goto(pathToFileURL(fileURLToPath(new URL(`../skills/enterprise-admin-ui/assets/templates/${type}.html`, import.meta.url))).href);
      await page.addScriptTag({ path: AUDIT });
      const audit = () => page.evaluate((t) => enterpriseAdminAudit({ pageType: t }).violations.map((v) => v.rule), type);
      const before = await audit();
      const height = await page.evaluate(() => {
        document.getElementById('toast').innerHTML = '<div class="rounded-md border border-slate-200 bg-white px-4 py-3 shadow-md">Order DH-1043 deleted</div>';
        return document.getElementById('toast').offsetHeight;
      });
      assert.ok(height >= 40, 'the toast shows');
      assert.deepEqual(await audit(), before);
    } finally {
      await page.close();
    }
  });
}

test('input-type asks for email or tel only where the field holds one', async () => {
  const result = await auditHtml(`
    <label for="a">Email</label><input id="a">
    <label>Work email <input id="b" type="text"> <small>We send the invoice here</small></label>
    <label for="c">Contact phone</label><input id="c" type="text">
    <label for="d">Số điện thoại</label><input id="d" type="text">
    <label for="e">Contact</label><input id="e" name="contact_email">
    <label for="f">Email subject</label><input id="f" name="email">
    <label for="g">Email or phone</label><input id="g" name="login">
    <label for="h">Email</label><input id="h" type="email">`, 'form');
  assert.deepEqual(found(result, 'input-type'), ['input#a', 'input#b', 'input#c', 'input#d', 'input#e']);
  assert.equal(result.metrics.applicable['input-type'], 6);
});

// A custom element with this HTML in its shadow root.
const component = (name, html, mode = 'open') => `<script>customElements.define('${name}', class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: '${mode}' }).innerHTML = ${JSON.stringify(html).replaceAll('</', '<\\/')}; } })</script>`;

test('open shadow roots: the text, controls and fields in them are measured, and a selector names the host', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(pathToFileURL(fixtures.find((f) => f.file === 'web-components.html').path).href);
    await page.addScriptTag({ path: AUDIT });
    const result = await page.evaluate(() => enterpriseAdminAudit({ pageType: 'detail' }));
    const selector = (rule) => result.violations.find((v) => v.rule === rule).examples.map((e) => e.selector);
    assert.deepEqual(selector('text-contrast'), ['body > order-page >>> main > p.pale:nth-of-type(2)']);
    assert.deepEqual(selector('icon-button-name'), ['body > order-page >>> main > icon-button >>> button']);
    assert.deepEqual(result.metrics.notAudited, []);
  } finally {
    await page.close();
  }
});

test('open shadow roots: a slotted text is judged on the box of its slot, and what no slot takes is not judged', async () => {
  const result = await auditHtml(
    '<p>Ready to review the orders of this week.</p><ui-chip><span id="dark">Overdue</span></ui-chip><ui-chip id="plain">Late</ui-chip><ui-empty><span id="unslotted" style="color:#eee">Hidden</span></ui-empty>',
    null, component('ui-chip', '<div style="background:#1e293b;padding:8px"><slot></slot></div>') + component('ui-empty', '<p>No orders match these filters.</p>'));
  assert.deepEqual(found(result, 'text-contrast'), ['span#dark', 'slot']);
});

test('open shadow roots: fields, small targets and misaligned numbers in them are reported', async () => {
  const result = await auditHtml('<p>Ready to review the orders of this week.</p><ui-filter></ui-filter><ui-tools></ui-tools><ui-lines></ui-lines>', null,
    component('ui-filter', '<style>input{height:32px}</style><input id="bare"><div id="l">Customer</div><input id="named" aria-labelledby="l"><label>Region <input id="wrapped"></label>') +
    component('ui-tools', '<style>button{width:16px;height:16px;padding:0;border:0}</style><button id="a" aria-label="Edit"></button><button id="b" aria-label="Copy"></button>') +
    component('ui-lines', '<style>td,th{height:40px;width:200px;text-align:left;font-variant-numeric:tabular-nums}</style><table><thead><tr><th>Product</th><th>Amount</th></tr></thead><tbody><tr><td>Paper</td><td id="n1">1,250.00</td></tr><tr><td>Ink</td><td id="n2">82.50</td></tr></tbody></table>'));
  assert.deepEqual(found(result, 'field-name'), ['ui-filter >>> input#bare']);
  assert.deepEqual(found(result, 'target-size'), ['button#a', 'button#b'].map((s) => 'ui-tools >>> ' + s));
  assert.deepEqual(found(result, 'numeric-align'), ['ui-lines >>> td#n1', 'ui-lines >>> td#n2', 'th:nth-of-type(2)']);
});

test('notAudited lists each visible iframe over 200×200px with its address, also in a shadow root', async () => {
  const frame = (id, width, height, more = '') => `<iframe id="${id}" ${more} style="width:${width}px;height:${height}px;border:0;display:block"></iframe>`;
  const result = await auditHtml(
    '<p>Ready to review the orders of this week.</p>' +
      frame('at', 200, 300) + frame('low', 300, 200) + frame('over', 201, 201, 'src="about:blank#orders"') + frame('inline', 400, 300, 'srcdoc="<p style=font-size:9px>Orders</p>"') +
      frame('gone', 400, 300, 'hidden') + `<div style="visibility:hidden">${frame('unseen', 400, 300)}</div><ui-portal></ui-portal>`,
    null, '<style>[hidden]{display:none!important}</style>' + component('ui-portal', frame('inner', 640, 480, 'src="data:text/html,<p>Invoices</p>"')));
  assert.deepEqual(result.metrics.notAudited.map(({ selector, width, height, reason }) => [selector.split(/ > (?!>)|>>> /).pop(), width, height, reason]), [
    ['iframe#over', 201, 201, 'iframe'],
    ['iframe#inline', 400, 300, 'iframe'],
    ['iframe#inner', 640, 480, 'iframe'],
  ]);
  assert.equal(result.metrics.notAudited[0].url, 'about:blank#orders');
  assert.equal(result.score, 100, 'the score does not change');
  assert.match(result.summary, /^! Not audited: .*iframe#over.*about:blank#orders/m);
});

test('notAudited lists a large component in which nothing can be read, as with a closed shadow root', async () => {
  const size = 'style="display:block;width:400px;height:300px"';
  const result = await auditHtml(
    `<p>Ready to review the orders of this week.</p><ui-closed id="closed" ${size}></ui-closed><ui-closed id="small" style="display:block;width:400px;height:40px"></ui-closed>` +
      `<ui-open id="open" ${size}></ui-open><ui-light id="light" ${size}>Orders of this week</ui-light><ui-later id="undefined" ${size}></ui-later>`,
    null, component('ui-closed', '<p style="font-size:9px">Orders</p>', 'closed') + component('ui-open', '<p>Orders of this week</p>') + "<script>customElements.define('ui-light', class extends HTMLElement {})</script>");
  assert.deepEqual(result.metrics.notAudited.map((n) => [n.selector, n.reason, 'url' in n]), [['ui-closed#closed', 'closed shadow root', false]]);
  assert.match(result.summary, /^! Not audited: .*ui-closed#closed/m);
});

test('the sample report in docs/audit.md is what the audit says about that page', async () => {
  const doc = readFileSync(fileURLToPath(new URL('../docs/audit.md', import.meta.url)), 'utf8').replace(/\r\n?/g, '\n');
  const [, name, sample] = doc.match(/```text\n\$ node \S+audit-cli\.mjs \S+ --type form\n(\S+)  \(pageType: form\)\n([\s\S]*?)\n```/);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(new URL(`../${name}`, import.meta.url).href);
    await page.addScriptTag({ path: AUDIT });
    const result = await page.evaluate(() => enterpriseAdminAudit({ pageType: 'form' }));
    // The docs show the CLI's report, not only audit.js's summary (the CLI includes the measured viewport).
    assert.equal(formatText([{ target: name, result }], 'form'), `${name}  (pageType: form)\n${sample}`);
  } finally {
    await page.close();
  }
});
