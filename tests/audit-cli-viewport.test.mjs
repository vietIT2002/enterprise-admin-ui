// Exercise the same headless browser command used by the audit and by its CI action.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { html, run } from './helpers/audit-cli.mjs';

const readable = '<h1>Customers</h1><p>Find the current customer’s last order and choose a new delivery address.</p>';
const responsive = html(readable, '@media(max-width:767px){p{font-size:9px;color:#cbd5e1}}');
// Wide tables remain subject to density, numeric/alignment/height and accessibility checks. Only the table
// placement rule should be skipped when the rows grow and the page header wraps.
const density = html('<h1>Orders</h1><div style="height:1000px"></div><table><thead><tr><th>Product</th><th>Customer</th></tr></thead><tbody><tr><td>Paper<br>Office</td><td>Lan</td></tr><tr><td>Ink<br>Studio</td><td>Minh</td></tr></tbody></table>',
  'table{border-collapse:collapse}td,th{height:40px;line-height:20px;text-align:left;padding:0 8px}');
const states = html('<h1>Orders</h1><div id="slot"></div><script>const state = new URLSearchParams(location.search).get("state"); if(innerWidth===390 && state==="empty") slot.innerHTML="<p>No orders</p><button>Add order</button>"; else if(innerWidth===390 && state==="error") slot.innerHTML="<p role=alert>Could not load orders</p><button>Retry</button>"; else if(innerWidth===390 && state==="loading") slot.innerHTML="<div aria-busy=true>Loading orders</div>"; else slot.innerHTML="<table><tbody><tr><td>Paper</td><td>Lan</td></tr></tbody></table>";</script>',
  'button{font:inherit;height:32px}td{height:40px;padding:0 8px}');
const checks = html('<h1>Orders</h1><div id="slot"></div><script>if(innerWidth===390){slot.innerHTML="<label>Search <input id=search type=search></label><span id=count>1 order</span><table><tbody id=rows><tr><td>Paper</td><td>Lan</td></tr></tbody></table><p id=notice hidden>No results</p><button>Export (1)</button><div role=status></div>";search.addEventListener("input",()=>{rows.replaceChildren(); count.textContent="0 orders"; notice.hidden=false;});}else{slot.innerHTML="<p>Desktop version</p>";}</script>',
  'button,input{font:inherit;height:32px}td{height:40px;padding:0 8px}');

const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const page = { '/responsive': responsive, '/density': density, '/states': states, '/checks': checks }[path];
  res.writeHead(page ? 200 : 404, { 'Content-Type': 'text/html' });
  res.end(page || '');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
test.after(() => new Promise((resolve) => server.close(resolve)));
const base = 'http://127.0.0.1:' + server.address().port;
const resultFor = async (url, options = []) => {
  const receipt = await run([base + url, '--json', ...options]);
  assert.ok(receipt.stdout, receipt.output);
  const [page] = JSON.parse(receipt.stdout);
  assert.equal(page.error, null, receipt.output);
  return { page, receipt };
};

test('a phone width actually activates the small-screen CSS; default stays 1440×900', async () => {
  const desktop = await resultFor('/responsive');
  assert.equal(desktop.receipt.code, 0, desktop.receipt.output);
  assert.deepEqual(desktop.page.result.viewport, { width: 1440, height: 900 });
  assert.deepEqual(desktop.page.result.violations, []);
  const phone = await resultFor('/responsive', ['--viewport', '390x844']);
  assert.equal(phone.receipt.code, 1, phone.receipt.output);
  assert.deepEqual(phone.page.result.viewport, { width: 390, height: 844 });
  const rules = phone.page.result.violations.map((v) => v.rule);
  assert.ok(rules.includes('font-size-base'), phone.page.result.summary);
  assert.ok(rules.includes('text-contrast'), phone.page.result.summary);
});

test('only desktop table placement is skipped below 1024; every report names it once', async () => {
  const skipped = ['table-above-fold'];
  const desktop = await resultFor('/density', ['--type', 'list', '--viewport', '1024x900']);
  assert.deepEqual(desktop.page.result.skippedRules, []);
  for (const rule of ['table-row-two-line', ...skipped]) assert.ok(desktop.page.result.violations.some((v) => v.rule === rule), desktop.page.result.summary);
  const tablet = await resultFor('/density', ['--type', 'list', '--viewport', '800x700']);
  assert.deepEqual(tablet.page.result.viewport, { width: 800, height: 700 });
  assert.deepEqual(tablet.page.result.skippedRules, skipped);
  for (const rule of skipped) {
    assert.equal(tablet.page.result.metrics.applicable[rule], 0);
    assert.ok(!tablet.page.result.violations.some((v) => v.rule === rule));
  }
  assert.ok(tablet.page.result.metrics.applicable['table-row-height'] > 0, 'row height still measured');
  assert.equal(tablet.page.result.metrics.applicable['table-row-two-line'], 2);
  assert.ok(tablet.page.result.violations.some((v) => v.rule === 'table-row-two-line'), tablet.page.result.summary);
  const justBelow = await resultFor('/density', ['--type', 'list', '--viewport', '1023x900']);
  assert.deepEqual(justBelow.page.result.skippedRules, skipped);
  for (const format of ['text', 'markdown', 'github']) {
    const report = await run([base + '/density', '--type', 'list', '--viewport', '320x180', '--format', format]);
    assert.match(report.stdout, /320×180/, report.output);
    assert.deepEqual(report.stdout.match(/Skipped desktop-density rules: [^\n]+/g), ['Skipped desktop-density rules: table-above-fold'], report.output);
  }
});

test('--states and --checks use the same view as the audit, on their own tabs', async () => {
  const states = await resultFor('/states', ['--viewport', '390x844', '--states', '--type', 'list']);
  assert.deepEqual(states.page.states.map(({ state, ok }) => [state, ok]), [['empty', true], ['error', true], ['loading', true]], states.receipt.output);
  const checks = await resultFor('/checks', ['--viewport', '390x844', '--checks', '--require', 'search,export', '--type', 'list']);
  for (const name of ['search', 'export']) assert.equal(checks.page.checks.find((c) => c.check === name).status, 'pass', checks.receipt.output);
});
