// Shared by the tests/audit-cli*.test.mjs files: runs scripts/audit-cli.mjs as a child process, as an agent would run it,
// and serves the pages those tests audit. The tests are split over several files so that they run side by side.
// The browser is Playwright's Chromium when it is installed (CI), else whatever the CLI finds on the machine.
import { after, before } from 'node:test';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ROOT } from '../../tools/build-adapters.mjs';
import { FIXTURES } from '../fixture-pages.mjs';

export const CLI = join(ROOT, 'skills/enterprise-admin-ui/scripts/audit-cli.mjs');
export const CLEAN = join(FIXTURES, 'list-clean.html');
export const ENV = { ...process.env };
try {
  if (existsSync(chromium.executablePath())) ENV.CHROME_PATH = chromium.executablePath();
} catch {
  // Playwright's Chromium is not installed: the CLI looks for a browser itself.
}

export const POSIX = process.platform !== 'win32';
export const FAKE_BROWSER = join(ROOT, 'tests/helpers/fake-browser.mjs');
// Each test that looks at the temp profiles gives its CLI child a temp folder of its own, so a profile that another test
// file's browser run leaves in the shared temp folder (node --test runs files in parallel) is never seen here.
export const profilesIn = (dir) => readdirSync(dir).filter((name) => name.startsWith('eaui-audit-'));
export const ownTmp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'eaui-own-tmp-'));
  return { dir, env: { TEMP: dir, TMP: dir, TMPDIR: dir } };
};

// The CLI gives each page, state and check --timeout seconds (90 by default) and prints only when it is done. A run
// with --states or --checks opens several tabs, so it gets 30 s per step here and 180 s in all. Then a stalled step
// reports itself ("did not finish within 30 s") before this kills the run, and the test shows which one it was.
const STEP_TIMEOUT = ['--timeout', '30'];

export function run(args, { cwd = ROOT, timeout = 180000, cli = CLI, env = {} } = {}) {
  const steps = (args.includes('--states') || args.includes('--checks')) && !args.includes('--timeout');
  const argv = steps ? [...args, ...STEP_TIMEOUT] : args;
  const started = Date.now();
  return new Promise((resolve) => {
    execFile(process.execPath, [cli, ...argv], { cwd, env: { ...ENV, ...env }, timeout, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => {
      const ms = Date.now() - started;
      const killed = Boolean(err && err.killed);
      const note = killed ? `[killed after ${ms} ms with no answer]\n` : '';
      resolve({ code: err ? err.code : 0, killed, stdout, stderr, output: note + stdout + stderr, ms });
    });
  });
}

const BASE_STYLE = `[hidden]{display:none!important} html{font:14px/20px system-ui,sans-serif;color:#0f172a;background:#fff} body{margin:0} main{padding:16px 24px} h1{font-size:20px;line-height:28px;font-weight:600;margin:0 0 16px}`;
// shell: what stands outside <main>, such as the app's header.
export const html = (body, style = '', shell = '') => `<!doctype html><html lang="vi-VN"><head><meta charset="utf-8"><title>t</title><style>${BASE_STYLE}${style}</style></head><body>${shell}<main>${body}</main></body></html>`;

// A small page with a head of its own, for the tests of stylesheets.
const withHead = (head, body = '<h1>Orders</h1><p>48 orders</p>') => html(body).replace('</head>', `${head}</head>`);

function statePage(withStates) {
  const rows = ['Công ty Minh Phát', 'Cửa hàng An Bình', 'Nhà thuốc Hoà Hảo']
    .map((name, i) => `<tr><td><a href="#DH-104${i}">DH-104${i}</a></td><td>${name}</td><td>0${i + 2}/11/2026</td></tr>`)
    .join('');
  const table = `<table><thead><tr><th>Mã đơn</th><th>Khách hàng</th><th>Ngày đặt</th></tr></thead><tbody>${rows}</tbody></table>`;
  const states = withStates
    ? `var state = new URLSearchParams(location.search).get('state');
       if (state === 'loading') slot.innerHTML = '<div aria-busy="true"><div style="height:40px;background:#f1f5f9"></div><div style="height:40px;background:#f1f5f9"></div></div>';
       else if (state === 'empty') slot.innerHTML = '<p>Chưa có đơn hàng nào.</p><button type="button">Tạo đơn hàng</button>';
       else if (state === 'error') slot.innerHTML = '<div role="alert">Không tải được danh sách đơn hàng.</div><button type="button">Thử lại</button>';
       else slot.innerHTML = ${JSON.stringify(table)};`
    : `slot.innerHTML = ${JSON.stringify(table)};`;
  return html(
    `<h1>Đơn hàng</h1><button type="button">Tạo đơn hàng</button><div id="slot"></div><script>var slot = document.getElementById('slot'); ${states}</script>`,
    'button{font:inherit;height:32px;padding:0 12px} table{border-collapse:collapse;margin-top:12px} th,td{height:40px;padding:0 12px;text-align:left;white-space:nowrap} a{color:#1d4ed8}'
  );
}

// A detail page: label–value fields (a row header and one value, as SKILL.md asks) and a list of order lines that
// follows ?state=. The fields stay in every state; only the lines empty, load or fail. rowHeaders: the lines' first
// column is a row header too, so a data row with a row header still counts as a data row.
function detailStatePage({ rowHeaders = false, ignoreState = false } = {}) {
  const fields = [['Customer', 'Minh Phat'], ['Channel', 'Online'], ['Payment terms', 'Net 30']]
    .map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`)
    .join('');
  const cell = rowHeaders ? 'th scope="row"' : 'td';
  const lines = `<table><thead><tr><th>Product</th><th>Qty</th><th>Amount</th></tr></thead><tbody><tr><${cell}>Paper A4</${cell.split(' ')[0]}><td>10</td><td>650.000</td></tr><tr><${cell}>Ink</${cell.split(' ')[0]}><td>2</td><td>480.000</td></tr></tbody></table>`;
  return html(
    `<h1>Order SO-1043</h1><table><tbody>${fields}</tbody></table><h2>Lines</h2><div id="slot"></div>
<script>var slot = document.getElementById('slot'); var state = ${ignoreState ? 'null' : "new URLSearchParams(location.search).get('state')"};
if (state === 'loading') slot.innerHTML = '<div aria-busy="true"><div style="height:40px;background:#f1f5f9"></div></div>';
else if (state === 'empty') slot.innerHTML = '<p>No lines yet.</p><button type="button">Add line</button>';
else if (state === 'error') slot.innerHTML = '<div role="alert">Lines could not be loaded.</div><button type="button">Retry</button>';
else slot.innerHTML = ${JSON.stringify(lines)};</script>`,
    'button{font:inherit;height:32px;padding:0 12px} table{border-collapse:collapse;margin-top:12px} th,td{height:40px;padding:0 12px;text-align:left;white-space:nowrap}'
  );
}

// A list page that does what --checks looks for, with no special markup: a search that empties the table, says so and
// updates "3 orders"; Export with its count; print CSS that hides the shell; Delete that opens a dialog; a status
// region. Each option breaks one part. native: Delete asks with the browser's confirm() instead of a dialog. api: a
// delete also sends DELETE /api/orders/<id> to the test server, which records it in `mutations`. beacon: it also
// sends GET /api/beacon?delete=<id>, which --disposable does not block; the server records it in `beacons`. shell: what
// stands before <main>, such as the app's header; bar: what follows the search box, before the table. search: how the
// search is applied: on input; on input, once the server has answered after 9 s (slow); on Enter, by a key handler (key),
// a form (form) or a GET form that loads the page again (get); not at all (none); the same with a form whose first button
// deletes (unsafe); or on input in the app's header.
function checksPage({ count = true, exportCount = true, confirmDelete = true, native = false, printCss = true, live = true, noResults = true, api = false, beacon = false, shell = '', bar = '', search = 'input' } = {}) {
  const field = '<input type="search" id="q" name="q" aria-label="Search orders">';
  const box = {
    form: `<form onsubmit="event.preventDefault(); find(this.q.value)">${field}<button>Search</button></form>`,
    get: `<form method="get">${field}<button><svg width="16" height="16"></svg></button></form>`,
    unsafe: `<form onsubmit="event.preventDefault()">${field}<button onclick="fetch('/api/beacon?delete=all')">Delete selected</button></form>`,
    header: '',
  }[search] ?? field;
  const apply = {
    input: "q.addEventListener('input', function () { find(q.value); });",
    header: "q.addEventListener('input', function () { find(q.value); });",
    slow: "q.addEventListener('input', function () { fetch('/slow-search').then(function () { find(q.value); }); });",
    key: "q.addEventListener('keydown', function (e) { if (e.key === 'Enter') find(q.value); });",
    get: "find(new URLSearchParams(location.search).get('q') || '');",
  }[search] ?? '';
  const data = JSON.stringify([{ id: 'SO-1', c: 'Minh Phat' }, { id: 'SO-2', c: 'Hoa Binh' }, { id: 'SO-3', c: 'An Khang' }]);
  const send = (api ? "fetch('/api/orders/' + id, { method: 'DELETE' });" : '') + (beacon ? "fetch('/api/beacon?delete=' + id);" : '');
  const onDelete = native
    ? `if (confirm('Delete order ' + id + '?')) { ${send} b.closest('tr').remove(); }`
    : confirmDelete
      ? "pending = id; document.getElementById('dlg').hidden = false; document.getElementById('cancel').focus();"
      : `${send} b.closest('tr').remove();`;
  return html(
    `<nav aria-label="Order views"><a href="#all">All orders</a></nav>
<h1>Orders</h1>
<button type="button">Print</button>
<button type="button">${exportCount ? 'Export <span id="ec">3</span> orders' : 'Export'}</button>
${box}
${bar}
${count ? '<p><span id="n">3</span> orders</p>' : ''}
<table><thead><tr><th>Order</th><th>Customer</th><th>Actions</th></tr></thead><tbody id="rows"></tbody></table>
<div id="none" hidden>${noResults ? '<p>No orders match this search</p><button type="button" id="clear">Clear search</button>' : ''}</div>
${live ? '<div role="status" id="live"></div>' : ''}
<div role="alertdialog" aria-modal="true" aria-labelledby="dt" id="dlg" hidden><h2 id="dt">Delete order?</h2><button type="button" id="cancel">Cancel</button><button type="button" id="really">Delete order</button></div>
<script>
var data = ${data};
var pending = null;
document.getElementById('really').addEventListener('click', function () { var id = pending; ${send} document.getElementById('dlg').hidden = true; });
function render(list) {
  document.getElementById('rows').innerHTML = list.map(function (r) { return '<tr><td>' + r.id + '</td><td>' + r.c + '</td><td><button type="button" class="del" data-id="' + r.id + '">Delete</button></td></tr>'; }).join('');
  if (document.getElementById('n')) document.getElementById('n').textContent = list.length;
  if (document.getElementById('ec')) document.getElementById('ec').textContent = list.length;
  document.getElementById('none').hidden = list.length > 0;
  document.querySelectorAll('.del').forEach(function (b) { b.addEventListener('click', function () { var id = b.getAttribute('data-id'); ${onDelete} }); });
}
render(data);
var q = document.getElementById('q');
function find(text) { render(data.filter(function (r) { return (r.id + r.c).toLowerCase().indexOf(text.toLowerCase()) >= 0; })); }
${apply}
</script>`,
    `${printCss ? '@media print { nav, button, input { display: none !important } }' : ''} button,input{font:inherit;height:32px;padding:0 12px} table{border-collapse:collapse;margin-top:12px} th,td{height:40px;padding:0 12px;text-align:left;white-space:nowrap}`,
    search === 'header' ? `<header>${field}</header>` : shell
  );
}

const PAGES = {
  '/detail-states': () => detailStatePage(),
  '/detail-stateless-row-headers': () => detailStatePage({ rowHeaders: true, ignoreState: true }),
  '/checks': () => checksPage(),
  '/checks-no-count': () => checksPage({ count: false }),
  '/checks-no-message': () => checksPage({ noResults: false }),
  '/checks-export': () => checksPage({ exportCount: false }),
  '/checks-print': () => checksPage({ printCss: false }),
  '/checks-no-confirm': () => checksPage({ confirmDelete: false }),
  '/checks-native': () => checksPage({ native: true }),
  '/checks-no-live': () => checksPage({ live: false }),
  // The same pages backed by the test server's /api: Delete at once, after a dialog, or after the browser's confirm().
  '/checks-api-now': () => checksPage({ confirmDelete: false, api: true }),
  '/checks-api-beacon': () => checksPage({ confirmDelete: false, api: true, beacon: true }),
  '/checks-api-dialog': () => checksPage({ api: true }),
  '/checks-api-native': () => checksPage({ native: true, api: true }),
  // Nothing to search, export, print or delete: those checks are not verified. A status region is still needed.
  '/checks-settings': () => html('<h1>Clinic settings</h1><form><label>Clinic name <input value="An Khang"></label></form><div role="status"></div>'),
  // The same page with an audit-clean title, for tests of the exit code.
  '/checks-settings-clean': () => html('<h1>Clinic settings</h1><form><label>Clinic name <input value="An Khang"></label></form><div role="status"></div>', 'h1{font-size:14px}'),
  // Removing a form line or a filter chip is undone in place and needs no confirmation.
  '/checks-remove-line': () =>
    html('<h1>New order</h1><button type="button" aria-label="Remove line 1" onclick="this.remove()">×</button><button type="button" onclick="this.remove()">Remove filter: Online</button><div role="status"></div>'),
  // The search of each list: on Enter, never, in a form whose first button deletes, and beside or in the app's header.
  '/checks-enter-key': () => checksPage({ search: 'key' }),
  '/checks-enter-form': () => checksPage({ search: 'form' }),
  '/checks-enter-get': () => checksPage({ search: 'get' }),
  '/checks-search-none': () => checksPage({ search: 'none' }),
  '/checks-search-unsafe': () => checksPage({ search: 'unsafe' }),
  // Beside the box of the list, a taller one that picks a customer: its middle is a little nearer to the table.
  '/checks-global-search': () =>
    checksPage({ shell: '<header><input type="search" aria-label="Search everything"></header><aside><input type="search" aria-label="Search help"></aside>', bar: '<input aria-label="Search customers" style="height:44px;vertical-align:top">' }),
  '/checks-slow-search': () => checksPage({ search: 'slow' }),
  '/checks-header-search': () => checksPage({ search: 'header' }),
  // Vietnamese words that hold "xuất" without exporting: sign out, production, a goods issue; and a nav link to exports.
  '/checks-xuat': () =>
    html('<h1>Kho Hà Nội</h1><button type="button">Xuất kho</button><button type="button">Phiếu xuất kho</button><div role="status"></div>', '', '<header><button type="button">Đăng xuất</button></header><nav aria-label="Menu"><a href="#sx">Sản xuất</a><a href="#ex">Export</a></nav>'),
  '/checks-xuat-excel': () => html('<h1>Đơn hàng</h1><button type="button">Xuất Excel</button><div role="status"></div>', '', '<header><button type="button">Đăng xuất</button></header>'),
  // A bulk Delete that waits for a selection, before the Delete of each row; and a page where every Delete is disabled.
  '/checks-bulk-disabled': () =>
    checksPage({ bar: '<button type="button" disabled>Delete selected</button><button type="button" aria-disabled="true">Remove selected</button><fieldset disabled><button type="button">Deactivate selected</button></fieldset>' }),
  '/checks-all-disabled': () => html('<h1>Orders</h1><button type="button" disabled>Delete selected</button><fieldset disabled><button type="button">Remove customer</button></fieldset><div role="status"></div>'),
  // A filter bar: what clears a filter, a chip or the search acts at once, and the Delete of each row asks first.
  '/checks-filter-bar': () =>
    checksPage({
      bar: `<select aria-label="Status"><option>All</option></select>
<button type="button" aria-pressed="false">Ngừng hoạt động</button>
<div onclick="event.target.remove()"><button type="button" aria-label="Remove Status: Pending">Status: Pending ×</button><button type="button">Xóa tất cả</button><button type="button">Xóa tìm kiếm</button><button type="button">Xóa bộ lọc</button></div>`,
    }),
  // The same words beside the page title delete the records.
  '/checks-delete-all': () => html('<div><h1>Thùng rác</h1><button type="button" onclick="this.remove()">Xóa tất cả</button></div><input type="search" aria-label="Tìm đơn hàng"><div role="status"></div>'),
  // A deep route whose script fetches /api/echo-cookie: the page shows the cookie the server received.
  '/deep/a/b': () => html('<h1>Deep</h1><p id="echo">pending</p><script>fetch("/api/echo-cookie").then(function (r) { return r.text(); }).then(function (t) { document.getElementById("echo").textContent = t; });</script>'),
  // Pages that show nothing: the app threw while it rendered, its script is gone, or only the shell around it is left.
  '/blank-crash': () => '<!doctype html><html lang="en"><head><title>t</title></head><body><a href="#root" style="position:absolute;left:-9999px">Skip to content</a><main id="root"></main><script>throw new Error("render failed")</script></body></html>',
  '/blank-no-script': () => '<!doctype html><html lang="en"><head><title>t</title></head><body><noscript>Turn on JavaScript.</noscript><div id="root"></div><script type="module" src="/assets/gone.js"></script></body></html>',
  '/blank-main': () => html('', '', '<nav aria-label="Main"><a href="/orders">Orders</a></nav><script>Promise.reject(new TypeError("orders is undefined"))</script>'),
  // Pages that show little but are complete: an empty state whose script logs an unrelated error, and a drawing.
  '/empty-state': () => html('<p>No orders yet.</p><script>throw new Error("analytics blocked")</script>'),
  '/canvas': () => html('<canvas width="600" height="400"></canvas>'),
  '/hidden-main': () => '<!doctype html><html lang="en"><head><title>t</title><style>body{font:14px/20px system-ui,sans-serif}</style></head><body><main hidden></main><p>Your session has ended.</p></body></html>',
  '/clean': () => readFileSync(CLEAN, 'utf8'),
  '/new': () => readFileSync(CLEAN, 'utf8'),
  '/login-page': () => readFileSync(CLEAN, 'utf8'),
  '/js-redirect': () => readFileSync(CLEAN, 'utf8').replace('</body>', "<script>addEventListener('load', () => setTimeout(() => location.replace('/login-page'), 50))</script></body>"),
  // An app with hash routes: without the session cookie, #/orders goes to #/login.
  '/spa': () =>
    html('<h1 id="t"></h1><p>Mọi chỉ số của kho Hà Nội đều bình thường.</p>') +
    `<script>function route() { if (location.hash.indexOf('#/orders') === 0 && document.cookie.indexOf('sid=ok') < 0) location.hash = '#/login?next=orders'; document.getElementById('t').textContent = location.hash.indexOf('#/login') === 0 ? 'Sign in' : 'Orders'; } addEventListener('hashchange', route); route(); if (location.hash === '#/orders') location.hash = '#/orders?page=1';</script>`,
  // The only issue: one ALL-CAPS label, a warning.
  '/caps': () => html('<h1>Tổng quan</h1><p><span style="text-transform:uppercase">Trạng thái</span> của kho Hà Nội hôm nay.</p>'),
  // Mock data: a skeleton for 300 ms, then a table whose amounts are left-aligned (an error the audit must see).
  '/skeleton': () =>
    html(
      '<h1>Đơn hàng</h1><div id="slot"><div aria-busy="true" style="height:40px;background:#f1f5f9"></div></div>' +
        `<script>setTimeout(function () { document.getElementById('slot').innerHTML = '<table><thead><tr><th>Khách hàng</th><th style="width:240px">Tổng tiền</th></tr></thead><tbody><tr><td>Minh Phát</td><td>1.250.000</td></tr><tr><td>An Bình</td><td>980.000</td></tr></tbody></table>'; }, 300);</script>`,
      'table{border-collapse:collapse} th,td{height:40px;padding:0 12px;text-align:left;white-space:nowrap}'
    ),
  // Never settles: a skeleton that stays and a clock that ticks every 100 ms.
  '/never': () =>
    html('<h1>Đơn hàng</h1><div aria-busy="true" style="height:40px;background:#f1f5f9"></div><p id="clock">0</p><script>var n = 0; setInterval(function () { document.getElementById("clock").textContent = String(++n); }, 100);</script>'),
  // Mock data behind a text placeholder, after 1 s: the benchmark waits for network idle (+500 ms) and sees the table.
  '/late': () =>
    html(
      '<h1>Đơn hàng</h1><div id="slot"><p>Đang tải dữ liệu…</p></div>' +
        `<script>setTimeout(function () { document.getElementById('slot').innerHTML = '<table><thead><tr><th>Khách hàng</th><th style="width:240px">Tổng tiền</th></tr></thead><tbody><tr><td>Minh Phát</td><td>1.250.000</td></tr><tr><td>An Bình</td><td>980.000</td></tr></tbody></table>'; }, 1000);</script>`,
      'table{border-collapse:collapse} th,td{height:40px;padding:0 12px;text-align:left;white-space:nowrap}'
    ),
  // Clean in the benchmark's light 1440×900 screen; fails in dark mode (contrast) or on an 800×600 screen (ALL CAPS).
  '/media': () =>
    html(
      '<h1>Tổng quan</h1><p>Mọi chỉ số của kho Hà Nội đều bình thường.</p>' +
        `<script>if (screen.width < 1440) document.querySelector('main').insertAdjacentHTML('beforeend', '<p style="text-transform:uppercase">Màn hình hẹp</p>');</script>`,
      '@media (prefers-color-scheme: dark) { html { background: #000; color: #1f2937 } }'
    ),
  '/alert': () => html('<h1>Tổng quan</h1><p>Mọi chỉ số của kho Hà Nội đều bình thường.</p><script>alert("Xin chào");</script>'),
  // A script that never yields once the page has loaded.
  '/busy': () => html('<h1>Tổng quan</h1><p>Đang tính toán.</p><script>addEventListener("load", function () { setTimeout(function () { for (;;) {} }, 0); });</script>'),
  // The Tailwind Play CDN fails to load (here: a 404), so the page has none of its styles.
  '/tailwind': () => html('<h1>Tổng quan</h1><p>Mọi chỉ số đều bình thường.</p><script src="/cdn.tailwindcss.com/3.4.17"></script>'),
  // The same failed CDN, with Tailwind's base styles from a prebuilt stylesheet (as the page templates link templates.css).
  '/tailwind-prebuilt': () =>
    html('<h1>Tổng quan</h1><p>Mọi chỉ số đều bình thường.</p><script src="/cdn.tailwindcss.com/3.4.17" async></script>', '*,:after,:before{--tw-border-spacing-x:0;--tw-ring-offset-width:0px}'),
  // The same two pages with the Tailwind v4 browser build.
  '/tailwind4': () => html('<h1>Tổng quan</h1><p>Mọi chỉ số đều bình thường.</p><script src="/npm/@tailwindcss/browser@4"></script>'),
  '/tailwind4-prebuilt': () => html('<h1>Tổng quan</h1><p>Mọi chỉ số đều bình thường.</p><script src="/npm/@tailwindcss/browser@4"></script>', ':root{--default-font-family:system-ui}'),
  // Stylesheets that do not load: the page's own (a 404, also through @import, the app's page with status 200, and a type
  // that is not CSS), and a CSS framework from a CDN, which leaves the classes of the page without styles.
  '/css-missing': () => withHead('<link rel="stylesheet" href="/missing.css">'),
  '/css-import': () => withHead('<style>@import url("/missing-tokens.css");</style>'),
  '/css-fallback': () => withHead('<link rel="stylesheet" href="/clean">'),
  '/css-plain': () => withHead('<link rel="stylesheet" href="/plain.css">'),
  '/css-framework': () => withHead('<link rel="stylesheet" href="https://cdn.example.invalid/framework.min.css"><style>.note{margin:0}</style>', '<h1 class="h4">Orders</h1><p class="note text-muted">48 orders</p><button class="btn btn-primary">Create order</button>'),
  // What a page can do without: a font stylesheet of another site, a font, an image, an analytics script and request, a
  // print stylesheet, and a stylesheet that its fallback replaced. One that comes without a type is applied; it is another
  // site's here (localhost, not 127.0.0.1), whose rules cannot be read.
  '/css-spare': () =>
    withHead(
      `<link rel="stylesheet" href="https://fonts.example.invalid/inter.css"><link rel="stylesheet" media="print" href="/missing-print.css">
<link rel="stylesheet" href="/missing-theme.css" onerror="this.onerror=null;this.href='/theme.css'"><link rel="stylesheet" href="${base.replace('127.0.0.1', 'localhost')}/no-type.css">
<style>@font-face{font-family:Inter;src:url(/missing.woff2)} body{font-family:Inter,sans-serif} .title{color:#0f172a} .note{margin:0}</style>`,
      '<h1 class="title">Orders</h1><p class="note">48 orders</p><img src="/missing.png" alt="" width="1" height="1"><script src="https://analytics.example.invalid/a.js"></script><script>fetch("https://analytics.example.invalid/collect").catch(function () {});</script>'
    ),
  // A font whose server never answers, asked for once the page has loaded.
  '/slow-font': () =>
    withHead('<style>@font-face{font-family:Slow;src:url(/hang)} .late{font-family:Slow,sans-serif}</style>', '<h1>Orders</h1><p>48 orders</p><script>addEventListener("load", function () { document.querySelector("p").className = "late"; });</script>'),
  // Mock data with every state reachable through ?state=, as SKILL.md asks; and the same page without them.
  // An image that never loads, so the load event never fires.
  '/slow-load': () => html('<h1>Tổng quan</h1><p>Mọi chỉ số đều bình thường.</p><img src="/hang" alt="" width="1" height="1">'),
  '/stateful': () => statePage(true),
  '/stateless': () => statePage(false),
  // Two pages of one origin: the first stores a value, the second shows an ALL-CAPS notice when it can read it.
  '/store-a': () => html('<h1>Tổng quan</h1><p>Mọi chỉ số đều bình thường.</p><script>localStorage.setItem("eaui", "1"); document.cookie = "eaui=1; path=/";</script>'),
  '/store-b': () =>
    html(
      '<h1>Tổng quan</h1><p>Mọi chỉ số đều bình thường.</p>' +
        `<script>if (localStorage.getItem('eaui') || document.cookie.indexOf('eaui=') >= 0) document.querySelector('main').insertAdjacentHTML('beforeend', '<p style="text-transform:uppercase">Dữ liệu cũ</p>');</script>`
    ),
};

let server;
export let base; // set once the server listens
// Every request to /api other than GET, HEAD and OPTIONS that reached the server, as "DELETE /api/orders/SO-1".
export const mutations = [];
// Every GET /api/beacon request that reached the server, as "/api/beacon?delete=SO-1": proof that a click was made.
export const beacons = [];

before(async () => {
  server = createServer((req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname; // ?state= and other parameters are for the page's script
    if (path === '/hang') return; // never answers, so a page with <img src="/hang"> never fires its load event
    if (path === '/api/echo-cookie') {
      const m = /(?:^|;s*)a=([^;]*)/.exec(req.headers.cookie || '');
      return res.writeHead(200, { 'content-type': 'text/plain' }).end(m ? 'echo:' + m[1] : 'echo:none');
    }
    if (path.startsWith('/api/')) {
      if (path === '/api/beacon') beacons.push(`${path}${new URL(req.url, 'http://localhost').search}`);
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) mutations.push(`${req.method} ${path}`);
      return res.writeHead(204).end();
    }
    if (path === '/slow-search') return void setTimeout(() => res.writeHead(204).end(), 9000);
    if (path === '/old') return res.writeHead(302, { location: '/new' }).end();
    if (path === '/theme.css') return res.writeHead(200, { 'content-type': 'text/css' }).end('.title{font-weight:600}');
    if (path === '/plain.css') return res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end('.title{font-weight:600}');
    if (path === '/no-type.css') return res.writeHead(200).end('.title{letter-spacing:0}');
    if (path === '/unauthorized.json') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"error":"unauthorized"}');
    if (path === '/orders.csv') return res.writeHead(200, { 'content-type': 'text/csv' }).end('Order,Customer\n');
    if (path === '/xhtml') return res.writeHead(200, { 'content-type': 'application/xhtml+xml' }).end('<html xmlns="http://www.w3.org/1999/xhtml" lang="en"><head><title>t</title></head><body><main><h1>Orders</h1></main></body></html>');
    const page = PAGES[path];
    if (!page) return res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page());
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.closeAllConnections(); // the /hang requests stay open otherwise
  return new Promise((resolve) => server.close(resolve));
});
