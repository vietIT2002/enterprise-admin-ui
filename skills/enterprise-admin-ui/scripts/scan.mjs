#!/usr/bin/env node
/*!
 * enterprise-admin-ui source scan — MIT License
 * Reads the source of admin screens and reports the enterprise-admin-ui rules that source alone can show.
 * No browser, no running app, no dependencies; Node 22 or later.
 *
 *   node scan.mjs <folder | file>... [--format text|json|markdown|sarif|github] [--rule <ids>] [--skip <ids>]
 *                 [--exclude <text>] [--strict] [--all] [--list-rules]
 *
 * It reads HTML, JSX/TSX, Vue, Svelte, Angular and server templates (Blade, ERB, Razor, Twig, Handlebars, EJS), and CSS.
 * Each finding is one line, `path:line — rule — fix`, grouped by the levels of SKILL.md's Review mode: data, states,
 * a11y, layout, tells. A rule the browser audit also measures has the audit's name.
 *
 * The scan is the first pass, not the verdict: it reports only what it can see in one file, and leaves out what depends
 * on data, layout or code elsewhere. Widths, contrast, focus order and behaviour need audit-cli.mjs and a rendered page.
 *
 * To keep a finding on purpose, say why, on its line or the line above:
 *   {/* eaui-ignore icon-button-name: TooltipButton adds the name *\/}
 *   <!-- eaui-ignore-file no-gradient: this is the public landing page -->
 * An ignore comment without a reason ignores nothing and is reported.
 *
 * Exit code: 0 no error; 1 an error (with --strict, a warning too); 2 a usage error, or nothing to scan.
 */
import { appendFileSync, existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const LEVELS = Object.freeze(['data', 'states', 'a11y', 'layout', 'tells']);
export const FORMATS = Object.freeze(['text', 'json', 'markdown', 'sarif', 'github']);
const DOCS = 'https://github.com/vietIT2002/enterprise-admin-ui/blob/main/docs/scan.md';

// Every rule, in report order. Errors are what is wrong wherever it stands; everything else is a warning, because source
// does not show whether a page is behind the login or how large an element is.
export const RULES = Object.freeze(
  [
    ['delete-without-confirm', 'data', 'warn', 'Delete runs straight from the click, and nothing in the file asks first', 'Open a dialog that names the record and the consequence, with focus on Cancel, or delete at once and offer Undo'],
    ['vague-confirm', 'data', 'warn', 'A confirmation that does not say what is about to change', 'Name the record and the consequence: "Delete order DH-1043? Its 3 shipments are cancelled too."'],
    ['save-disabled-before-submit', 'data', 'warn', 'Save is disabled until the form is valid, so nobody can find out what is missing', 'Disable the button only while saving; on submit, show each message and move focus to the first invalid field'],
    ['csv-escaping', 'data', 'warn', 'A CSV built by hand breaks on commas and quotes, or lets a value run as a formula', 'Quote each field, double the quotes inside it, and put an apostrophe before text that starts with = + - @'],
    ['format-without-locale', 'data', 'warn', 'A number, amount or date with no locale: two people read "1.250" as different values', 'Pass the project locale: new Intl.NumberFormat(locale, …), or the shared helper in lib/format'],
    ['missing-state', 'states', 'warn', 'A table loads its data but leaves out the error, loading or empty state', 'Add the state: what failed with Retry; skeleton rows; "No orders yet" with its next action'],
    ['hidden-overridden', 'states', 'error', 'A display class beats the hidden attribute, so the element shows when it should not', 'Add [hidden] { display: none !important } to the page, or toggle the hidden class instead of the attribute'],
    ['icon-button-name', 'a11y', 'error', 'An icon-only control with no accessible name', 'Name it after its object: aria-label="Edit order DH-1043"'],
    ['click-without-keyboard', 'a11y', 'error', 'A click handler on an element the keyboard cannot reach', 'Use a <button> or a link; for a clickable row, put a link to the record in its first cell'],
    ['img-alt', 'a11y', 'error', 'An image with no alt attribute', 'Add alt="…" with what the image says, or alt="" when the text beside it already says it'],
    ['placeholder-label', 'a11y', 'warn', 'The placeholder is the only label, and it disappears once the field has a value', 'Put a visible <label> above the field; a search box may use aria-label'],
    ['input-type', 'a11y', 'warn', 'An email or phone field typed as plain text', 'Set type="email" or type="tel", so phones show the right keyboard and browsers can fill it in'],
    ['focus-ring-removed', 'a11y', 'warn', 'The focus outline is removed and nothing replaces it', 'Add focus-visible:ring-2 focus-visible:ring-ring, or an outline in :focus-visible'],
    ['dialog-name', 'a11y', 'warn', 'A dialog with no accessible name', 'Point aria-labelledby at the dialog title'],
    ['positive-tabindex', 'a11y', 'warn', 'A tabindex above 0 pulls the element out of the reading order', 'Use tabindex="0", or a control that takes focus by itself'],
    ['numeric-align', 'layout', 'warn', 'An amount in a table cell that is not right-aligned', 'Add text-right tabular-nums to the cell and to its column header'],
    ['table-row-two-line', 'layout', 'warn', 'A table cell stacks two lines, which doubles the row height', 'Give the second value its own column, or move it to the detail page'],
    ['sticky-inert', 'layout', 'warn', 'A sticky element whose scroll container grows with its content never sticks', 'Let the page scroll (no overflow on the wrapper), or give the wrapper a fixed or maximum height'],
    ['pagination', 'layout', 'warn', 'Load more on a list of records: no total, no position, no way back to a row', 'Use the pager: "1–25 of 1.284", Rows per page, Previous / Next'],
    ['uppercase-text', 'tells', 'warn', 'All-caps labels or headers', 'Use sentence case with normal letter spacing'],
    ['no-gradient', 'tells', 'warn', 'A gradient on a surface or text', 'Use a flat neutral surface; the one accent colour goes on the primary action'],
    ['no-backdrop-blur', 'tells', 'warn', 'A frosted-glass surface', 'Use an opaque surface with a 1px border'],
    ['surface-shadow', 'tells', 'warn', 'A shadow on a card or panel', 'Use a 1px border; shadows are for menus, dialogs and toasts'],
    ['hover-lift', 'tells', 'warn', 'A tile or row that moves or grows under the pointer', 'Change only the background: hover:bg-muted'],
    ['radius-scale', 'tells', 'warn', 'A corner radius above 8px', 'Use 4px on controls, 6px on cards and 8px on dialogs'],
    ['emoji-icon', 'tells', 'warn', 'An emoji used as an icon', 'Use an icon from the project\'s one icon set, with aria-hidden="true" beside its label'],
    ['greeting-header', 'tells', 'warn', 'A greeting where the page title belongs', 'Name the page ("Dashboard"), then the date range and "Updated 16:30"'],
    ['pie-donut-gauge', 'tells', 'warn', 'A pie, donut or gauge', 'Use sorted bars, or one stacked bar with direct labels for parts of a whole'],
    ['decorative-chart', 'tells', 'warn', 'A chart with a hidden axis: nobody can read a value off it', 'Show the axis with its unit, or print the value as text'],
    ['navy-sidebar-indigo-accent', 'tells', 'warn', 'The dark sidebar of a stock admin template', 'Use a light neutral sidebar with a subtle active background'],
    ['rainbow-status', 'tells', 'warn', 'One colour per status', 'Map every status to five tones: neutral, info, success, warning, danger'],
    ['icon-soup', 'tells', 'warn', 'A second icon set next to the first', 'Keep the set most screens use and replace the other'],
    ['demo-state-switcher', 'tells', 'warn', 'A control that previews states ships to users', 'Read ?state=empty, error or loading from the URL instead'],
    ['ignore-without-reason', 'tells', 'warn', 'An eaui-ignore comment that names no known rule or gives no reason', 'Write eaui-ignore <rule>: <why>'],
  ].map(([id, level, severity, what, fix]) => Object.freeze({ id, level, severity, what, fix }))
);
const RULE = new Map(RULES.map((r) => [r.id, r]));

export class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UsageError';
  }
}

// ------------------------------------------------------------------ files

const JS_FILE = /\.(?:jsx?|tsx?|mjs|cjs)$/i;
const CSS_FILE = /\.(?:css|scss|less|pcss|styl)$/i;
const MARKUP_FILE = /\.(?:html?|vue|svelte|astro|blade\.php|php|erb|cshtml|razor|twig|hbs|handlebars|ejs|njk|liquid)$/i;
const SKIP_DIR = /^(?:node_modules|bower_components|vendor|dist|build|out|coverage|storybook-static|tests?|spec|__tests__|__mocks__|__snapshots__|e2e|cypress)$/i;
const SKIP_FILE = /\.(?:min\.(?:js|css)|test\.\w+|spec\.\w+|stories\.\w+|d\.ts|bundle\.js)$/i;
const MAX_BYTES = 1024 * 1024;

const isScannable = (name) => (JS_FILE.test(name) || CSS_FILE.test(name) || MARKUP_FILE.test(name)) && !SKIP_FILE.test(name);

// The files under each target, in a stable order. A file named on the command line is always read; in a folder,
// dependencies, build output, tests and minified files are left out. Links to folders are not followed.
export function collectFiles(targets, { cwd = process.cwd(), exclude = [] } = {}) {
  const files = new Set();
  const tooLarge = [];
  const add = (path) => {
    if (exclude.some((e) => slash(relative(cwd, path)).includes(e))) return;
    if (statSync(path).size > MAX_BYTES) tooLarge.push(path);
    else files.add(path);
  };
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!entry.name.startsWith('.') && !SKIP_DIR.test(entry.name)) walk(path);
      } else if (entry.isFile() && isScannable(entry.name)) add(path);
    }
  };
  for (const target of targets) {
    const path = resolve(cwd, target);
    if (!existsSync(path)) throw new UsageError(`Not found: ${target}`);
    if (statSync(path).isDirectory()) walk(path);
    else if (JS_FILE.test(path) || CSS_FILE.test(path) || MARKUP_FILE.test(path)) add(path);
    else throw new UsageError(`Not a source file the scan reads: ${target}`);
  }
  return { files: [...files], tooLarge };
}

const slash = (path) => path.replace(/\\/g, '/');

// ------------------------------------------------------------------ reading markup

const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const HTML = new Set(
  ('a abbr address article aside audio b blockquote body br button canvas caption cite code col colgroup dd details dialog div dl dt em ' +
    'fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hr html i iframe img input kbd label legend li link main mark meta ' +
    'meter nav ol optgroup option output p picture pre progress s script section select small source span strong style sub summary sup svg ' +
    'table tbody td template textarea tfoot th thead time title tr u ul video').split(' ')
);
const IMPLIED_END = new Set(['li', 'td', 'th', 'tr', 'option']);
const TS_TYPE = /^(?:string|number|boolean|unknown|any|void|null|undefined|never|object|bigint|symbol|[A-Z])$/;

// Each delimiter belongs to a template language. In Svelte, for example, {# starts a live block.
const TEMPLATE_COMMENTS = [
  [/\.blade\.php$/i, /\{\{--[\s\S]*?--\}\}/g],
  [/\.(?:hbs|handlebars)$/i, /\{\{!--[\s\S]*?--\}\}|\{\{!(?!--)[\s\S]*?\}\}/g],
  [/\.(?:twig|njk)$/i, /\{#[\s\S]*?#\}/g],
  [/\.(?:cshtml|razor)$/i, /@\*[\s\S]*?\*@/g],
  [/\.(?:erb|ejs)$/i, /<%#[\s\S]*?%>/g],
  [/\.liquid$/i, /\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g],
];

// Blanks comments, keeping every character position and line. A // comment needs a space, bracket or line start before
// it, so the // of a URL stays.
export function maskComments(text, kind, path = '') {
  const blank = (s) => s.replace(/[^\r\n]/g, ' ');
  const template = TEMPLATE_COMMENTS.find(([ext]) => ext.test(path));
  let out = template ? text.replace(template[1], blank) : text;
  out = out.replace(/<!--[\s\S]*?-->/g, blank);
  out = out.replace(/(^|[\s;{}(),=>])\/\*[\s\S]*?\*\//g, (m, before) => before + blank(m.slice(before.length)));
  if (kind !== 'css') out = out.replace(/(^|[\s;{}(),])\/\/[^\r\n]*/gm, (m, before) => before + blank(m.slice(before.length)));
  return out;
}

// The index of the brace that closes the one at `at`, or -1. Strings and template literals are skipped; an apostrophe in
// JSX text ("Don't") is not a string.
function closeBrace(text, at, limit) {
  let depth = 0;
  for (let i = at; i < limit; i++) {
    const c = text[i];
    if (c === '{') depth++;
    else if (c === '}') {
      if (--depth === 0) return i;
    } else if (c === '`') {
      for (i++; i < limit && text[i] !== '`'; i++) {
        if (text[i] === '\\') i++;
        else if (text[i] === '$' && text[i + 1] === '{') {
          i = closeBrace(text, i + 1, limit);
          if (i < 0) return -1;
        }
      }
    } else if (c === '"' || (c === "'" && !/\p{L}/u.test(text[i - 1] || ''))) {
      let j = i + 1;
      while (j < limit && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      if (text[j] === c) i = j;
    }
  }
  return -1;
}

// The index of the quote that closes the one at `at`; a ${…} or {{…}} inside the value may hold quotes of its own.
function closeQuote(text, at, limit) {
  const q = text[at];
  for (let i = at + 1; i < limit; i++) {
    if (text[i] === q) return i;
    if ((text[i] === '$' && text[i + 1] === '{') || (text[i] === '{' && text[i + 1] === '{')) {
      const end = closeBrace(text, text[i] === '$' ? i + 1 : i, limit);
      if (end > 0) i = end;
    }
  }
  return -1;
}

// The elements of a source, flat and in document order: { name, attrs, parent, start, openEnd, innerEnd, end, closed }.
// It reads HTML, JSX and framework templates, tags inside a JSX attribute (render={…}) and inside template strings.
// A "<" that opens no tag (a comparison, a generic) is passed over.
export function parseMarkup(text, { js = false } = {}) {
  const elements = [];
  const styles = [];
  const NAME = /<([A-Za-z][\w.:-]*)/y;
  const CLOSE = /<\/([A-Za-z][\w.:-]*)?\s*>/y;
  const SPACE = /\s*/y;
  const at = (re, i) => {
    re.lastIndex = i;
    return re.exec(text);
  };
  const skip = (i) => at(SPACE, i)[0].length + i;

  const openTag = (lt, limit, strict) => {
    const m = at(NAME, lt);
    if (!m) return null;
    const name = m[1];
    if (strict) {
      if (TS_TYPE.test(name)) return null;
      if (/[\w$)\]]/.test(text[lt - 1] || '') && !HTML.has(name)) return null; // Array<Order>, useState<Filters>()
    }
    // In code, a bracket opens an attribute only as an Angular binding with a value: [src]="…", (click)="…", [(ngModel)]="…".
    const ATTR = strict ? /[A-Za-z_$@:][\w:.@$-]*|[*#][A-Za-z][\w-]*|(?:\[\([^\s"'`<>=()[\]]+\)\]|\[[^\s"'`<>=()[\]]+\]|\([^\s"'`<>=()[\]]+\))(?=\s*=\s*["'])/y : /[@:#*[(.\w$-][^\s=>"'`{}/]*/y;
    const attrs = [];
    let i = lt + m[0].length;
    for (;;) {
      i = skip(i);
      if (i >= limit) return null;
      const c = text[i];
      if (c === '>') return { name, attrs, end: i + 1, selfClosing: false };
      if (c === '/') {
        if (text[i + 1] === '>') return { name, attrs, end: i + 2, selfClosing: true };
        return null;
      }
      if (c === '{' || (c === '$' && text[i + 1] === '{')) {
        const open = c === '$' ? i + 1 : i;
        const end = closeBrace(text, open, limit);
        if (end < 0) return null;
        attrs.push({ name: '{}', kind: 'spread', value: text.slice(open + 1, end), start: i, from: open + 1 });
        i = end + 1;
        continue;
      }
      if (c === '<' && /[%?]/.test(text[i + 1])) {
        const end = text.indexOf(text[i + 1] + '>', i);
        if (end < 0 || end > limit) return null;
        attrs.push({ name: '{}', kind: 'spread', value: text.slice(i, end), start: i, from: i });
        i = end + 2;
        continue;
      }
      const a = at(ATTR, i);
      if (!a) return null;
      const attr = { name: a[0], kind: 'bare', value: '', start: i, from: i };
      i += a[0].length;
      const eq = skip(i);
      if (text[eq] === '=') {
        const v = skip(eq + 1);
        attr.from = v + 1;
        if (text[v] === '"' || text[v] === "'") {
          const end = closeQuote(text, v, limit);
          if (end < 0) return null;
          attr.value = text.slice(v + 1, end);
          attr.kind = /\$\{|\{\{|<%|<\?|@\{/.test(attr.value) ? 'mixed' : 'static';
          i = end + 1;
        } else if (text[v] === '{') {
          const end = closeBrace(text, v, limit);
          if (end < 0) return null;
          attr.value = text.slice(v + 1, end);
          attr.kind = 'expr';
          i = end + 1;
        } else {
          const bare = at(/[^\s>"'`=<]+/y, v);
          if (!bare) return null;
          attr.value = bare[0];
          attr.kind = 'static';
          attr.from = v;
          i = v + bare[0].length;
        }
      }
      attrs.push(attr);
    }
  };

  const parse = (from, limit, host, strict) => {
    const stack = [];
    const finish = (el, innerEnd, end) => {
      el.innerEnd = innerEnd;
      el.end = end;
      el.closed = true;
    };
    let i = from;
    while (i < limit) {
      const lt = text.indexOf('<', i);
      if (lt < 0 || lt >= limit) break;
      const close = at(CLOSE, lt);
      if (close) {
        const k = stack.findLastIndex((el) => el.name === close[1]);
        if (k >= 0) finish(stack.splice(k)[0], lt, lt + close[0].length);
        i = lt + close[0].length;
        continue;
      }
      const tag = openTag(lt, limit, strict);
      if (!tag) {
        i = lt + 1;
        continue;
      }
      if (IMPLIED_END.has(tag.name) && stack.length && stack.at(-1).name === tag.name) finish(stack.pop(), lt, lt);
      const el = { name: tag.name, attrs: tag.attrs, parent: stack.at(-1) || host, children: [], start: lt, openEnd: tag.end, innerEnd: tag.end, end: tag.end, closed: false };
      elements.push(el);
      if (el.parent) el.parent.children.push(el);
      for (const attr of el.attrs) {
        if (attr.kind === 'expr' && /<[A-Za-z]/.test(attr.value)) parse(attr.from, attr.from + attr.value.length, el, true);
      }
      i = tag.end;
      if (tag.selfClosing || VOID.has(tag.name)) {
        el.closed = true;
        continue;
      }
      if (!strict && /^(?:script|style)$/i.test(tag.name)) {
        const end = text.toLowerCase().indexOf(`</${tag.name.toLowerCase()}`, i);
        const stop = end < 0 || end > limit ? limit : end;
        if (/^style$/i.test(tag.name)) styles.push([i, stop]);
        else parse(i, stop, el, true);
        finish(el, stop, Math.min(limit, text.indexOf('>', stop) + 1 || limit));
        i = el.end;
        continue;
      }
      stack.push(el);
    }
  };
  parse(0, text.length, null, js);
  return { elements, styles };
}

// The CSS declarations between two positions: { selector, prop, value, at }, with nesting (SCSS, media queries).
export function cssDeclarations(text, from = 0, to = text.length) {
  const out = [];
  const selectors = [];
  let start = from;
  let paren = 0;
  const flush = (end) => {
    const raw = text.slice(start, end);
    const colon = raw.indexOf(':');
    if (selectors.length && colon > 0) {
      const prop = raw.slice(0, colon).trim().toLowerCase();
      if (/^-{0,2}[a-z][\w-]*$/.test(prop)) out.push({ selector: selectors.join(' '), prop, value: raw.slice(colon + 1).trim(), at: start + raw.search(/\S/) });
    }
  };
  for (let i = from; i < to; i++) {
    const c = text[i];
    if (c === '"' || c === "'") {
      const end = text.indexOf(c, i + 1);
      if (end > 0 && end < to && !text.slice(i, end).includes('\n')) i = end;
    } else if (c === '(') paren++;
    else if (c === ')') paren = Math.max(0, paren - 1);
    else if (paren) continue;
    else if (c === '{') {
      selectors.push(text.slice(start, i).trim());
      start = i + 1;
    } else if (c === ';') {
      flush(i);
      start = i + 1;
    } else if (c === '}') {
      flush(i);
      selectors.pop();
      start = i + 1;
    }
  }
  return out;
}

// ------------------------------------------------------------------ reading one element

const LITERAL = /'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"|`((?:\\.|[^`\\])*)`/g;
const literals = (code) => Array.from(code.matchAll(LITERAL), (m) => (m[1] ?? m[2] ?? m[3]).replace(/\$\{[^}]*\}/g, ' '));

// An attribute by any of its spellings: aria-label, :aria-label, v-bind:aria-label, [attr.aria-label], [aria-label].
const plainName = (name) => name.replace(/^(?::|v-bind:|\[(?:attr\.)?)/, '').replace(/\]$/, '');
const attr = (el, ...names) => el.attrs.find((a) => names.includes(plainName(a.name)));
const staticValue = (a) => {
  if (!a) return null;
  if (a.kind === 'static') return /^[:[]|^v-bind:/.test(a.name) ? null : a.value;
  if (a.kind === 'bare') return '';
  const one = a.kind === 'expr' && a.value.trim().match(/^(['"`])([^'"`$]*)\1$/);
  return one ? one[2] : null;
};
const isSpread = (a) => a.kind === 'spread' || a.name === 'v-bind';
const hasSpread = (el) => el.attrs.some(isSpread);
const CLICK = /^(?:onClick|onclick|@click|v-on:click|\(click\)|on:click)(?:$|[.|])/;
const OFF_ELEMENT = /^@click(?:\.[^.]+)*\.(?:outside|away|window|document)(?:\.|$)/;
const clickOf = (el) => el.attrs.find((a) => CLICK.test(a.name) && !OFF_ELEMENT.test(a.name));

function* ancestors(el) {
  for (let n = el.parent; n; n = n.parent) yield n;
}

// The classes of an element: [{ token, base, variants }], and whether that is all of them (`sure`): a class that comes
// from a variable or a prop is not known here.
function classesOf(el) {
  const tokens = [];
  let sure = !hasSpread(el);
  for (const a of el.attrs) {
    if (!/^(?:class|className|ngClass)$/.test(plainName(a.name))) continue;
    const bound = a.kind === 'expr' || plainName(a.name) !== a.name;
    const sources = bound ? literals(a.value) : [a.value.replace(/\$\{[^}]*\}|\{\{[\s\S]*?\}\}|<[%?][\s\S]*?[%?]>/g, ' ')];
    if (a.kind === 'mixed') sure = false;
    if (bound && a.value.replace(LITERAL, '').replace(/\b(?:cn|clsx|cx|twMerge|classNames|classnames)\b|[\s(),]/g, '')) sure = false;
    for (const token of sources.join(' ').split(/\s+/)) {
      if (!token) continue;
      const parts = token.split(/:(?![^[]*\])/);
      const base = parts.pop().replace(/^!|!$/g, '');
      tokens.push({ token, base, variants: parts });
    }
  }
  return { tokens, sure, has: (re) => tokens.some((t) => re.test(t.base)) };
}

const inner = (text, el) => (el.closed ? text.slice(el.openEnd, el.innerEnd) : '');

// The element's own words: text outside its child elements and outside {…} expressions. `dynamic` says whether an
// expression stands beside them.
function ownText(text, el) {
  let words = '';
  let dynamic = false;
  let depth = 0;
  let i = el.openEnd;
  const take = (to) => {
    for (; i < to; i++) {
      const c = text[i];
      if (c === '{') {
        depth++;
        dynamic = true;
      } else if (c === '}') depth = Math.max(0, depth - 1);
      else if (!depth) words += c;
    }
  };
  for (const child of el.children) {
    if (child.start < el.openEnd) continue; // inside an attribute
    take(child.start);
    if (!depth) words += ' ';
    i = child.end;
  }
  take(el.innerEnd);
  if (/<[%?]/.test(words)) dynamic = true;
  return { words: words.replace(/<[%?][\s\S]*?[%?]>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim(), dynamic };
}

const inCode = (el) => /^(?:script|style)$/i.test(el.name);

// ------------------------------------------------------------------ rules

const OVERLAY_NAME = /Popover|Dropdown|Menu|Dialog|Modal|Toast|Tooltip|Sheet|Drawer|Select|Combobox|HoverCard|Command|^dialog$/;
const OVERLAY_ROLE = /^(?:dialog|alertdialog|menu|listbox|tooltip|status|alert)$/;
const isOverlay = (el) => {
  for (let n = el; n; n = n.parent) {
    if (OVERLAY_NAME.test(n.name) || OVERLAY_ROLE.test(staticValue(attr(n, 'role')) || '') || attr(n, 'popover')) return true;
    if (classesOf(n).has(/^(?:fixed|absolute)$/)) return true;
  }
  return false;
};
// The outermost element of a template string: what the code before it writes to, as in $('#toast').innerHTML = `<div …>`.
const writtenToOverlay = (file, el) => {
  const chain = [el, ...ancestors(el)];
  const code = chain.findIndex(inCode);
  const root = code > 0 ? chain[code - 1] : chain.at(-1);
  return /toast|snackbar|menu|dialog|modal|popover|tooltip/i.test(file.masked.slice(file.masked.lastIndexOf('\n', root.start) + 1, root.start));
};
const FIELD_WRAPPER = /^(?:label|Label|FormItem|Field|FormControl|Form\.Item|FormField|InputLabel|el-form-item|a-form-item|mat-form-field)$/;
const ICON_PACKAGE = /from\s+['"](lucide-react|lucide-vue-next|@lucide\/[a-z]+|@ant-design\/icons|@mui\/icons-material|@element-plus\/icons-vue|@heroicons\/(?:react|vue)|react-icons|@tabler\/icons-react|@phosphor-icons\/react|@fortawesome\/[a-z-]+)(?:\/[^'"]*)?['"]/g;
const EMOJI = /\p{Extended_Pictographic}/u;
const hasEmoji = (s) => EMOJI.test(s.replace(/[©®™]/g, ''));
const GREETING = /\bgood (?:morning|afternoon|evening)\b|\bwelcome back\b|xin chào|chào mừng|早上好|下午好|欢迎回来/i;
const VAGUE = /\bare you (?:really )?sure(?: (?:that )?you want to (?:continue|proceed|do this|(?:delete|remove|cancel) (?:this|it)(?: (?:item|record|entry|row))?))?\s*\?|bạn có chắc(?: chắn)?(?: muốn (?:xóa|xoá|tiếp tục))?(?: (?:mục|bản ghi) này)?(?: không)?\s*\?/i;
const FORMATTER = /\b(?:format(?:Money|Currency|Number|Amount|Price)|toCurrency)\s*\(|\.toFixed\(|Intl\.NumberFormat|style:\s*['"]currency['"]|\|\s*currency\b/;
// The same without a helper: a money field printed with toLocaleString or toFixed, or a value beside a currency sign.
const AMOUNT = /(?:total|amount|price|balance|revenue|cost|salary|debit|credit)\w*\)?\??\.to(?:LocaleString|Fixed)\(|\}\s*(?:₫|€|£|¥|₩|₹|zł|kr|VND|USD|EUR)(?![\w])/i;
const RIGHT = /^(?:text-(?:right|end)|justify-end|num\w*|.*(?:numeric|amount|money|right|-end).*)$/i;
const CHROMATIC = 'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';

// A gradient whose colours change at repeated positions is a segmented bar, not a blend; the audit measures those.
const isBlend = (value) => /(?:linear|radial)-gradient\(/.test(value) && !/(\d+(?:\.\d+)?%|\d+px)\s*,[^,]*\s(?:0|\1)(?:\s|,|\))/.test(value);

function elementRules(file, report) {
  const { text, elements } = file;
  const forIds = new Set(Array.from(text.matchAll(/\b(?:for|htmlFor)=(?:\{\s*)?["'`]([^"'`]+)["'`]/g), (m) => m[1]));
  const asks = /confirm|dialog|modal|undo/i.test(file.masked);
  const hasTable = elements.some((el) => /^(?:table|Table|DataTable|DataGrid|el-table|a-table|v-data-table(?:-server)?)$/.test(el.name));

  for (const el of elements) {
    if (inCode(el)) continue;
    const cls = classesOf(el);
    const role = staticValue(attr(el, 'role'));
    const own = ownText(text, el);
    const here = (rule, extra) => report(rule, el.start, extra);

    // --- data
    const click = clickOf(el);
    if (click && !asks) {
      const call = click.value.match(/(?:^|[^\w.])(?:(handle|do)?_?(delete|destroy|terminate|purge)\w*|\w+(?:Service|Api|Store)?\.(?:delete|destroy)\w*)\s*(?:\(|$)/i);
      if (call && !/\bon(?:Delete|Destroy|Remove)\b/.test(click.value)) here('delete-without-confirm');
    }
    const disabled = el.attrs.find((a) => /^(?::|v-bind:|\[)?disabled\]?$/.test(a.name));
    if (disabled && /^(?:button|Button|LoadingButton|el-button|a-button|v-btn)$/.test(el.name) && !/^(?:reset|discard|cancel|clear|undo|revert)\b/i.test(own.words)) {
      if (/!\s*(?:[\w$]+(?:\.|\?\.))*(?:isValid|isDirty|valid|dirty|canSubmit|formValid|isFormValid)\b|\bform\w*\.(?:invalid|pristine)\b/.test(disabled.value)) here('save-disabled-before-submit');
    }

    // --- states
    const hidden = attr(el, 'hidden');
    if (hidden && el.name === el.name.toLowerCase() && !file.project.hiddenReset && staticValue(hidden) !== 'until-found') {
      const display = cls.tokens.find((t) => !t.variants.length && /^(?:flex|grid|block|table|contents|inline-(?:flex|grid|block))$/.test(t.base));
      if (display) here('hidden-overridden', `"${display.token}" beats the hidden attribute. Add [hidden] { display: none !important } to the page, or toggle the hidden class instead`);
    }

    // --- a11y
    if (isNameless(file, el, own)) here('icon-button-name');
    if (click && /^(?:div|span|p|li|tr|td|section|article|img|svg|h[1-6]|TableRow|TableCell|Card)$/.test(el.name)) {
      const swallow = /^(?:\(?\s*\w*\s*\)?\s*=>\s*)?\{?\s*(?:\$?\w+\.(?:stopPropagation|preventDefault)\(\)\s*;?\s*)*\}?$/.test(click.value.trim());
      const reachable = attr(el, 'role', 'tabindex', 'tabIndex', 'aria-hidden') || hasSpread(el) || el.attrs.some((a) => /key(?:down|up|press)/i.test(a.name));
      const control = /<(?:a|button|input|Link|NavLink|RouterLink|router-link|Button|Checkbox|summary)\b|flexRender/.test(inner(text, el));
      const backdrop = cls.has(/^inset-0$/) || cls.has(/overlay|backdrop/);
      const inLabel = [...ancestors(el)].some((n) => /^(?:label|button|a|Button|Link)$/.test(n.name));
      if (!swallow && !reachable && !control && !backdrop && !inLabel) {
        here('click-without-keyboard', /^(?:tr|TableRow)$/.test(el.name) ? 'Put a link to the record in the first cell, so the keyboard can open the row too' : undefined);
      }
    }
    if (el.name === 'img' && !attr(el, 'alt') && !hasSpread(el) && role !== 'presentation' && role !== 'none') here('img-alt');
    fieldRules(file, el, { here, forIds });
    const tab = attr(el, 'tabindex', 'tabIndex');
    if (tab && /^\s*[1-9]\d*\s*$/.test(tab.value)) here('positive-tabindex');
    if ((el.name === 'dialog' || role === 'dialog' || role === 'alertdialog') && !attr(el, 'aria-label', 'aria-labelledby') && !hasSpread(el)) here('dialog-name');
    const bare = cls.tokens.find((t) => /^outline-(?:none|hidden)$/.test(t.base));
    if (bare && cls.sure && /^(?:input|button|a|select|textarea|Input|Button|Textarea|Link)$/.test(el.name)) {
      const ring = cls.tokens.some((t) => t.variants.some((v) => /focus/.test(v)) && /^(?:ring|border|shadow|bg|underline|outline)(?:-|$)/.test(t.base) && !/^outline-(?:none|hidden)$|^ring-0$/.test(t.base));
      const wrapped = [...ancestors(el)].slice(0, 2).some((n) => classesOf(n).tokens.some((t) => t.variants.some((v) => /focus/.test(v))));
      if (!ring && !wrapped && !file.project.focusStyle) here('focus-ring-removed');
    }

    // --- layout
    if (/^(?:td|TableCell)$/.test(el.name) && el.closed) {
      const code = inner(text, el);
      if (cls.sure && (FORMATTER.test(code) || AMOUNT.test(code)) && !/<\w/.test(code) && !cls.has(RIGHT) && !attr(el, 'align', 'numeric', 'isNumeric', 'style')) here('numeric-align');
      const lines = el.children.filter((c) => c.start >= el.openEnd && /^(?:div|p)$/.test(c.name) && c.closed && inner(text, c).trim());
      const control = /<(?:input|select|textarea|Input|Select|Textarea|Combobox)\b/.test(code);
      const alternate = lines.some((c) => classesOf(c).has(/^(?:hidden|sr-only)$|^text-(?:red|destructive|danger)/));
      const oneLine = classesOf(el).has(/^flex$/) || lines.some((c) => classesOf(c).has(/^(?:inline|inline-block|inline-flex|float-)/));
      if (lines.length > 1 && !control && !alternate && !oneLine && !attr(el, 'colspan', 'colSpan')) here('table-row-two-line');
    }
    if (cls.has(/^min-h-(?:screen|dvh|svh)$/) && cls.has(/^overflow-(?:y-)?(?:auto|scroll)$/)) here('sticky-inert', 'min-h-screen grows with its content, so overflow-y-auto never scrolls and sticky bars inside it do not stick: use h-screen, or drop the overflow');
    if (cls.has(/^sticky$/) && cls.has(/^top-/)) {
      const box = [...ancestors(el)].find((n) => classesOf(n).has(/^overflow-(?:x-|y-)?(?:auto|scroll|hidden)$/));
      const wrap = box && classesOf(box);
      if (wrap && wrap.sure && !wrap.has(/^(?:h-|max-h-|flex-1|min-h-0|inset|fixed|absolute|size-)/) && !attr(box, 'style')) here('sticky-inert');
    }
    const isButton = /^(?:button|Button|el-button|a-button|v-btn)$/.test(el.name) || role === 'button';
    if (isButton && hasTable && /^(?:load(?: \d+)? more|xem thêm|tải thêm|加载更多)/i.test(own.words)) here('pagination');

    // --- tells
    tellRules(file, el, { cls, own, here });
  }
}

const NAME_ATTRS = ['aria-label', 'aria-labelledby', 'title', 'label', 'tooltip', 'children', 'v-text', 'v-html', 'innerHTML', 'innerText', 'textContent', 'dangerouslySetInnerHTML', 'aria-hidden', 'asChild', 'as-child', 'v-tooltip'];

// An icon-only control nobody named. Anything that may carry a name (a spread, an expression, a tooltip around it, an
// Ant Design icon, which names itself) counts as named.
function isNameless(file, el, own) {
  const { text } = file;
  const control = /^(?:button|Button|IconButton|el-button|a-button|v-btn)$/.test(el.name) || (/^(?:a|Link|NavLink|RouterLink|router-link)$/.test(el.name) && attr(el, 'href', 'to')) || staticValue(attr(el, 'role')) === 'button';
  if (!control || !el.closed || hasSpread(el) || attr(el, ...NAME_ATTRS)) return false;
  if (el.parent && /Tooltip/i.test(el.parent.name)) return false;
  const children = el.children.filter((c) => c.start >= el.openEnd);
  if (!children.length) return /^(?:el-button|v-btn)$/.test(el.name) && Boolean(attr(el, 'icon')) && !own.words && !own.dynamic;
  if (own.words || own.dynamic) return false;
  const named = (n) => {
    if (attr(n, 'aria-label', 'aria-labelledby', 'title', 'alt', 'label') || hasSpread(n)) return true;
    if (file.antIcons && /(?:Outlined|Filled|TwoTone)$/.test(n.name)) return true;
    const t = ownText(text, n);
    if ((t.words && !/^(?:style|defs)$/.test(n.name)) || t.dynamic) return true;
    return n.children.some(named);
  };
  const isIcon = (n) => /^(?:svg|i|img)$/.test(n.name) || /Icon$|^Icon/.test(n.name) || file.iconNames.has(n.name) || (n.name === 'span' && classesOf(n).has(/icon|^fa|^mdi|^bi|^ti/)) || /^(?:el-icon|v-icon|mat-icon)$/.test(n.name);
  return children.every((c) => isIcon(c) && !named(c));
}

function fieldRules(file, el, { here, forIds }) {
  if (!/^(?:input|textarea|Input|Textarea)$/.test(el.name)) return;
  const type = attr(el, 'type');
  const kind = type ? staticValue(type) : 'text';
  const placeholder = attr(el, 'placeholder');
  const wrapped = [...ancestors(el)].some((n) => FIELD_WRAPPER.test(n.name));
  if (placeholder && !(placeholder.kind === 'static' && !placeholder.value.trim()) && !wrapped && !hasSpread(el) && !attr(el, 'aria-label', 'aria-labelledby', 'title', 'label')) {
    const id = attr(el, 'id');
    const known = id ? staticValue(id) : null;
    if ((!id || (known !== null && !forIds.has(known))) && !/^(?:hidden|submit|button|checkbox|radio|file)$/.test(kind || '')) here('placeholder-label');
  }
  if (/^(?:input|Input)$/.test(el.name) && kind === 'text') {
    const field = [...ancestors(el)].find((n) => /^(?:FormField|Controller|Field)$/.test(n.name) && attr(n, 'name'));
    const register = el.attrs.map((a) => a.kind === 'spread' && a.value.match(/register\(\s*['"`]([^'"`]+)['"`]/)).find(Boolean);
    const names = [attr(el, 'name'), attr(el, 'id'), attr(el, 'autocomplete', 'autoComplete'), field && attr(field, 'name')].map(staticValue).concat(register ? register[1] : null).filter(Boolean);
    const leaf = names.map((n) => n.split('.').pop());
    if (leaf.some((n) => /^(?:\w*[-_a-z])?e-?mail(?:-?address)?$/i.test(n))) here('input-type', 'Set type="email"');
    else if (leaf.some((n) => /^(?:\w*[-_a-z])?(?:phone|mobile|tel)(?:-?(?:number|no))?$/i.test(n))) here('input-type', 'Set type="tel"');
  }
}

function tellRules(file, el, { cls, own, here }) {
  const { text } = file;
  const carriesLabel = (n) => /^(?:button|a|h[1-6]|th|label|option|li|Button|Link|NavLink|TabsTrigger|Badge|MenuItem|DropdownMenuItem|TableHead)$/.test(n.name);
  const dark = (t) => t.variants.includes('dark');
  const upper = cls.tokens.find((t) => t.base === 'uppercase' && !t.variants.some((v) => /^(?:first-letter|first-line|file|placeholder)$/.test(v)));
  if (upper) {
    const letters = (own.words.match(/\p{L}/gu) || []).length;
    if (!cls.has(/^rounded-full$/) && (own.dynamic || letters === 0 || letters >= 4)) here('uppercase-text');
  }
  if (cls.has(/^bg-gradient-to-|^bg-(?:linear|radial)(?:-|$)/) && !cls.has(/skeleton|shimmer|animate-/)) here('no-gradient');
  if (cls.tokens.some((t) => /^backdrop-blur(?!-none)/.test(t.base))) here('no-backdrop-blur');
  const atRest = (t) => t.variants.every((v) => /^(?:dark|light|sm|md|lg|xl|2xl|min-|max-)/.test(v));
  const control = /^(?:button|input|select|textarea|a|kbd|img)$|Button|Input|Checkbox|Switch|Radio|Tab|Toggle|Slider|Trigger|Thumb|Item$/.test(el.name) || cls.tokens.some((t) => /^(?:size|h)-(?:\d|1[0-2])$/.test(t.base) && atRest(t));
  if (!control && cls.tokens.some((t) => /^shadow(?:-(?:2xs|xs|sm|md|lg|xl|2xl))?$/.test(t.base) && atRest(t))) {
    const surface = cls.has(/^(?:border|rounded(?:-|$)|bg-(?:white|card|background|surface))/) || /^(?:Card|section|article|aside)$/.test(el.name);
    if (surface && !isOverlay(el) && !writtenToOverlay(file, el)) here('surface-shadow');
  }
  if (cls.tokens.some((t) => t.variants.some((v) => /^(?:group-)?hover$/.test(v)) && /^-translate-y-|^scale-(?:1\d\d|\[1)|^shadow-(?:md|lg|xl|2xl)$/.test(t.base))) here('hover-lift');
  const round = !file.project.radiusCapped && cls.tokens.find((t) => /^rounded(?:-[a-z]{1,2})?-(?:xl|2xl|3xl|4xl)$/.test(t.base) || (/^rounded(?:-[a-z]{1,2})?-\[(\d+)px\]$/.test(t.base) && (+t.base.match(/\[(\d+)/)[1] > 8 && +t.base.match(/\[(\d+)/)[1] < 100)));
  if (round) here('radius-scale', `${round.token} is above 8px: use 4px on controls, 6px on cards and 8px on dialogs`);
  if (/^(?:aside|nav|Sidebar\w*)$/.test(el.name) && cls.tokens.some((t) => !dark(t) && /^bg-(?:slate|gray|zinc|neutral|stone|indigo|blue)-(?:800|900|950)$/.test(t.base))) here('navy-sidebar-indigo-accent');

  const labelled = [...['title', 'label', 'icon', 'heading'].map((n) => attr(el, n)).filter((a) => a && a.kind !== 'expr').map((a) => a.value)];
  if ((carriesLabel(el) || [...ancestors(el)].slice(0, 3).some((n) => carriesLabel(n) || n.name === 'nav')) && hasEmoji(own.words)) here('emoji-icon');
  else if (/^[A-Z]/.test(el.name) && labelled.some(hasEmoji)) here('emoji-icon');

  if (/^h[1-3]$|(?:Header|Heading|Title)$/.test(el.name)) {
    const nested = el.children.some((c) => /^h[1-3]$|(?:Header|Heading|Title)$/.test(c.name));
    const said = el.attrs.map((a) => a.value).join(' ') + (nested ? '' : ' ' + inner(text, el));
    if (GREETING.test(said)) here('greeting-header');
  }
  if (/^(?:PieChart|RadialBarChart|Doughnut|DoughnutChart|DonutChart|PolarArea|Gauge|GaugeChart|VictoryPie|ResponsivePie)$/.test(el.name) || (el.name === 'Pie' && ![...ancestors(el)].some((n) => n.name === 'PieChart'))) here('pie-donut-gauge');
  if (/^[XY]Axis$/.test(el.name)) {
    const hide = attr(el, 'hide');
    if (hide && (hide.kind === 'bare' || hide.value.trim() === 'true')) here('decorative-chart');
  }
  const previews = el.children.filter((c) => /^(?:button|Button|option)$/.test(c.name) && /^(?:empty|loading|error)$/i.test(ownText(text, c).words));
  if (new Set(previews.map((c) => ownText(text, c).words.toLowerCase())).size > 1) here('demo-state-switcher');
}

// Rules that read code, not elements.
function codeRules(file, report) {
  const { masked, kind } = file;
  const each = (re, rule, extra) => {
    for (const m of masked.matchAll(re)) report(rule, m.index + (m[0].length - m[0].trimStart().length), extra);
  };
  if (kind === 'css') return;
  for (const m of masked.matchAll(new RegExp(VAGUE.source, 'giu'))) report('vague-confirm', m.index);
  for (const m of masked.matchAll(/\.toLocale(?:Date|Time)?String\(\s*(?:undefined\b[^)]*|\[\][^)]*)?\)/g)) {
    if (!/\bdata-[\w-]+=\{?[^{}"]*$/.test(masked.slice(masked.lastIndexOf('\n', m.index) + 1, m.index))) report('format-without-locale', m.index); // a data-* key is not shown
  }
  each(/new Intl\.(?:Number|DateTime|RelativeTime)Format\(\s*(?:undefined\b|\[\]|\))/g, 'format-without-locale');
  const glued = 'Format money with Intl.NumberFormat(locale, { style: "currency", currency }) instead of a symbol and toFixed';
  each(/(?:\$\$|[€£¥₫₹]\$?)\{[^{}]*\.toFixed\(|['"][$€£¥₫₹]\s?['"]\s*\+[^;\n]{0,60}\.toFixed\(/g, 'format-without-locale', glued);
  if (kind === 'js') {
    for (const m of masked.matchAll(/>[^<>{}`]*\$\{[^{}]*\.toFixed\(/g)) {
      const before = masked.slice(masked.lastIndexOf('\n', m.index) + 1, m.index);
      if ((before.match(/`/g) || []).length % 2 === 0) report('format-without-locale', m.index + m[0].indexOf('$'), glued);
    }
  }
  each(/\.disabled\s*=\s*!\s*[^;\n]*(?:checkValidity\(|\b(?:isValid|valid)\b)/g, 'save-disabled-before-submit');
  if (/text\/csv/i.test(masked)) {
    const join = masked.match(/\.join\(\s*(['"`])(?:,|;|\\t)\1\s*\)/);
    const quotes = /replace(?:All)?\(\s*(?:\/"\/g|['"`]"['"`])/.test(masked);
    const formula = /\[[^\]\n]*=[^\]\n]*[+@][^\]\n]*\]|\[\s*['"]=['"]/.test(masked);
    if (join && !quotes) report('csv-escaping', join.index, 'Quote each field and double the quotes inside it, or a comma in a name shifts every column after it');
    else if (join && !formula) report('csv-escaping', join.index, 'Put an apostrophe before text that starts with = + - @ (not before numbers), or Excel runs it as a formula');
  }
  const query = masked.match(/\b(?:useQuery|useInfiniteQuery|useSWR|useAsyncData|useLazyQuery)\s*(?:<[^>()]*>)?\(/);
  if (query && file.elements.some((el) => /^(?:table|Table|DataTable|DataGrid|el-table|a-table|v-data-table(?:-server)?)$/.test(el.name))) {
    const missing = [];
    if (!/\b(?:is\w*Error|\w*[eE]rror\w*|throwOnError)\b/.test(masked)) missing.push('error (what failed, with Retry)');
    if (!/\b(?:is(?:Loading|Pending|Fetching)|loading|pending|Skeleton\w*|\w+Skeleton|Suspense|Spinner)\b|aria-busy/.test(masked)) missing.push('loading (skeleton rows)');
    if (!/\.length\s*(?:===?|<|>|\?|&&)|!\s*[\w$.?]+\.length\b|\b\w*[eE]mpty\w*\b|\bno(?:Rows|Data)\w*\b|no-data|\bNo [a-z]+/.test(masked)) missing.push('empty (what belongs here, with its next action)');
    if (missing.length) report('missing-state', query.index, `Add the missing state${missing.length > 1 ? 's' : ''}: ${missing.join('; ')}`);
  }
  if (/chart|echarts|series/i.test(masked)) each(/\btype:\s*['"](?:pie|doughnut|donut|polarArea|gauge|radialBar)['"]/g, 'pie-donut-gauge');
  each(/\b(?:icon|emoji):\s*['"`](?=\p{Extended_Pictographic})/gu, 'emoji-icon');

  // One tint per status: five or more hues in "bg-x-100 text-x-700" pairs close together.
  const pairs = Array.from(masked.matchAll(new RegExp(`\\bbg-(${CHROMATIC})-(?:50|100|200)\\b[^'"\`\\n]*\\btext-\\1-(?:600|700|800|900)\\b`, 'g')));
  const hues = new Set(pairs.map((m) => m[1]));
  if (hues.size >= 5 && file.lineOf(pairs.at(-1).index) - file.lineOf(pairs[0].index) < 60) {
    report('rainbow-status', pairs[0].index, `${hues.size} hues (${[...hues].join(', ')}): map every status to five tones: neutral, info, success, warning, danger`);
  }
  // Style objects: style={{ … }}, sx={{ … }}, styled components.
  if (JS_FILE.test(file.path) || kind === 'markup') {
    each(/\btextTransform:\s*['"]uppercase['"]/g, 'uppercase-text');
    each(/\bbackdropFilter:\s*['"`](?!none)/g, 'no-backdrop-blur');
    each(/\bbackground(?:Image)?:\s*['"`](?:linear|radial)-gradient\(/g, 'no-gradient');
  }
}

function cssRules(file, report) {
  const ranges = file.kind === 'css' ? [[0, file.masked.length]] : file.styles;
  const decls = ranges.flatMap(([from, to]) => cssDeclarations(file.masked, from, to));
  for (const d of decls) {
    if (d.prop === 'text-transform' && /^uppercase/.test(d.value)) report('uppercase-text', d.at);
    if (/^(?:-webkit-)?backdrop-filter$/.test(d.prop) && !/^none/.test(d.value) && !d.prop.startsWith('-')) report('no-backdrop-blur', d.at);
    if (/^background(?:-image)?$/.test(d.prop) && isBlend(d.value) && !/skeleton|shimmer|loading|placeholder|\bsk\b/i.test(d.selector)) report('no-gradient', d.at);
    if (/^background(?:-image)?$/.test(d.prop) && /conic-gradient\(/.test(d.value)) report('pie-donut-gauge', d.at);
    const radius = /^border(?:-[a-z]+-[a-z]+)?-radius$/.test(d.prop) && d.value.match(/^(\d*\.?\d+)(px|rem)/);
    if (radius && !file.project.radiusCapped) {
      const px = radius[1] * (radius[2] === 'rem' ? 16 : 1);
      if (px > 8 && px < 100) report('radius-scale', d.at, `${radius[0]} is above 8px: use 4px on controls, 6px on cards and 8px on dialogs`);
    }
    if (d.prop === 'outline' && /^(?:none|0)\b/.test(d.value) && /:focus(?!-visible|-within|:not)/.test(d.selector)) {
      const same = decls.some((o) => o !== d && o.selector === d.selector && /^(?:box-shadow|border(?:-color)?|background(?:-color)?|text-decoration)$/.test(o.prop));
      if (!same && !file.project.focusStyle) report('focus-ring-removed', d.at);
    }
  }
}

// ------------------------------------------------------------------ one file, then the project

const readText = (path) => readFileSync(path, 'utf8').replace(/^\uFEFF/, '');

export function readSource(path, text) {
  const kind = CSS_FILE.test(path) ? 'css' : JS_FILE.test(path) ? 'js' : 'markup';
  const masked = maskComments(text, kind, path);
  const { elements, styles } = kind === 'css' ? { elements: [], styles: [] } : parseMarkup(masked, { js: kind === 'js' });
  const starts = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  const lineOf = (index) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= index) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  const icons = Array.from(masked.matchAll(ICON_PACKAGE), (m) => ({ name: m[1].replace(/^@fortawesome\/.*/, '@fortawesome').replace(/^@lucide\/.*/, 'lucide'), at: m.index }));
  // Names imported from an icon package: <Trash2 /> is an icon, <OrderTotal /> is not.
  const iconNames = new Set(
    Array.from(masked.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g))
      .filter((m) => new RegExp(ICON_PACKAGE.source).test(`from '${m[2]}'`))
      .flatMap((m) => m[1].split(',').map((n) => n.trim().split(/\s+as\s+/).pop()))
      .filter(Boolean)
  );
  return { path, text: masked, raw: text, masked, kind, elements, styles, lineOf, columnOf: (index) => index - starts[lineOf(index) - 1] + 1, icons, iconNames, antIcons: icons.some((i) => i.name === '@ant-design/icons') };
}

// What the whole project settles: Tailwind 4 and an own reset make [hidden] win, a theme may cap the radius scale, and a
// global :focus-visible style replaces a removed outline.
// A standalone HTML page counts for itself only: its <style> reaches no other page.
const cssOf = (s) => (s.kind === 'css' ? s.masked : s.styles.map(([a, b]) => s.masked.slice(a, b)).join('\n'));
const isPage = (s) => /\.html?$/i.test(s.path);
export function projectFacts(sources, packageJson = null, page = null) {
  const css = sources.filter((s) => !isPage(s) || s === page).map(cssOf).join('\n');
  const range = packageJson && { ...packageJson.dependencies, ...packageJson.devDependencies }.tailwindcss;
  const cdn = page && page.masked.match(/cdn\.tailwindcss\.com|@tailwindcss\/browser/);
  const tailwind4 = cdn ? cdn[0].startsWith('@') : /@import\s+(?:url\()?["']tailwindcss/.test(css) || Boolean(range && /^\D*(?:[4-9]|\d{2,})\b/.test(range));
  return {
    hiddenReset: tailwind4 || /\[hidden\][^{}]*\{[^}]*display:\s*none\s*!important/.test(css),
    radiusCapped: /--radius-xl:\s*(?:var\(--radius(?:-lg|-md)?\)|[0-8]px|0?\.[0-5]\d*rem)/.test(css),
    focusStyle: /(?:^|[\s,}])(?:\*|:where\([^)]*\))?:focus-visible\s*[,{]/.test(css),
  };
}

function ignoresOf(file) {
  const list = [];
  const template = TEMPLATE_COMMENTS.some(([ext]) => ext.test(file.path));
  for (const m of file.raw.matchAll(/eaui-ignore(-file)?\b[ \t]*([^\r\n]*)/g)) {
    const body = template ? m[2].split(/(?:--)?\}\}|#\}|\*@|%>|\{%-?\s*endcomment\s*-?%\}/, 1)[0] : m[2];
    const said = body.replace(/\s*(?:\*\/\s*\}?|--%?>|\?>)\s*.*$/, '').trim();
    const [, names, reason] = said.match(/^([\w-]+(?:\s*,\s*[\w-]+)*)\s*:\s*(\S.*)$/) || [];
    const rules = names ? names.split(',').map((n) => n.trim()) : [];
    const valid = rules.length > 0 && rules.every((r) => RULE.has(r));
    list.push({ at: m.index, line: file.lineOf(m.index), whole: Boolean(m[1]), rules, reason, valid });
  }
  return list;
}

// The findings of the given sources: [{ rule, level, severity, path, line, column, fix, ignored: reason | null }].
export function scanSources(sources, { packageJson = null, rules = RULES.map((r) => r.id) } = {}) {
  const project = projectFacts(sources, packageJson);
  const wanted = new Set(rules);
  const findings = [];
  for (const file of sources) {
    file.project = isPage(file) ? projectFacts(sources, packageJson, file) : project;
    const ignores = ignoresOf(file);
    const seen = new Set();
    const report = (rule, index, fix) => {
      const line = file.lineOf(index);
      const key = `${rule}:${line}`;
      if (!wanted.has(rule) || seen.has(key)) return;
      seen.add(key);
      const { level, severity } = RULE.get(rule);
      const ignore = ignores.find((g) => g.valid && g.rules.includes(rule) && (g.whole || g.line === line || g.line === line - 1));
      findings.push({ rule, level, severity, path: file.path, line, column: file.columnOf(index), fix: fix || RULE.get(rule).fix, ignored: ignore ? ignore.reason : null });
    };
    file.report = report;
    for (const g of ignores) if (!g.valid) report('ignore-without-reason', g.at);
    elementRules(file, report);
    codeRules(file, report);
    cssRules(file, report);
  }
  // A second icon set: reported where the smaller one is imported.
  const sets = new Map();
  for (const file of sources) for (const icon of file.icons) sets.set(icon.name, [...(sets.get(icon.name) || []), { file, at: icon.at }]);
  if (sets.size > 1) {
    const [main, ...others] = [...sets].sort((a, b) => b[1].length - a[1].length);
    for (const [name, uses] of others) {
      uses[0].file.report('icon-soup', uses[0].at, `${name} (${uses.length} import${uses.length === 1 ? '' : 's'}) next to ${main[0]} (${main[1].length}): keep one icon set`);
    }
  }
  const order = (f) => LEVELS.indexOf(f.level) * 1000 + RULES.findIndex((r) => r.id === f.rule);
  return findings.sort((a, b) => order(a) - order(b) || (a.path < b.path ? -1 : a.path > b.path ? 1 : a.line - b.line));
}

// The nearest package.json at or above a path; it says which Tailwind the project uses.
function nearestPackage(path) {
  for (let dir = statSync(path).isDirectory() ? path : dirname(path); ; dir = dirname(dir)) {
    const file = join(dir, 'package.json');
    if (existsSync(file)) {
      try {
        return JSON.parse(readText(file));
      } catch {
        return null;
      }
    }
    if (dirname(dir) === dir) return null;
  }
}

export function scan(targets, { cwd = process.cwd(), exclude = [], rules } = {}) {
  const { files, tooLarge } = collectFiles(targets, { cwd, exclude });
  const sources = files.map((path) => readSource(slash(relative(cwd, path)) || basename(path), readText(path)));
  const found = scanSources(sources, { packageJson: nearestPackage(resolve(cwd, targets[0])), rules });
  return {
    tool: 'enterprise-admin-ui-scan',
    files: files.length,
    skipped: tooLarge.map((path) => slash(relative(cwd, path))),
    findings: found.filter((f) => f.ignored === null),
    ignored: found.filter((f) => f.ignored !== null),
  };
}

// ------------------------------------------------------------------ output

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const levelCounts = (findings) => LEVELS.map((level) => `${level} ${findings.filter((f) => f.level === level).length}`).join(' · ');
const severityCounts = (findings) => {
  const errors = findings.filter((f) => f.severity === 'error').length;
  return `${plural(errors, 'error')}, ${plural(findings.length - errors, 'warning')}`;
};
const tail = (result) => `${plural(result.files, 'file')} scanned${result.ignored.length ? `, ${plural(result.ignored.length, 'finding')} ignored with a reason` : ''}`;

const PER_RULE = 10;

export function formatText(result, { all = false } = {}) {
  const { findings } = result;
  if (!findings.length) return `No findings. ${tail(result)}.\nThe scan reads source only: run audit-cli.mjs on the rendered page for contrast, sizes, states and behaviour.`;
  const lines = [];
  for (const level of LEVELS) {
    const group = findings.filter((f) => f.level === level);
    if (!group.length) continue;
    lines.push(`${level}`);
    for (const { id } of RULES) {
      const hits = group.filter((f) => f.rule === id);
      const shown = all ? hits : hits.slice(0, PER_RULE);
      for (const f of shown) lines.push(`  ${f.severity === 'error' ? '✗' : '!'} ${f.path}:${f.line} — ${f.rule} — ${f.fix}`);
      if (hits.length > shown.length) lines.push(`    … ${hits.length - shown.length} more ${id} (--all lists them)`);
    }
    lines.push('');
  }
  lines.push(levelCounts(findings), `${severityCounts(findings)}. ${tail(result)}.`);
  return lines.join('\n');
}

const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/</g, '&lt;');

export function formatMarkdown(result) {
  const { findings } = result;
  const lines = ['### Source scan', ''];
  if (!findings.length) return [...lines, `No findings. ${tail(result)}.`, ''].join('\n');
  lines.push(`**${severityCounts(findings)}** · ${levelCounts(findings)} · ${tail(result)}`, '', '| | Where | Rule | Fix |', '|---|---|---|---|');
  const shown = findings.slice(0, 200);
  for (const f of shown) lines.push(`| ${f.severity === 'error' ? '❌' : '⚠️'} | \`${cell(f.path)}:${f.line}\` | [${f.rule}](${DOCS}#${f.rule}) | ${cell(f.fix)} |`);
  if (findings.length > shown.length) lines.push('', `${findings.length - shown.length} more findings are in the job log.`);
  return [...lines, ''].join('\n');
}

export function formatSarif(result) {
  const used = [...result.findings, ...result.ignored];
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'enterprise-admin-ui-scan',
            informationUri: DOCS,
            rules: RULES.map((r) => ({
              id: r.id,
              shortDescription: { text: r.what },
              help: { text: r.fix },
              helpUri: `${DOCS}#${r.id}`,
              defaultConfiguration: { level: r.severity === 'error' ? 'error' : 'warning' },
              properties: { tags: [r.level] },
            })),
          },
        },
        results: used.map((f) => ({
          ruleId: f.rule,
          ruleIndex: RULES.findIndex((r) => r.id === f.rule),
          level: f.severity === 'error' ? 'error' : 'warning',
          message: { text: `${RULE.get(f.rule).what}. ${f.fix}` },
          locations: [{ physicalLocation: { artifactLocation: { uri: encodeURI(f.path) }, region: { startLine: f.line, startColumn: f.column } } }],
          ...(f.ignored ? { suppressions: [{ kind: 'inSource', justification: f.ignored }] } : {}),
        })),
      },
    ],
  };
}

// GitHub workflow commands need %, CR and LF escaped in the message, and also : and , in properties.
const escapeData = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escapeProperty = (s) => escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');

export function formatGithub(result) {
  const lines = result.findings.map((f) => `::${f.severity === 'error' ? 'error' : 'warning'} file=${escapeProperty(f.path)},line=${f.line},col=${f.column},title=${escapeProperty(f.rule)}::${escapeData(`${RULE.get(f.rule).what}. ${f.fix}`)}`);
  return [...lines, formatText(result)].join('\n');
}

export const exitCode = (result, strict) => (result.findings.some((f) => strict || f.severity === 'error') ? 1 : 0);

// ------------------------------------------------------------------ command line

const HELP = `Usage: node scan.mjs <folder | file>... [--format ${FORMATS.join('|')}] [--rule <ids>] [--skip <ids>] [--exclude <text>] [--strict] [--all]
       node scan.mjs --list-rules

Reads the source of admin screens (HTML, JSX/TSX, Vue, Svelte, Angular, server templates, CSS) and prints one line per
finding: path:line — rule — fix. No browser and no running app. It leaves out what source cannot show (sizes, contrast,
behaviour): run audit-cli.mjs on the rendered page for those.

  --format <name>  text (default); json; markdown; sarif, for code scanning; github, which adds annotations to the pull
                   request and writes the job summary when GITHUB_STEP_SUMMARY is set
  --rule <ids>     only these rules, comma-separated
  --skip <ids>     every rule but these, comma-separated
  --exclude <text> leave out paths that contain this text (repeatable), such as --exclude app/(marketing)
  --strict         exit 1 on warnings too
  --all            list every finding; without it, text shows the first ${PER_RULE} of each rule
  --list-rules     print the rules with their level and severity

To keep a finding on purpose, give the reason on its line or the line above: eaui-ignore <rule>: <why>
For a whole file: eaui-ignore-file <rule>: <why>

Exit code: 0 no error; 1 an error (with --strict, a warning too); 2 a usage error, or nothing to scan.`;

const ruleList = (values, flag) => {
  const ids = (values || []).flatMap((v) => v.split(',')).map((v) => v.trim()).filter(Boolean);
  for (const id of ids) if (!RULE.has(id)) throw new UsageError(`Unknown rule "${id}" in ${flag}. Run with --list-rules for the names.`);
  return ids;
};

export function parseCli(argv) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: {
        format: { type: 'string' },
        json: { type: 'boolean' },
        rule: { type: 'string', multiple: true },
        skip: { type: 'string', multiple: true },
        exclude: { type: 'string', multiple: true },
        strict: { type: 'boolean' },
        all: { type: 'boolean' },
        'list-rules': { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (err) {
    throw new UsageError(err.message);
  }
  const { values, positionals } = parsed;
  const format = values.format ?? (values.json ? 'json' : 'text');
  if (!FORMATS.includes(format)) throw new UsageError(`Unknown --format "${format}". Use one of: ${FORMATS.join(', ')}.`);
  const only = ruleList(values.rule, '--rule');
  const skip = ruleList(values.skip, '--skip');
  const opts = {
    targets: positionals,
    format,
    rules: RULES.map((r) => r.id).filter((id) => (!only.length || only.includes(id)) && !skip.includes(id)),
    exclude: (values.exclude || []).map(slash),
    strict: Boolean(values.strict),
    all: Boolean(values.all),
    listRules: Boolean(values['list-rules']),
    help: Boolean(values.help),
  };
  if (!opts.help && !opts.listRules && !opts.targets.length) throw new UsageError('Give a folder or a file to scan, such as src.');
  return opts;
}

export function main(argv = process.argv.slice(2), { env = process.env, out = (s) => process.stdout.write(s), err = (s) => process.stderr.write(s) } = {}) {
  let opts;
  let result;
  try {
    opts = parseCli(argv);
    if (opts.help) return out(HELP + '\n'), 0;
    if (opts.listRules) return out(RULES.map((r) => `${r.level.padEnd(7)} ${r.severity.padEnd(6)} ${r.id.padEnd(28)} ${r.what}`).join('\n') + '\n'), 0;
    result = scan(opts.targets, opts);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    err(`${e.message}\nRun with --help for usage.\n`);
    return 2;
  }
  if (result.skipped.length) err(`Skipped ${plural(result.skipped.length, 'file')} over 1 MB: ${result.skipped.join(', ')}\n`);
  if (!result.files) {
    err(`Nothing to scan in ${opts.targets.join(', ')}: no HTML, JSX, Vue, Svelte, template or CSS files.\n`);
    return 2;
  }
  if (opts.format === 'json') out(JSON.stringify(result, null, 2) + '\n');
  else if (opts.format === 'sarif') out(JSON.stringify(formatSarif(result), null, 2) + '\n');
  else if (opts.format === 'markdown') out(formatMarkdown(result) + '\n');
  else if (opts.format === 'github') {
    out(formatGithub(result) + '\n');
    if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, formatMarkdown(result) + '\n');
  } else out(formatText(result, opts) + '\n');
  return exitCode(result, opts.strict);
}

// Run as a command. Node gives import.meta.url the real path, so compare real paths: the skill folder is often a link.
function isMain() {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isMain()) {
  try {
    process.exitCode = main();
  } catch (err) {
    process.stderr.write(`Internal error: ${(err && err.stack) || err}\n`);
    process.exitCode = 2;
  }
}
