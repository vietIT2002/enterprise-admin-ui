// The code in references/*.md that agents copy, run as written. A test cuts its block out of the Markdown by a line the
// block contains, compiles it and gives its imports small stand-ins, so a renamed or removed block fails its test.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { chromium } from 'playwright';
import { ROOT } from '../tools/build-adapters.mjs';

const require = createRequire(import.meta.url);
const fromTailwind = createRequire(require.resolve('tailwindcss/package.json')); // what comes with Tailwind 3
const { transform } = fromTailwind('sucrase'); // Node strips types, but not JSX
const postcss = fromTailwind('postcss');
const tailwindcss = require('tailwindcss');
const resolveConfig = require('tailwindcss/resolveConfig');
require('../skills/enterprise-admin-ui/scripts/audit.js');
const { blend, contrastRatio, parseCssColor } = globalThis.enterpriseAdminAudit._internals;

const read = (path) => readFileSync(join(ROOT, 'skills/enterprise-admin-ui', path), 'utf8').replace(/\r\n/g, '\n');
const LOCALES = readdirSync(join(ROOT, 'skills/enterprise-admin-ui/references/locales')).map((f) => f.replace('.md', ''));

// The one code block of references/<file> that contains `marker`.
function block(file, marker) {
  const found = [...read(`references/${file}`).matchAll(/^```\w+\n([\s\S]*?)^```$/gm)].map((m) => m[1]).filter((code) => code.includes(marker));
  assert.equal(found.length, 1, `references/${file}: ${found.length} code blocks contain "${marker}", expected 1. If it was renamed or moved, update this test`);
  return found[0];
}

// Runs a block and returns its exports, plus the names in `inner`. `modules` stands in for its imports.
function run(code, modules = {}, { inner = [], globals = {} } = {}) {
  const js = transform(`${code}\n${inner.length ? `export { ${inner.join(', ')} }` : ''}`, { transforms: ['typescript', 'jsx', 'imports'], jsxPragma: 'h', jsxFragmentPragma: 'FRAGMENT', production: true }).code;
  const load = (name) => modules[name] ?? assert.fail(`no stand-in for the import "${name}"`);
  const scope = { require: load, exports: {}, h, FRAGMENT, ...globals };
  new Function(...Object.keys(scope), js)(...Object.values(scope));
  return scope.exports;
}

// Enough of React to look at a component: render() returns the elements as { type, props, children }, text() what they say.
const FRAGMENT = Symbol('Fragment');
function h(type, props, ...children) {
  for (const list of children.filter(Array.isArray)) {
    const keys = list.map((c) => c?.props?.key).filter((key) => key !== undefined);
    assert.equal(new Set(keys).size, keys.length, `two children with the same key: ${keys}`);
  }
  return { type, props: { ...props, ...(children.length && { children: children.length === 1 ? children[0] : children }) } };
}
function render(node) {
  if (Array.isArray(node)) return node.flatMap(render);
  if (node === null || node === undefined || typeof node === 'boolean') return [];
  if (typeof node !== 'object') return [String(node)];
  assert.ok(node.type, 'an element without a type: the component is not imported');
  if (typeof node.type === 'function') return render(node.type(node.props));
  const children = render(node.props.children);
  return node.type === FRAGMENT ? children : [{ ...node, children }];
}
const text = (nodes) => nodes.map((n) => (typeof n === 'string' ? n : text(n.children))).join('');
const all = (nodes, wanted) => nodes.flatMap((n) => (typeof n === 'string' ? [] : [...(wanted(n) ? [n] : []), ...all(n.children, wanted)]));
// React hooks for one component: state lives until the next useReact(), effects run after each show().
function useReact() {
  const states = [], effects = [];
  let next = 0;
  const useState = (initial) => {
    const at = next++;
    if (!(at in states)) states[at] = initial;
    return [states[at], (value) => { states[at] = typeof value === 'function' ? value(states[at]) : value; }];
  };
  const show = (element) => { next = 0; const nodes = render(element); effects.splice(0).forEach((effect) => effect()); return nodes; };
  return { show, react: { useState, useEffect: (effect) => effects.push(effect), Fragment: FRAGMENT } };
}

// Rendered elements as HTML. A component of a UI module that has no element of its own becomes a <span>.
const html = (nodes) => nodes.map((n) => {
  if (typeof n === 'string') return n.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const tag = /^[a-z]/.test(n.type) ? n.type : { Button: 'button' }[n.type] ?? 'span';
  const attributes = Object.entries(n.props).filter(([name, value]) => !['children', 'key'].includes(name) && value !== undefined && typeof value !== 'function');
  return `<${[tag, ...attributes.map(([name, value]) => `${name === 'className' ? 'class' : name}="${String(value).replace(/"/g, '&quot;')}"`)].join(' ')}>${html(n.children)}</${tag}>`;
}).join('');

const ui = new Proxy({}, { get: (_, name) => name }); // <Button> of a UI or icon module renders as an element called Button
const cn = (...classes) => classes.filter(Boolean).join(' ');
const tick = () => new Promise((resolve) => setTimeout(resolve));
const format = run(block('data-formatting.md', 'export function formatNumber'));
const orders = (from, count) => Array.from({ length: count }, (_, i) => ({ id: from + i }));

let browser;
before(async () => {
  try {
    browser = await chromium.launch();
  } catch (err) {
    if (!/Executable doesn't exist|browserType\.launch/i.test(String(err && err.message))) throw err;
    browser = await chromium.launch({ channel: 'chrome' });
  }
});
after(() => browser?.close());

// ------------------------------------------------------------------ icons.md

test('Icons: a sprite takes no room on a page without CSS, and its icons are outlines', async () => {
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  const example = block('icons.md', '<symbol id="i-plus"');
  const sprite = (html) => /<svg[^>]*>\s*<symbol[\s\S]*?<\/svg>/.exec(html)[0];
  const sprites = { 'icons.md': sprite(example) };
  for (const name of ['list', 'detail', 'form']) sprites[`${name}.html`] = sprite(readFileSync(join(ROOT, `skills/enterprise-admin-ui/assets/templates/${name}.html`), 'utf8'));
  for (const [name, html] of Object.entries(sprites)) {
    await page.setContent(`<style>body { margin: 0 }</style>${html}<p id="after" style="margin: 0">Orders</p>`);
    assert.equal(await page.evaluate(() => document.getElementById('after').getBoundingClientRect().top), 0, `${name}: the sprite pushes the page down`);
  }

  // A closed shape shows the difference: an outline is white in the middle, a filled one is black.
  const middle = async (symbol, css = '') => {
    await page.setContent(`<style>body { margin: 0; background: #fff } #icon { width: 96px; height: 96px; display: block } ${css}</style><svg style="display: none">${symbol}</svg><svg id="icon"><use href="#i-box"/></svg>`);
    const shot = (await page.locator('#icon').screenshot()).toString('base64');
    return page.evaluate(async (src) => {
      const image = new Image(); image.src = src; await image.decode();
      const canvas = document.createElement('canvas').getContext('2d'); canvas.drawImage(image, 0, 0);
      return canvas.getImageData(48, 48, 1, 1).data[0];
    }, `data:image/png;base64,${shot}`);
  };
  const box = '<rect x="3" y="3" width="18" height="18"/>';
  const [open] = /<symbol id="i-plus"[^>]*>/.exec(example);
  const [, css] = /`(svg:has\(> use\) \{[^`]+\})`/.exec(readFileSync(join(ROOT, 'skills/enterprise-admin-ui/references/icons.md'), 'utf8'));
  assert.equal(await middle(`<symbol id="i-box" viewBox="0 0 24 24">${box}</symbol>`), 0, 'a symbol without line attributes is a black shape');
  assert.equal(await middle(`${open.replace('i-plus', 'i-box')}${box}</symbol>`), 255, 'the attributes on the symbol');
  assert.equal(await middle(`<symbol id="i-box" viewBox="0 0 24 24">${box}</symbol>`, css), 255, 'the rule in CSS');
  await page.close();
});

// ------------------------------------------------------------------ reports-print.md

test('Print: DRAFT and CANCELLED are on every page, and the page breaks match the issued copy', async () => {
  const css = block('reports-print.md', '.sheet-mark {');
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  // For each printed page: how many runs of text its PDF stream has besides the mark, and whether 96px text is there.
  const print = async (mark) => {
    await page.setContent(`<style>body { margin: 0; font: 13px sans-serif } .sheet { max-width: 210mm; margin: 24px auto; padding: 24px } td { height: 32px }\n${css}</style>
      <article class="sheet">${mark && `<div class="sheet-mark" aria-hidden="true">${mark}</div>`}<h1>Invoice INV-2026-0187</h1><table>${'<tr><td>Service fee</td><td>1.250.000</td></tr>'.repeat(70)}</table></article>`);
    const streams = [...(await page.pdf({ preferCSSPageSize: true })).toString('latin1').matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map(([, data]) => {
      try { return inflateSync(Buffer.from(data, 'latin1')).toString('latin1'); } catch { return ''; }
    });
    return streams.filter((s) => / Tf\b/.test(s)).map((s) => {
      const marks = (s.match(/ 96 Tf\b/g) ?? []).length;
      return { runs: s.match(/^BT/gm).length - marks, marked: marks > 0 };
    });
  };
  const issued = await print('');
  assert.ok(issued.length > 1, 'the invoice needs more than one page');
  for (const mark of ['DRAFT', 'CANCELLED']) {
    assert.deepEqual(await print(mark), issued.map(({ runs }) => ({ runs, marked: true })), `${mark}: the pages of the issued copy, each with the mark`);
    const screen = await page.evaluate(() => {
      const centre = (selector) => { const r = document.querySelector(selector).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
      const at = centre('.sheet-mark'), sheet = centre('.sheet');
      return { off: Math.hypot(at.x - sheet.x, at.y - sheet.y), sideways: document.documentElement.scrollWidth - innerWidth };
    });
    assert.ok(screen.off < 2 && screen.sideways <= 0, `${mark} on screen: in the middle of the sheet, no sideways scroll, got ${JSON.stringify(screen)}`);
  }
  await page.close();
});

// ------------------------------------------------------------------ permissions-audit.md and react-shadcn-list.md: statuses

const statusBadge = () => run(block('permissions-audit.md', 'export function StatusBadge'), { 'lucide-react': ui, '@/lib/utils': { cn } });

test('StatusBadge: a status that is not in the map shows its text in the neutral tone', () => {
  const { StatusBadge, invoiceStatus } = statusBadge();
  const show = (status) => render(h(StatusBadge, { tone: invoiceStatus[status] }, status))[0];
  assert.match(show('On hold').props.className, /\bbg-neutral-subtle text-neutral-subtle-foreground\b/);
  assert.equal(text([show('On hold')]), 'On hold');
  assert.match(show('Overdue').props.className, /\bbg-danger-subtle\b/);
});

test('Order columns: an unknown status renders, and Cancelled is danger as in DESIGN.template.md', () => {
  const { orderColumns } = run(block('react-shadcn-list.md', 'export const orderColumns'), {
    'react-router': ui, 'lucide-react': ui, '@/components/ui/button': ui, '@/components/ui/checkbox': ui, '@/components/ui/dropdown-menu': ui,
    '@/components/empty-value': ui, '@/components/status-badge': statusBadge(), '@/lib/format': format,
  });
  const column = orderColumns('en-US', 'UTC', {}).find((c) => c.accessorKey === 'status');
  const show = (status) => render(column.cell({ getValue: () => status }))[0];
  assert.equal(text([show('On hold')]), 'On hold');
  assert.match(show('On hold').props.className, /\bbg-neutral-subtle\b/);
  assert.match(show('Cancelled').props.className, /\bbg-danger-subtle\b/);
});

// ------------------------------------------------------------------ tokens.css and tokens.md

const css = read('assets/tokens.css');
const theme = (selector) => Object.fromEntries([...css.split(`\n${selector} {\n`)[1].split('\n}')[0].matchAll(/^ +(?:--)?([\w-]+): ([^;]+);/gm)].map((m) => [m[1], m[2]]));

const tailwindConfig = () => new Function(`const tailwind = {};\n${block('tokens.md', "tailwind.config = {\n  darkMode: 'class',")}\nreturn tailwind.config;`)();
// The CSS of a project that has `code` in it: tokens.css and the Tailwind classes that the code names.
async function styles(code) {
  const built = await postcss([tailwindcss({ ...tailwindConfig(), content: [{ raw: code }] })]).process('@tailwind base; @tailwind components; @tailwind utilities;', { from: undefined });
  return `${css}\n${built.css}`;
}

test('tokens.css: red text is readable on every surface of both themes, with the numbers of tokens.md', () => {
  const guide = read('references/tokens.md');
  for (const [name, colors] of [['Light', theme(':root')], ['Dark', theme('.dark')]]) {
    const ratio = (surface) => contrastRatio(parseCssColor(colors['destructive-text']), parseCssColor(colors[surface]));
    for (const surface of ['background', 'card', 'popover', 'secondary', 'muted', 'accent']) assert.ok(ratio(surface) >= 4.5, `${name}: ${ratio(surface).toFixed(2)}:1 on --${surface}`);
    const row = `| ${name} \`${colors['destructive-text']}\` | ${['background', 'card', 'muted', 'accent'].map((s) => `${ratio(s).toFixed(2)}:1`).join(' | ')} |`;
    assert.ok(guide.includes(row), `tokens.md has no row ${row}`);
    assert.ok(contrastRatio(parseCssColor(colors['destructive-foreground']), parseCssColor(colors.destructive)) >= 4.5, `${name}: text on a destructive button`);
  }
});

test('text-destructive is the readable red in Tailwind 4 and 3; bg-destructive stays the button red', () => {
  const mapping = css.split('@theme inline {')[1];
  assert.match(mapping, /^ +--text-color-destructive: var\(--destructive-text\);/m, 'tokens.css, Tailwind 4');
  assert.match(mapping, /^ +--color-destructive: var\(--destructive\);/m, 'tokens.css, Tailwind 4');
  const { textColor, backgroundColor } = resolveConfig({ ...tailwindConfig(), content: [] }).theme;
  assert.deepEqual([textColor, backgroundColor].map((c) => c.destructive), ['--destructive-text', '--destructive'].map((name) => ({ DEFAULT: `var(${name})`, foreground: 'var(--destructive-foreground)' })));
  assert.equal(textColor.foreground, 'var(--foreground)', 'the other text colours are still there');
});

test('tokens.css: the calendar icon of a date input is visible in both themes', async () => {
  assert.deepEqual([theme(':root')['color-scheme'], theme('.dark')['color-scheme']], ['light', 'dark']);
  const page = await browser.newPage();
  for (const name of ['light', 'dark']) {
    await page.setContent(`<html class="${name}"><style>${css}\ninput { width: 160px; height: 32px; border: 0; color: transparent; background: var(--background) }</style><input type="date"></html>`);
    const png = (await page.locator('input').screenshot()).toString('base64');
    // the pixel in the right 30px that differs most from the field, as a contrast ratio
    const ratio = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const context = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d');
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(image.width - 30, 4, 28, image.height - 8).data;
      const linear = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
      const light = Array.from({ length: pixels.length / 4 }, (_, i) => 0.2126 * linear(pixels[i * 4]) + 0.7152 * linear(pixels[i * 4 + 1]) + 0.0722 * linear(pixels[i * 4 + 2]));
      return (Math.max(...light) + 0.05) / (Math.min(...light) + 0.05);
    }, png);
    assert.ok(ratio >= 3, `${name}: the icon has ${ratio.toFixed(1)}:1 on the field`);
  }
  await page.close();
});

// ------------------------------------------------------------------ bulk-import-export.md

test('CSV: text cannot run as a formula, numbers stay numbers, and the file reads back as it was', () => {
  const { toCsv, fromCell } = run(block('bulk-import-export.md', 'export const toCsv'));
  assert.equal(toCsv([['Order', 'Note', 'Total'], ['DH-1043', '=HYPERLINK("https://example.com","Open")', -1250000], ['DH-1044', null, 0.5]]),
    '\uFEFF"Order","Note","Total"\r\n"DH-1043","\'=HYPERLINK(""https://example.com"",""Open"")",-1250000\r\n"DH-1044",,0.5');
  for (const start of [...'=+-@＝＋－＠\t\r\n']) assert.equal(toCsv([[`${start}1+1`]]), `\uFEFF"'${start}1+1"`);

  // a reader that follows RFC 4180
  const parse = (csv) => csv.slice(1).split(/\r\n(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((line) => line.match(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g).slice(0, -1).map((c) => c.replace(/,$/, '').replace(/^"([\s\S]*)"$/, '$1').replace(/""/g, '"')));
  const texts = ['Phở, bún "đặc biệt"', 'Line 1\r\nLine 2', '-5', '=1+1', '+84 903 123 456', '@minh', "O'Brien", "'quoted'", '0312345678', ''];
  assert.deepEqual(parse(toCsv([texts, texts])).map((row) => row.map(fromCell)), [texts, texts]);
});

test('Import and export guidance: "Download failed rows" uses the safe CSV, and codes keep their zeros', () => {
  const guide = read('references/bulk-import-export.md');
  assert.match(guide, /^## CSV quoting and formula injection$/m);
  for (const [what, rule] of Object.entries({
    'failed rows': /\*\*Download failed rows:\*\*[^\n]*`toCsv`/,
    template: /\*\*Download template:\*\*[^\n]*code columns[^\n]*Text format/,
    preview: /\*\*Codes are text:\*\*[^\n]*never as a number[^\n]*shorter than the format or looks like `1\.23E\+15`/,
    export: /^ +- codes[^\n]*text cells in XLSX\. A CSV has no text cells/m,
  })) assert.match(guide, rule, what);
});

// ------------------------------------------------------------------ calendars.md

const calendar = () => run(block('calendars.md', 'export function weekSegments'));

test('Calendar: a timed entry covers the days it touches in the project time zone', () => {
  const { weekSegments } = calendar();
  // a grid of six weeks from Monday 26/10/2026; Tuesday 10/11 is row 2, column 1
  const bars = (start, end) => weekSegments(start, end, '2026-10-26', 'Asia/Ho_Chi_Minh').map((s) => `${s.continuesLeft ? '<' : ''}${s.row}:${s.startCol}+${s.span}${s.continuesRight ? '>' : ''}`);
  assert.deepEqual(bars('2026-11-10T14:00+07:00', '2026-11-10T15:00+07:00'), ['2:1+1'], 'Tuesday 14:00–15:00');
  assert.deepEqual(bars('2026-11-10T08:00+07:00', '2026-11-10T17:00+07:00'), ['2:1+1'], 'Tuesday 08:00–17:00');
  assert.deepEqual(bars('2026-11-15T22:00+07:00', '2026-11-16T06:00+07:00'), ['2:6+1>', '<3:0+1'], 'Sunday 22:00 – Monday 06:00');
  assert.deepEqual(bars('2026-11-10T22:00+07:00', '2026-11-11T00:00+07:00'), ['2:1+1'], 'until 00:00');
  assert.deepEqual(bars('2026-11-10T14:00+07:00', '2026-11-10T14:00+07:00'), ['2:1+1'], 'no length');
  assert.deepEqual(bars('2026-11-10T20:00Z', '2026-11-10T21:00Z'), ['2:2+1'], '03:00 on Wednesday in Vietnam');
  assert.deepEqual(bars('2026-11-10', '2026-11-10'), ['2:1+1'], 'one whole day');
  assert.deepEqual(bars('2026-11-10', '2026-11-17'), ['2:1+6>', '<3:0+2'], 'whole days across a week');
  assert.deepEqual(bars('2026-10-20', '2026-10-27'), ['<0:0+2'], 'began before the grid');
  assert.deepEqual(bars('2026-12-05', '2026-12-20'), ['5:5+2>'], 'ends after the grid');
});

test('Calendar: the region gives the week start and the weekend, with and without week data in Intl', () => {
  const { weekInfo, workingDays } = calendar();
  const expected = {
    'vi-VN': [1, '6,7'], 'de-DE': [1, '6,7'], 'en-US': [7, '6,7'], 'en-IN': [7, '7'], 'hi-IN': [7, '7'], 'es-MX': [7, '6,7'], 'id-ID': [7, '6,7'],
    'pt-BR': [7, '6,7'], 'ja-JP': [7, '6,7'], ja: [7, '6,7'], 'ar-SA': [7, '5,6'], 'ar-EG': [6, '5,6'],
  };
  const check = (when) => {
    for (const [locale, [firstDay, weekend]] of Object.entries(expected)) {
      const info = weekInfo(locale);
      assert.deepEqual([info.firstDay, String(info.weekend)], [firstDay, weekend], `${locale}, ${when}`);
    }
    for (const [end, days] of [['2026-11-07', [4, 5, 3, 5]], ['2026-11-08', [4, 5, 4, 5]]]) { // from Monday to Saturday and to Sunday, with a holiday on Wednesday
      const count = (...locale) => workingDays('2026-11-02', end, new Set(['2026-11-04']), ...locale);
      assert.deepEqual([count('vi-VN'), count('en-IN'), count('ar-SA'), count('vi-VN', [7])], days, `until ${end}, ${when}`);
    }
  };
  check('week data from Intl');
  const saved = ['getWeekInfo', 'weekInfo'].map((name) => [name, Object.getOwnPropertyDescriptor(Intl.Locale.prototype, name)]).filter(([, own]) => own);
  try {
    for (const [name] of saved) delete Intl.Locale.prototype[name];
    check('the lists in the example');
  } finally {
    for (const [name, own] of saved) Object.defineProperty(Intl.Locale.prototype, name, own);
  }
});

test('Calendar: working days are the same in every time zone, also where a day has no midnight', () => {
  const { workingDays } = calendar();
  const own = process.env.TZ;
  const inZone = (zone, count) => {
    process.env.TZ = zone;
    try { return count(); } finally { if (own === undefined) delete process.env.TZ; else process.env.TZ = own; }
  };
  assert.equal(inZone('Africa/Cairo', () => new Date(2026, 3, 24).getHours()), 1, 'summer time starts in Cairo on 24 April 2026 at 00:00, so that day begins at 01:00');
  assert.equal(inZone('Africa/Cairo', () => workingDays('2026-04-21', '2026-04-27', new Set(), 'en-GB')), 5, 'Tuesday 21 to Monday 27 April in Cairo');
  assert.equal(inZone('Africa/Cairo', () => workingDays('2026-04-21', '2026-04-27', new Set(['2026-04-27']), 'en-GB')), 4, 'the last day is a holiday');

  const day = (n) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10);
  const year = () => Array.from({ length: 365 }, (_, i) => [0, 1, 6, 13, 30].map((more) => workingDays(day(i), day(i + more), new Set(['2026-05-01']), 'en-GB')).join(' '));
  const expected = inZone('UTC', year);
  for (const zone of ['Africa/Cairo', 'Asia/Beirut', 'America/Santiago', 'America/Havana', 'Asia/Ho_Chi_Minh']) assert.deepEqual(inZone(zone, year), expected, zone);
});

// ------------------------------------------------------------------ boards.md

test('Board: column titles and counts are readable in both themes', async () => {
  const example = block('boards.md', 'aria-label="Ticket board"');
  const { Board } = run(`export const Board = ({ columns }) => (${example})`, {}, { globals: { BoardToolbar: () => null } });
  const board = html(render(h(Board, { columns: [{ id: 'new', label: 'New', count: 4 }, { id: 'doing', label: 'In progress', count: 5, limit: 6 }] })));
  const style = await styles(`${example} bg-background text-foreground`);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  for (const name of ['light', 'dark']) {
    await page.setContent(`<html class="${name}"><style>${style}</style><body class="bg-background text-foreground">${board}</body></html>`);
    const texts = await page.evaluate(() => [...document.querySelectorAll('h2, h2 span')].map((el) => {
      let behind = el;
      while (getComputedStyle(behind).backgroundColor === 'rgba(0, 0, 0, 0)') behind = behind.parentElement;
      return { text: el.textContent, color: getComputedStyle(el).color, surface: getComputedStyle(behind).backgroundColor };
    }));
    assert.deepEqual(texts.map((t) => t.text), ['New 4', '4', 'In progress 5 / 6', '5 / 6']);
    for (const { text, color, surface } of texts) {
      const ratio = contrastRatio(parseCssColor(color), parseCssColor(surface));
      assert.ok(ratio >= 4.5, `${name}: "${text}" has ${ratio.toFixed(2)}:1 on its column`);
    }
  }
  await page.close();
  assert.doesNotMatch(read('references/boards.md'), /slate-/, 'the text and the example name theme colours only');
});

// ------------------------------------------------------------------ trees.md

test('Tree keys: browser shortcuts pass, a missing row counts as the first, and d finds Đơn vị', () => {
  const { onTreeKey } = run(block('trees.md', 'export function onTreeKey'), { '@/lib/format': format });
  const rows = [{ id: 'a', level: 1, name: 'Kho', hasChildren: true, expanded: false }, { id: 'b', level: 1, name: 'Đơn vị' }, { id: 'c', level: 1, name: 'Âu Lạc' }];
  const press = (key, focusId = 'a', { list = rows, ...held } = {}) => {
    const calls = [];
    onTreeKey({ key, preventDefault: () => calls.push('prevented'), ...held }, list, focusId, new Proxy({}, { get: (_, name) => (id) => calls.push(`${name} ${id}`) }));
    return calls;
  };
  for (const held of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
    for (const key of ['d', 'ArrowLeft', 'ArrowRight', 'Home', 'Enter']) assert.deepEqual(press(key, 'a', held), [], `${Object.keys(held)} ${key}`);
  }
  assert.deepEqual(press('d'), ['prevented', 'focus b']);
  assert.deepEqual(press('a', 'b'), ['prevented', 'focus c']);
  assert.deepEqual(press('ArrowDown'), ['prevented', 'focus b']);
  assert.deepEqual(press('ArrowDown', 'gone'), press('ArrowDown'), 'a focused row that is no longer visible');
  assert.deepEqual(press('ArrowRight', 'gone'), ['prevented', 'expand a']);
  assert.deepEqual(press('ArrowDown', 'a', { list: [] }), [], 'no rows');
});

// ------------------------------------------------------------------ dashboards-charts.md

test('KpiTile: a dash when there is nothing to compare with, and its own error with Retry', () => {
  const { KpiTile } = run(block('dashboards-charts.md', 'export function KpiTile'), { 'react-router-dom': ui, '@/components/ui/skeleton': ui, '@/lib/format': format });
  let retried = 0;
  const show = (props) => render(h(KpiTile, { label: 'Revenue', value: 1250, period: 'vs Oct 2026', href: '/orders', locale: 'en-US', onRetry: () => retried++, ...props }));
  assert.equal(text(show({ delta: 0.0357 })), 'Revenue1,250+3.6% vs Oct 2026');
  assert.equal(text(show({ delta: -0.031 })), 'Revenue1,250-3.1% vs Oct 2026');
  for (const delta of [1 / 0, 0 / 0, null, undefined]) assert.equal(text(show({ delta })), 'Revenue1,250— vs Oct 2026 (nothing to compare with)', String(delta));
  assert.deepEqual(all(show({ value: undefined, loading: true }), (n) => n.type === 'Skeleton').length, 2);

  const failed = show({ value: undefined, error: true });
  assert.match(text(failed), /^RevenueCould not load this figure\. Retry$/);
  const [retry] = all(failed, (n) => n.type === 'button');
  assert.equal(retry.props['aria-label'], 'Retry Revenue');
  retry.props.onClick();
  assert.equal(retried, 1);
});

// ------------------------------------------------------------------ react-shadcn-list.md and filters-search.md: page and size

const urls = [['', 1, 50], ['page=3&size=25', 3, 25], ['page=0', 1, 50], ['page=-3', 1, 50], ['page=2.5', 1, 50], ['page=abc&size=x', 1, 50], ['page=2&size=30', 2, 50]];

// The list of react-shadcn-list.md over a query string, with stand-ins that behave like nuqs 2 and TanStack Query.
function reactList(search) {
  const query = Object.fromEntries(new URLSearchParams(search)), { show, react } = useReact();
  const parser = (p) => ({ ...p, withDefault: (value) => ({ ...p, value }) });
  const params = run(block('react-shadcn-list.md', 'export const orderParams'), {
    react,
    nuqs: {
      createParser: parser,
      parseAsString: parser({ parse: String }),
      parseAsNumberLiteral: (list) => parser({ parse: (v) => (list.includes(parseFloat(v)) ? parseFloat(v) : null) }),
      parseAsNativeArrayOf: () => ({ parse: (v) => [v], value: [] }),
      useQueryStates: (parsers) => [
        Object.fromEntries(Object.entries(parsers).map(([key, p]) => [key, (key in query ? p.parse(query[key]) : null) ?? p.value])),
        (patch) => { for (const [key, value] of Object.entries(patch)) if (value === null) delete query[key]; else query[key] = String(value); },
      ],
    },
  });
  const { OrdersPagination } = run(block('react-shadcn-list.md', 'export function OrdersPagination'), {
    react, '@tanstack/react-table': ui, 'lucide-react': ui, '@/components/ui/button': ui, '@/components/ui/dropdown-menu': ui, '@/components/ui/select': ui,
    '@/components/ui/table': ui, '@/lib/utils': { cn }, '@/lib/format': format, './columns': {}, './order-params': params,
  });
  let answer;
  const { OrdersList } = run(block('react-shadcn-list.md', 'export function OrdersList'), {
    '@tanstack/react-query': { keepPreviousData: null, useQuery: () => answer }, 'lucide-react': ui, '@/components/ui/button': ui, '@/components/ui/table': ui,
    '@/components/data-states': ui, '@/lib/format': format, './order-params': params, './api': {},
    './orders-table': { OrdersPagination, OrdersTable: ({ stateBody, children }) => [stateBody ? stateBody(6) : h('Rows'), children] },
  });
  // the rows, or what stands in their place, and the range in the pager
  const list = (data, state) => {
    answer = { data: data && { sum: 0, currency: 'USD', ...data }, isPending: !data, ...state };
    const nodes = show(h(OrdersList, { locale: 'en-US', timeZone: 'UTC' }));
    const range = all(nodes, (n) => n.type === 'span' && / of /.test(text([n]))).map((n) => text([n]))[0];
    return [all(nodes, (n) => ['Rows', 'TableSkeleton', 'EmptyState'].includes(n.type))[0]?.type, range];
  };
  return { query, params, list };
}

test('React list: a page or size that cannot exist falls back to the default', () => {
  for (const [search, page, size] of urls) {
    const [params] = reactList(search).params.useOrderParams();
    assert.deepEqual([params.page, params.size], [page, size], search);
  }
});

test('React list: a page past the end becomes the last page, behind the skeleton', () => {
  const { query, list } = reactList('page=99');
  assert.deepEqual(list(), ['TableSkeleton', undefined]);
  assert.equal(query.page, '99', 'the total is not known yet');
  assert.deepEqual(list({ rows: [], total: 128 }), ['TableSkeleton', undefined], 'an old link');
  assert.equal(query.page, '3');
  assert.deepEqual(list({ rows: orders(101, 28), total: 128 }), ['Rows', '101–128 of 128']);
  list({ rows: orders(1, 50), total: 40 }, { isPlaceholderData: true });
  assert.equal(query.page, '3', 'the total of the previous list says nothing about this one');
  assert.deepEqual(list({ rows: [], total: 100 }), ['TableSkeleton', undefined], 'the last row of the last page was deleted');
  assert.equal(query.page, '2');
  assert.deepEqual(list({ rows: orders(51, 50), total: 100 }), ['Rows', '51–100 of 100']);
  assert.deepEqual(list({ rows: [], total: 0 }), ['EmptyState', undefined]);
});

test('useListParams: page 0, -3, 2.5 and abc are page 1', () => {
  for (const [search, page] of urls) {
    const { useListParams } = run(block('filters-search.md', 'export function useListParams'), {
      react: { useCallback: (f) => f }, 'lucide-react': ui, '@/components/ui/button': ui,
      'next/navigation': { usePathname: () => '/orders', useRouter: () => ({}), useSearchParams: () => new URLSearchParams(search) },
    });
    assert.equal(useListParams().page, page, search);
  }
});

// ------------------------------------------------------------------ libraries/ant-design.md: the theme

test('Ant Design theme: muted text and placeholders are readable in the light and the dark theme', async () => {
  const { Providers } = run(block('libraries/ant-design.md', 'export const Providers'), { antd: ui, 'antd/locale/vi_VN': {}, dayjs: { locale() {} }, 'dayjs/locale/vi': {} });
  const [{ props: { theme: { token } } }] = render(h(Providers, {}, 'Orders'));
  const page = await browser.newPage();
  // What antd 6.7 puts on the page in each theme: its second text colour and its card colour.
  for (const [name, second, card] of [['light', 'rgba(0, 0, 0, 0.65)', '#ffffff'], ['dark', 'rgba(255, 255, 255, 0.65)', '#141414']]) {
    for (const role of ['colorTextTertiary', 'colorTextPlaceholder']) {
      assert.ok(token[role], `the theme leaves ${role} at Ant's pale default`);
      await page.setContent(`<body style="--ant-color-text-secondary: ${second}"><p style="color: ${token[role]}">Orders</p>`);
      const color = await page.evaluate(() => getComputedStyle(document.querySelector('p')).color);
      const ratio = contrastRatio(blend(parseCssColor(color), parseCssColor(card)), parseCssColor(card));
      assert.ok(ratio >= 4.5, `${role} in the ${name} theme: ${ratio.toFixed(1)}:1`);
    }
  }
  await page.close();
});

// ------------------------------------------------------------------ libraries/element-plus.md: the Vue list

// Enough of Vue and vue-router for the script: a navigation changes route.query and runs the watchers.
function vueList(url) {
  const requests = [];
  const watchers = [];
  const route = { query: Object.fromEntries(new URLSearchParams(url)) };
  const navigate = async ({ query }) => {
    route.query = JSON.parse(JSON.stringify(query));
    watchers.forEach((load) => load());
  };
  const code = block('libraries/element-plus.md', "import { fetchOrders, type Order } from './api'").match(/<script setup lang="ts">\n([\s\S]*?)<\/script>/)[1];
  const list = run(code, {
    vue: {
      ref: (value) => ({ value }),
      computed: (get) => ({ get value() { return get(); } }),
      watch: (_, load, { immediate }) => { watchers.push(load); if (immediate) load(); },
    },
    'vue-router': { useRoute: () => route, useRouter: () => ({ push: navigate, replace: navigate }) },
    '@element-plus/icons-vue': {},
    '@/lib/format': format,
    './api': {
      fetchOrders: (params, signal) => new Promise((resolve, reject) => { requests.push({ params, signal, resolve, reject }); }),
    },
  }, {
    inner: ['rows', 'total', 'loading', 'refetching', 'failed', 'range', 'page', 'size', 'go', 'load'],
    globals: { defineProps: () => ({ locale: 'en-US' }), defineEmits: () => () => {} },
  });
  return { ...list, requests, route };
}

test('Vue list: only the answer to the newest request changes the table', async () => {
  const list = vueList('q=mi');
  list.go({ q: 'minh phat' });
  const [older, newer] = list.requests;
  assert.equal(older.signal.aborted, true, 'the older request is cancelled');
  older.resolve({ rows: orders(1, 25), total: 60 });
  await tick();
  assert.deepEqual([list.rows.value.length, list.loading.value], [0, true], 'the older answer leaves the skeleton alone');
  newer.resolve({ rows: orders(900, 2), total: 2 });
  await tick();
  assert.deepEqual([list.rows.value[0].id, list.total.value, list.loading.value], [900, 2, false]);

  list.go({ q: 'a' });
  list.go({ q: 'an' });
  const [, , slow, latest] = list.requests;
  latest.resolve({ rows: orders(500, 3), total: 3 });
  await tick();
  slow.reject(new Error('timed out'));
  await tick();
  assert.deepEqual([list.failed.value, list.refetching.value, list.rows.value.length], [false, false, 3], 'an older failure shows no error');
});

test('Vue list: the page and size in the URL are corrected, and the range describes the rows on screen', async () => {
  for (const [url, page, size] of [...urls.map(([url, page, size]) => [url, page, size === 50 ? 25 : size]), ['page=2&size=50', 2, 50]]) {
    const list = vueList(url);
    assert.deepEqual([list.page.value, list.size.value], [page, size], url);
  }
  const list = vueList('page=99&size=50');
  list.requests[0].resolve({ rows: [], total: 128 });
  await tick();
  assert.deepEqual([list.route.query.page, list.loading.value, list.total.value], [3, true, 0], 'an old link goes to the last page, behind the skeleton');
  list.requests[1].resolve({ rows: orders(101, 28), total: 128 });
  await tick();
  assert.equal(list.range.value, '101–128 of 128');

  list.load(); // the last page was emptied by a delete
  list.requests[2].resolve({ rows: [], total: 100 });
  await tick();
  assert.equal(list.route.query.page, 2);
  assert.equal(list.range.value, '101–128 of 128', 'the old rows and their range stay until the new page arrives');
  list.requests[3].resolve({ rows: orders(51, 50), total: 100 });
  await tick();
  assert.equal(list.range.value, '51–100 of 100');
});

// ------------------------------------------------------------------ libraries/vuetify.md

function vuetifyList(url = '') {
  const requests = [];
  const watchers = [], unmount = [];
  const route = { query: Object.fromEntries(new URLSearchParams(url)) };
  const navigate = async ({ query }) => {
    route.query = JSON.parse(JSON.stringify(query));
    watchers.forEach((load) => load());
  };
  const example = block('libraries/vuetify.md', '<v-data-table-server');
  const code = example.match(/<script setup lang="ts">\n([\s\S]*?)<\/script>/)[1];
  const list = run(code, {
    vue: {
      ref: (value) => ({ value }),
      computed: (get) => ({ get value() { return get(); } }),
      watch: (_, load, { immediate }) => { watchers.push(load); if (immediate) load(); },
      onBeforeUnmount: (fn) => unmount.push(fn),
    },
    'vue-router': { useRoute: () => route, useRouter: () => ({ push: navigate, replace: navigate }) },
    '@/lib/format': format,
    './api': {
      fetchOrders: (params, signal) => new Promise((resolve, reject) => { requests.push({ params, signal, resolve, reject }); }),
    },
  }, {
    inner: ['rows', 'total', 'loading', 'refetching', 'failed', 'page', 'size', 'sortBy', 'selected', 'go', 'load', 'onOptions'],
    globals: { defineProps: () => ({ locale: 'en-US' }), defineEmits: () => () => {} },
  });
  return { ...list, requests, route, example, unmount: () => unmount.forEach((fn) => fn()) };
}

test('Vuetify list: an invalid page in the URL is page 1', () => {
  assert.equal(vuetifyList().requests[0].params.page, 1);
  for (const bad of ['abc', '0', '-3', '2.5', '']) {
    assert.equal(vuetifyList('page=' + bad).requests[0].params.page, 1, bad);
  }
  assert.equal(vuetifyList('page=3').requests[0].params.page, 3);
});

test('Vuetify list: a page size that the pager does not offer is 25', () => {
  assert.equal(vuetifyList('size=50').requests[0].params.size, 50);
  for (const bad of ['abc', '-1', '0', '7', '']) {
    assert.equal(vuetifyList('size=' + bad).requests[0].params.size, 25, bad);
  }
});

test('Vuetify list: a late answer never replaces the newer page', async () => {
  const list = vuetifyList('page=3');
  list.requests[0].resolve({ rows: orders(51, 25), total: 100 });
  await tick();

  list.go({ page: 4 });
  list.go({ page: 3 });
  const [, older, newer] = list.requests;
  assert.equal(older.signal.aborted, true);
  assert.equal(list.rows.value[0].id, 51, 'the previous rows stay while refetching');
  assert.match(list.example, /<template v-if="loading" #loading>/);
  newer.resolve({ rows: orders(52, 25), total: 100 });
  await tick();
  older.resolve({ rows: orders(76, 25), total: 100 });
  await tick();
  assert.deepEqual([list.rows.value[0].id, list.loading.value, list.refetching.value], [52, false, false]);

  list.go({ page: 2 });
  const first = list.requests.at(-1);
  list.load();
  first.reject(new Error('timed out'));
  await tick();
  assert.deepEqual([list.failed.value, list.refetching.value], [false, true], 'an older failure changes nothing');
  list.unmount();
  assert.equal(list.requests.at(-1).signal.aborted, true);
});

test('Vuetify list: sorting is sent to the API and starts again at page 1', () => {
  const list = vuetifyList('page=3');
  list.onOptions({ page: 3, itemsPerPage: 25, sortBy: [] });
  assert.equal(list.requests.length, 1, 'the initial options send no second request');

  list.selected.value = ['51'];
  list.onOptions({ page: 1, itemsPerPage: 25, sortBy: [{ key: 'total', order: 'asc' }] });
  assert.deepEqual(list.route.query, { sort: 'total', order: 'asc' });
  assert.deepEqual(list.requests.at(-1).params.sortBy, [{ key: 'total', order: 'asc' }]);
  assert.equal(list.requests.at(-1).params.page, 1);
  assert.deepEqual(list.selected.value, []);

  list.onOptions({ page: 2, itemsPerPage: 25, sortBy: list.sortBy.value });
  assert.deepEqual([list.requests.at(-1).params.page, list.requests.at(-1).params.sortBy], [2, [{ key: 'total', order: 'asc' }]]);

  list.onOptions({ page: 1, itemsPerPage: 25, sortBy: [{ key: 'total', order: 'desc' }] });
  assert.deepEqual(list.requests.at(-1).params.sortBy, [{ key: 'total', order: 'desc' }]);
  list.onOptions({ page: 1, itemsPerPage: 25, sortBy: [] });
  assert.deepEqual([list.route.query, list.requests.at(-1).params.sortBy], [{}, []]);
  assert.deepEqual(vuetifyList('sort=unknown&order=desc').requests[0].params.sortBy, []);
});

// ------------------------------------------------------------------ navigation-layout.md, react-shadcn-forms.md, reports-print.md

// AppShell on a screen of this width. `show()` gives its elements; the sheet stands in for shadcn's and holds its content only while it is open.
function appShell(width) {
  const { show, react } = useReact();
  const matchMedia = (query) => ({ matches: width >= Number(/min-width: (\d+)px/.exec(query)[1]), addEventListener() {}, removeEventListener() {} });
  react.useSyncExternalStore = (subscribe, now, onServer) => { assert.equal(typeof onServer(), 'boolean', 'a value for the server'); return now(); };
  let sheet;
  const sheets = {
    Sheet: (props) => { sheet = props; return props.children; },
    SheetTrigger: ({ children }) => ({ ...children, props: { ...children.props, onClick: () => sheet.onOpenChange(true) } }),
    SheetContent: (props) => (sheet.open ? h('dialog', { open: '', className: props.className }, props.children) : null),
    SheetTitle: 'h2',
  };
  const { AppShell } = run(block('navigation-layout.md', 'export function AppShell'), { react, 'lucide-react': ui, '@/lib/utils': { cn }, '@/components/ui/button': ui, '@/components/ui/sheet': sheets }, { globals: { matchMedia, window: { matchMedia } } });
  const groups = [{ label: 'Sales', items: [{ label: 'Purchase orders', href: '/orders', icon: 'Icon' }, { label: 'Customers', href: '/customers', icon: 'Icon' }] }];
  return () => show(h(AppShell, { groups, activeHref: '/orders' }, h('h1', {}, 'Purchase orders')));
}
const find = (nodes, type, label) => all(nodes, (n) => n.type === type && (!label || n.props['aria-label'] === label || text([n]) === label))[0];

test('AppShell: a full sidebar from 1024px, a rail from 768px and a menu button below, without sideways scrolling', async () => {
  const style = `${await styles(block('navigation-layout.md', 'export function AppShell'))}\nbutton { min-width: 36px; min-height: 36px }`; // as Button's size="icon"
  const page = await browser.newPage();
  const seen = async (width) => {
    await page.setViewportSize({ width, height: 700 });
    await page.setContent(`<style>${style}</style><body>${html(appShell(width)())}</body>`);
    return page.evaluate(() => {
      const size = (el) => Math.round(el.getBoundingClientRect().width);
      return { sidebar: size(document.querySelector('aside')), buttons: [...document.querySelectorAll('header button')].filter(size).map((b) => b.getAttribute('aria-label')), sideways: document.documentElement.scrollWidth - innerWidth };
    });
  };
  const expected = [[1440, 240, 'Collapse sidebar'], [1024, 240, 'Collapse sidebar'], [1023, 56, 'Expand sidebar'], [768, 56, 'Expand sidebar'], [767, 0, 'Open menu'], [320, 0, 'Open menu']];
  for (const [width, sidebar, button] of expected) assert.deepEqual(await seen(width), { sidebar, buttons: [button], sideways: 0 }, `${width}px`);
  await page.close();
});

test('AppShell: the sidebar button says what it does in each state, and links keep their names on the rail', () => {
  for (const [width, open] of [[1280, true], [900, false]]) {
    const show = appShell(width);
    for (const expanded of [open, !open, open]) {
      const nodes = show(), name = expanded ? 'Collapse sidebar' : 'Expand sidebar', button = find(nodes, 'Button', name);
      assert.ok(button, `${width}px: a button "${name}"`);
      assert.deepEqual([button.props.title, button.props['aria-expanded']], [name, expanded]);
      const link = all(all(nodes, (n) => n.type === 'aside'), (n) => n.type === 'a')[0];
      assert.deepEqual([link.props['aria-label'] ?? text([link]), link.props['aria-current']], ['Purchase orders', 'page']);
      assert.equal(text([link]), expanded ? 'Purchase orders' : '', 'the rail shows icons only');
      button.props.onClick();
    }
  }
});

test('AppShell: on a phone the menu opens over the page and closes when a link is chosen', () => {
  const show = appShell(390);
  assert.equal(find(show(), 'dialog'), undefined);
  const button = find(show(), 'Button', 'Open menu');
  assert.ok(button, 'a button "Open menu"');
  button.props.onClick();
  const menu = find(show(), 'dialog');
  assert.ok(text([find([menu], 'h2')]), 'the dialog has a title');
  const links = all([menu], (n) => n.type === 'a');
  assert.deepEqual(links.map((n) => text([n])), ['Purchase orders', 'Customers'], 'icons with their labels');
  links[1].props.onClick();
  assert.equal(find(show(), 'dialog'), undefined, 'closed');
});

test('AppShell: a skip link leads to the content', () => {
  const nodes = appShell(1280)();
  const [first] = all(nodes, (n) => ['a', 'button', 'Button'].includes(n.type));
  assert.equal(text([first]), 'Skip to main content');
  const main = find(nodes, 'main');
  assert.deepEqual([first.props.href, main.props.tabIndex], [`#${main.props.id}`, -1]);
});

test('PageHeader: two levels of the breadcrumb may have the same name', () => {
  const { react } = useReact();
  const { PageHeader } = run(block('navigation-layout.md', 'export function PageHeader'), { react, 'lucide-react': ui, '@/components/ui/button': ui, '@/components/ui/dropdown-menu': ui });
  const nodes = render(h(PageHeader, { title: 'Hà Nội', crumbs: [{ label: 'Hà Nội', href: '/branches/1' }, { label: 'Hà Nội' }] }));
  assert.equal(text(all(nodes, (n) => n.type === 'ol')), 'Hà Nội/Hà Nội');
});

// Renders one of the two form examples; `form` is what useForm() returns.
function showForm(file, name, form) {
  const chain = new Proxy(() => chain, { get: () => chain }); // z.string().min(…)
  const { react } = useReact();
  const example = run(block(file, `export function ${name}`), {
    react, zod: { z: chain }, '@hookform/resolvers/zod': { zodResolver: () => {} }, 'react-router': { useBlocker: () => ({}) }, sonner: {}, 'lucide-react': ui,
    'react-hook-form': { useForm: () => ({ handleSubmit: () => {}, register: (field) => ({ name: field }), ...form }) },
    '@/components/ui/button': { Button: 'Button', buttonVariants: () => '' }, '@/components/ui/alert-dialog': ui, '@/components/ui/input': ui, '@/components/ui/label': ui, '@/components/error-summary': ui,
    '@/components/ui/form': { ...Object.fromEntries(['Form', 'FormControl', 'FormItem', 'FormLabel', 'FormMessage'].map((part) => [part, part])), FormField: ({ name: field, render: show }) => show({ field: { name: field } }) },
  });
  return render(h(example[name], { invoice: 'INV-1043' }));
}
const FORMS = [['forms.md', 'CustomerForm'], ['react-shadcn-forms.md', 'InvoiceForm']];

test('InvoiceForm: the e-mail field opens the e-mail keyboard', () => {
  const inputs = all(showForm('react-shadcn-forms.md', 'InvoiceForm', { formState: { errors: {} } }), (n) => n.type === 'Input');
  assert.deepEqual(inputs.map((n) => [n.props.name, n.props.type]), [['customer', 'text'], ['email', 'email'], ['taxCode', 'text']]);
});

test('Both form examples: Save keeps its focus while sending and ignores a second press', () => {
  for (const [file, name] of FORMS) {
    for (const isSubmitting of [true, false]) {
      const calls = [];
      const nodes = showForm(file, name, { formState: { errors: {}, isSubmitting, submitCount: 1 }, handleSubmit: () => () => calls.push('sent') });
      const [save] = all(nodes, (n) => n.type === 'Button' && n.props.type === 'submit');
      assert.deepEqual([save.props.disabled, save.props['aria-disabled']], [undefined, isSubmitting], `${name}: a disabled button drops the focus to the page`);
      all(nodes, (n) => n.type === 'form')[0].props.onSubmit({ preventDefault: () => calls.push('ignored') });
      assert.deepEqual(calls, [isSubmitting ? 'ignored' : 'sent'], `${name}, isSubmitting: ${isSubmitting}`);
    }
  }
});

test('Both form examples: an error message has its line before it appears, and the summary changes only on submit', () => {
  for (const [file, name] of FORMS) {
    const nodes = showForm(file, name, { formState: { errors: {}, submitCount: 2 } });
    const lines = all(nodes, (n) => /\bmin-h-5\b/.test(n.props.className ?? ''));
    assert.equal(lines.length, all(nodes, (n) => n.type === 'Input').length, `${name}: one line per field, also without an error`);
    const status = all(nodes, (n) => n.props.role === 'status' && all(n.children, (c) => c.type === 'ErrorSummary').length === 1);
    assert.equal(status.length, 1, `${name}: the summary stands in a live region`);
    assert.equal(all(status, (n) => n.type === 'ErrorSummary')[0].props.key, 2, `${name}: a new summary per submit`);
  }
});

test('Reports: no pie or donut, and the minus sign is the one that the formatters print', () => {
  const guide = read('references/reports-print.md');
  assert.doesNotMatch(guide, /(pie|donut) charts are for/i);
  const printed = format.formatNumber(-0.031, 'en-US', { style: 'percent', maximumFractionDigits: 1 });
  assert.equal(printed, '-3.1%');
  assert.ok(guide.includes(`"${printed} vs Oct 2025"`));
  for (const file of ['reports-print.md', 'tables.md', 'data-formatting.md', ...LOCALES.map((locale) => `locales/${locale}.md`)]) assert.doesNotMatch(read(`references/${file}`), /\u2212\d/, `${file}: U+2212 before a digit`);
});

test('parseNumber: reads what people type in their locale, and never turns "1,000" into 1', () => {
  const cases = [
    // text, locale, decimals, the number or null
    ['1,000', 'en-US', 0, 1000], ['1000', 'en-US', 0, 1000], ['1,250.5', 'en-US', 2, 1250.5], ['-1,250', 'en-US', 0, -1250], ['\u22125', 'en-US', 0, -5], ['.5', 'en-US', 1, 0.5], [' 12 ', 'en-US', 0, 12], ['0', 'en-US', 0, 0],
    ['1,25', 'en-US', 2, null], ['1.5', 'en-US', 0, null], ['1.255', 'en-US', 2, null], ['1.2.3', 'en-US', 2, null], ['12 kg', 'en-US', 0, null], ['1e3', 'en-US', 0, null], ['5-3', 'en-US', 0, null], ['-', 'en-US', 0, null], ['.', 'en-US', 2, null], ['', 'en-US', 0, null], ['abc', 'en-US', 0, null],
    ['1.000', 'vi-VN', 0, 1000], ['1,000', 'vi-VN', 0, null], ['1.250,5', 'vi-VN', 1, 1250.5], ['1.25', 'vi-VN', 2, null],
    ['1.234.567,89', 'de-DE', 2, 1234567.89], ['1 250,5', 'fr-FR', 1, 1250.5], ['1\u202f250,5', 'fr-FR', 1, 1250.5], ['1.234', 'es-ES', 0, 1234], ['12,34,567', 'en-IN', 0, 1234567], ["1'000.50", 'de-CH', 2, 1000.5],
  ];
  for (const [text, locale, decimals, expected] of cases) assert.equal(format.parseNumber(text, locale, decimals), expected, `"${text}" in ${locale} with ${decimals} decimals`);
  // What the formatters print is read back as the same number, in every locale of the profiles.
  for (const locale of LOCALES) {
    for (const value of [0, 7, 1000, -1250, 1234567.25]) assert.equal(format.parseNumber(format.formatNumber(value, locale), locale, 2), value, `${value} in ${locale}`);
  }
});

test('Relative time: rounds up to the next unit, and counts calendar days in the project time zone', () => {
  const guide = read('references/data-formatting.md');
  const [, now, zone, table] = /With `now` at `([^`]+)` and the time zone `([^`]+)`:\n\n([\s\S]*?)\n\n/.exec(guide) ?? assert.fail('data-formatting.md has no table of examples');
  const [head, , ...rows] = table.split('\n').map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
  assert.ok(rows.length >= 6, 'the examples');
  for (const [event, ...printed] of rows) {
    const [, iso] = /^`([^`]+)`/.exec(event);
    printed.forEach((expected, i) => assert.equal(format.formatRelative(iso, head[i + 1], zone, new Date(now)), expected, `${event} in ${head[i + 1]}`));
  }

  const relative = (iso, seenAt, timeZone = 'Asia/Ho_Chi_Minh') => format.formatRelative(iso, 'en', timeZone, new Date(seenAt));
  const ago = (seconds) => relative(new Date(Date.parse('2026-11-06T12:00:00Z') - seconds * 1000).toISOString(), '2026-11-06T12:00:00Z', 'UTC');
  assert.deepEqual([59, 60, 3569, 3570, 3599, 3600, 5399, 5400].map(ago), ['now', '1 minute ago', '59 minutes ago', '1 hour ago', '1 hour ago', '1 hour ago', '1 hour ago', '2 hours ago']);
  assert.deepEqual([-59, -60, -3569, -3599, -5399, -5400].map(ago), ['now', 'in 1 minute', 'in 59 minutes', 'in 1 hour', 'in 1 hour', 'in 2 hours'], 'the future follows the same rules');
  for (let minutes = 0; minutes < 3 * 24 * 60; minutes += 7) for (const sign of [1, -1]) assert.doesNotMatch(ago(sign * minutes * 60), /\b(60 minutes|24 hours|0 \w+)\b/, `${sign * minutes} minutes`);

  // The same two moments are one calendar day apart in London and two in Vietnam.
  assert.equal(relative('2026-11-04T15:30:00Z', '2026-11-05T18:00:00Z', 'Europe/London'), 'yesterday');
  assert.equal(relative('2026-11-04T15:30:00Z', '2026-11-05T18:00:00Z'), '2 days ago');
  assert.equal(relative('2026-11-06T00:05:00+07:00', '2026-11-06T23:50:00+07:00'), 'today', '23 h 45 min, all on one day');

  // A due date is a day, not a moment: no hours, and no zone moves it.
  for (const timeZone of ['America/Sao_Paulo', 'Asia/Ho_Chi_Minh', 'UTC']) {
    const due = (iso) => relative(iso, '2026-11-05T15:00:00Z', timeZone);
    assert.deepEqual(['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-10'].map(due), ['yesterday', 'today', 'tomorrow', 'in 5 days'], timeZone);
  }
});
