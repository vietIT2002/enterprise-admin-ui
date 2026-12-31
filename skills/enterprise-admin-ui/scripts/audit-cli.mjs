#!/usr/bin/env node
/*!
 * enterprise-admin-ui audit CLI — MIT License
 * Runs scripts/audit.js on pages in an installed headless Chrome, Edge or Chromium. No dependencies; Node 22 or later.
 *
 *   node audit-cli.mjs <url | file.html | folder>... [--type <type>] [--states] [--checks [--disposable]
                     [--require <checks>] [--not-applicable <checks>]]
                     [--cookie <name=value> | --cookie-file <path> | --cookie-env <name>] [--expect-text <text>]
                     [--format text|json|markdown|github] [--strict] [--viewport <WxH>] [--browser <path>] [--no-sandbox]
 *   node audit-cli.mjs --consistency <url | file.html | folder>...
                     [--cookie <name=value> | --cookie-file <path> | --cookie-env <name>] [--expect-text <text>]
                     [--format text|json|markdown|github] [--browser <path>] [--no-sandbox]
 *
 * --consistency audits nothing: it reads how each page does its pagination, filter bar and page header, and names the
 * pages that differ from the pattern most of them share (exit 1), or says that no pattern is shared by most pages.
 *
 * --states also opens ?state=empty, error and loading; --checks also searches, exports and prints the way a person
 * would, to check the behaviour SKILL.md asks for. Neither needs special markup in the page. --checks clicks Delete
 * only with --disposable, which says the page's data is mock data or a test copy that may change; even then it blocks
 * the requests that click sends with a method other than GET, HEAD or OPTIONS.
 *
 * Each page opens in a light colour scheme, by default at the benchmark's 1440×900 viewport (or --viewport WxH), then
 * load, network idle for 500 ms (at most 15 s), and the benchmark's settle (no DOM change for 800 ms, loading skeletons
 * gone, fonts loaded, animations finished, scrolled to the top; at most 8 s) before the audit runs. Dialogs are
 * dismissed, and a page that stops responding is reported instead of waited for. The browser is driven over the
 * DevTools protocol on a pipe, with a throwaway profile. Chrome's sandbox stays on, except on Linux as root, in a
 * container or on CI, where it cannot start, and with --no-sandbox.
 *
 * Each check ends with a status: pass, fail, not_verified (no matching control, every Delete disabled, or Delete not
 * clicked without --disposable: an absent control is never a pass), not_applicable (declared with --not-applicable; the
 * check is not run) or error. --require makes a check that finds no control fail, and one that is not_verified exit 1.
 *
 * --cookie <name=value> sets a cookie before each page, state and check tab opens (http(s) targets). Command lines are
 * visible to other local processes, so --cookie-file <path> and --cookie-env <name> read the cookies from a file or an
 * environment variable instead. With a cookie or --expect-text (the page must show that text), a page that redirects
 * away from the requested path or hash route, or lacks the text, is a setup failure: exit 2, not graded.
 *
 * A page that could not be measured is never scored: a target that is not HTML, a page that shows nothing (as after a
 * crash), and a page that lacks its stylesheet exit 2. A stylesheet from another site is only named in the report when
 * most classes on the page still have styles without it.
 *
 * Exit code: 0 nothing failed; 1 an ✗ error (or any violation with --strict), a failed state, a check with status
 * fail, or a required check that is not_verified; 2 a usage error, or a page, state or check that could not run.
 */
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, posix, relative, resolve, win32 } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export const PAGE_TYPES = Object.freeze(['list', 'detail', 'form', 'dashboard', 'settings', 'wizard', 'report', 'document', 'calendar', 'board', 'tree']);
export const FORMATS = Object.freeze(['text', 'json', 'markdown', 'github']);

// The most one page (or one ?state= variant) may take, end to end. Its steps have their own limits, but a browser that
// answers slowly at every step could otherwise keep a run going for minutes.
const DEFAULT_PAGE_TIMEOUT_S = 90;
const TIMEOUT_USAGE = `--timeout takes a number of seconds, such as --timeout ${DEFAULT_PAGE_TIMEOUT_S}.`;
const DEFAULT_VIEWPORT = Object.freeze({ width: 1440, height: 900 });
const MAX_VIEWPORT_DIMENSION = 10000;
const VIEWPORT_USAGE = '--viewport takes widthxheight in whole CSS pixels (1–10000 each), such as --viewport 390x844.';

function viewportSize(value) {
  if (value === undefined) return { ...DEFAULT_VIEWPORT };
  const match = /^([1-9]\d*)x([1-9]\d*)$/.exec(value);
  if (!match || match[0] !== value || match.slice(1).some((n) => Number(n) > MAX_VIEWPORT_DIMENSION)) throw new UsageError(VIEWPORT_USAGE);
  return { width: Number(match[1]), height: Number(match[2]) };
}

export class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UsageError';
  }
}

// ------------------------------------------------------------------ arguments

// A comma-separated list of check names; an unknown name is a usage error that lists the valid ones.
// A flag given more than once adds up: values is every value it was given.
function checkList(values, flag) {
  if (values === undefined) return [];
  const names = values.flatMap((v) => v.split(',')).map((n) => n.trim()).filter(Boolean);
  if (!names.length) throw new UsageError(`${flag} takes check names, such as ${flag} export,confirm.`);
  for (const name of names) {
    if (!CHECKS.includes(name)) throw new UsageError(`Unknown check "${name}" in ${flag}. Use one of: ${CHECKS.join(', ')}.`);
  }
  return [...new Set(names)];
}

// A cookie is name=value: a name that does not start with "=" or a space, then "=", then the value (which may hold "=").
const COOKIE = /^[^=\s][^=]*=/;

// The cookies in a --cookie-file or --cookie-env value: name=value entries, one per line or separated by ";"; in a file
// a line starting with # is a comment. A message names where the entry came from but never repeats a value.
function cookiesIn(text, where) {
  const cookies = text
    .split(/\r?\n/)
    .filter((line) => !/^\s*#/.test(line))
    .flatMap((line) => line.split(';'))
    .map((c) => c.trim())
    .filter(Boolean);
  if (!cookies.length) throw new UsageError(`${where} holds no cookie.`);
  if (cookies.some((c) => !COOKIE.test(c))) throw new UsageError(`${where} holds an entry that is not name=value.`);
  return cookies;
}

// env, readFile and cwd are parameters so the tests can give their own. A folder among the targets is replaced by its pages.
export function parseCli(argv, { env = process.env, readFile = (path) => readFileSync(path, 'utf8'), cwd = process.cwd() } = {}) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: {
        type: { type: 'string' },
        format: { type: 'string' },
        json: { type: 'boolean' },
        strict: { type: 'boolean' },
        browser: { type: 'string' },
        states: { type: 'boolean' },
        checks: { type: 'boolean' },
        require: { type: 'string', multiple: true },
        'not-applicable': { type: 'string', multiple: true },
        disposable: { type: 'boolean' },
        cookie: { type: 'string', multiple: true },
        'cookie-file': { type: 'string', multiple: true },
        'cookie-env': { type: 'string', multiple: true },
        'expect-text': { type: 'string', multiple: true },
        timeout: { type: 'string' },
        viewport: { type: 'string' },
        'no-sandbox': { type: 'boolean' },
        consistency: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (err) {
    // parseArgs can read a dash-prefixed value as a missing argument. Explain the expected value without hiding
    // an actually unknown option (such as --viewport-width).
    if (err.code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE') {
      if (/--timeout(?=['"\s])/.test(err.message)) throw new UsageError(TIMEOUT_USAGE);
      if (/--viewport(?=['"\s])/.test(err.message)) throw new UsageError(VIEWPORT_USAGE);
    }
    throw new UsageError(err.message);
  }
  const { values, positionals } = parsed;
  const opts = {
    targets: positionals,
    pageType: values.type ?? null,
    format: values.format ?? (values.json ? 'json' : 'text'),
    strict: Boolean(values.strict),
    states: Boolean(values.states),
    checks: Boolean(values.checks),
    require: checkList(values.require, '--require'),
    notApplicable: checkList(values['not-applicable'], '--not-applicable'),
    disposable: Boolean(values.disposable),
    cookies: values.cookie ?? [],
    expectText: values['expect-text'] ?? [],
    timeout: values.timeout === undefined ? DEFAULT_PAGE_TIMEOUT_S : Number(values.timeout),
    viewport: values.viewport === undefined ? { ...DEFAULT_VIEWPORT } : null,
    browser: values.browser ?? null,
    noSandbox: Boolean(values['no-sandbox']),
    consistency: Boolean(values.consistency),
    help: Boolean(values.help),
  };
  if (opts.help) return opts;
  opts.viewport = viewportSize(values.viewport);
  if (!FORMATS.includes(opts.format)) throw new UsageError(`Unknown --format "${opts.format}". Use one of: ${FORMATS.join(', ')}.`);
  for (const path of values['cookie-file'] ?? []) {
    let text;
    try {
      text = readFile(path);
    } catch (err) {
      throw new UsageError(`--cookie-file: cannot read ${path} (${err.code || err.message}).`);
    }
    opts.cookies.push(...cookiesIn(text, `--cookie-file ${path}`));
  }
  for (const name of values['cookie-env'] ?? []) {
    if (!env[name]) throw new UsageError(`--cookie-env: the environment variable ${name} is not set.`);
    opts.cookies.push(...cookiesIn(env[name], `--cookie-env ${name}`));
  }
  if (!(opts.timeout > 0) || (values.timeout !== undefined && !values.timeout.trim())) throw new UsageError(TIMEOUT_USAGE);
  opts.targets = expandFolders(positionals, cwd);
  if (opts.consistency) {
    const audits = [
      ['--type', values.type !== undefined],
      ['--states', opts.states],
      ['--checks', opts.checks],
      ['--require', values.require !== undefined],
      ['--not-applicable', values['not-applicable'] !== undefined],
      ['--disposable', opts.disposable],
      ['--strict', opts.strict],
      ['--viewport', values.viewport !== undefined],
    ];
    const flag = audits.find(([, given]) => given);
    if (flag) throw new UsageError(`--consistency compares the pages' patterns and audits nothing, so it takes no ${flag[0]}. Audit each page in a run of its own.`);
    if (opts.targets.length < 2) throw new UsageError('--consistency compares pages: give two or more URLs or HTML files, or a folder that holds them.');
  }
  if (opts.pageType !== null && !PAGE_TYPES.includes(opts.pageType)) {
    throw new UsageError(`Unknown --type "${opts.pageType}". Use one of: ${PAGE_TYPES.join(', ')}.`);
  }
  if (!opts.targets.length) throw new UsageError('Give a URL, an HTML file or a folder to audit.');
  for (const [flag, list] of [['--require', opts.require], ['--not-applicable', opts.notApplicable]]) {
    if (list.length && !opts.checks) throw new UsageError(`${flag} needs --checks.`);
  }
  for (const cookie of opts.cookies) {
    if (!COOKIE.test(cookie)) throw new UsageError('--cookie takes name=value, such as --cookie sid=abc123.');
  }
  if (opts.expectText.some((text) => !text)) throw new UsageError('--expect-text takes the text the page must show.');
  if (opts.cookies.length && !opts.targets.every((t) => /^https?:\/\//i.test(t))) {
    throw new UsageError('A cookie (--cookie, --cookie-file, --cookie-env) needs http(s) URLs: a cookie cannot be set for a file.');
  }
  const both = opts.require.filter((c) => opts.notApplicable.includes(c));
  if (both.length) throw new UsageError(`A check cannot be in both --require and --not-applicable: ${both.join(', ')}.`);
  return opts;
}

// ------------------------------------------------------------------ finding a browser

const LINUX_NAMES = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable'];
const PLAYWRIGHT_BINARIES = [
  'chrome-win/chrome.exe',
  'chrome-win64/chrome.exe',
  'chrome-linux/chrome',
  'chrome-linux64/chrome',
  'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  'chrome-linux-arm64/chrome',
  // Older Playwright versions.
  'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
  'chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium',
  'chrome-mac-x64/Chromium.app/Contents/MacOS/Chromium',
];

// Standard install locations: Chrome first, then Chromium, then Edge.
function platformCandidates(platform, env, home) {
  if (platform === 'win32') {
    const programFiles = env.PROGRAMFILES;
    const programFilesX86 = env['PROGRAMFILES(X86)'];
    const local = env.LOCALAPPDATA;
    const under = (dirs, ...parts) => dirs.filter(Boolean).map((dir) => win32.join(dir, ...parts));
    return [
      ...under([programFiles, programFilesX86, local], 'Google', 'Chrome', 'Application', 'chrome.exe'),
      ...under([local], 'Chromium', 'Application', 'chrome.exe'),
      ...under([programFilesX86, programFiles], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ];
  }
  if (platform === 'darwin') {
    const apps = ['/Applications', posix.join(home, 'Applications')];
    return [
      ['Google Chrome.app', 'Google Chrome'],
      ['Chromium.app', 'Chromium'],
      ['Microsoft Edge.app', 'Microsoft Edge'],
    ].flatMap(([app, binary]) => apps.map((dir) => posix.join(dir, app, 'Contents', 'MacOS', binary)));
  }
  const dirs = String(env.PATH || '').split(':').filter(Boolean);
  return LINUX_NAMES.flatMap((name) => dirs.map((dir) => posix.join(dir, name)));
}

// Chromium downloaded by `npx playwright install chromium`, newest revision first.
function playwrightCandidates(platform, env, home, list) {
  const join = platform === 'win32' ? win32.join : posix.join;
  let root = env.PLAYWRIGHT_BROWSERS_PATH;
  if (!root) {
    if (platform === 'win32') root = env.LOCALAPPDATA && win32.join(env.LOCALAPPDATA, 'ms-playwright');
    else if (platform === 'darwin') root = posix.join(home, 'Library', 'Caches', 'ms-playwright');
    else root = posix.join(home, '.cache', 'ms-playwright');
  }
  if (!root) return [];
  let entries;
  try {
    entries = list(root);
  } catch {
    return [];
  }
  return entries
    .map((name) => /^chromium-(\d+)$/.exec(String(name)))
    .filter(Boolean)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .flatMap((m) => PLAYWRIGHT_BINARIES.map((rel) => join(root, m[0], ...rel.split('/'))));
}

// The browser to drive: --browser, then CHROME_PATH (either must exist), then an installed browser, else null.
export function findBrowser({ flag = null, env = process.env, platform = process.platform, home = homedir(), exists = existsSync, list = readdirSync } = {}) {
  for (const named of [flag, env.CHROME_PATH]) {
    if (!named) continue;
    if (!exists(named)) throw new Error(`Browser not found: ${named}`);
    return named;
  }
  const found = platformCandidates(platform, env, home).find((p) => exists(p));
  return found || playwrightCandidates(platform, env, home, list).find((p) => exists(p)) || null;
}

// ------------------------------------------------------------------ targets and results

// localhost, an IP address or any host with a port: a URL written without http://.
const SCHEMELESS_URL = /^(?:(?:localhost|\d{1,3}(?:\.\d{1,3}){3}|\[[\da-f:]+\])(?::\d+)?|[\w.-]+:\d+)(?:[/?#]|$)/i;

// The targets with each folder replaced by the HTML files in it and its subfolders, in alphabetical order. Dependencies
// and folders whose name starts with a dot are left out, and links to folders are not followed. A URL, a file or a path
// that does not exist stays as it is, for toUrl to judge.
export function expandFolders(targets, cwd = process.cwd()) {
  const isKind = (path, kind) => Boolean(statSync(path, { throwIfNoEntry: false })?.[kind]());
  const pagesIn = (folder) =>
    readdirSync(resolve(cwd, folder), { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name, 'en'))
      .flatMap((entry) => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) return entry.name.startsWith('.') || entry.name === 'node_modules' ? [] : pagesIn(path);
        return /\.html?$/i.test(entry.name) && isKind(resolve(cwd, path), 'isFile') ? [path] : [];
      });
  return targets.flatMap((target) => {
    if (/^(?:https?|file):/i.test(target) || !isKind(resolve(cwd, target), 'isDirectory')) return [target];
    const pages = pagesIn(target);
    if (!pages.length) throw new UsageError(`No HTML files in this folder: ${target}`);
    return pages;
  });
}

// A URL as given, or the path of an HTML file resolved against cwd, as a file: URL.
export function toUrl(target, cwd = process.cwd()) {
  if (/^(?:https?|file):/i.test(target)) return target;
  const path = resolve(cwd, target);
  let stat = null;
  try {
    stat = statSync(path);
  } catch {
    // missing
  }
  if (!stat) {
    const hint = SCHEMELESS_URL.test(target) ? `. To audit a URL, write the URL with http://, e.g. http://${target}` : '';
    throw new Error(`File not found: ${path}${hint}`);
  }
  if (!stat.isFile()) throw new Error(`Not a file: ${path}`);
  return pathToFileURL(path).href;
}

// ------------------------------------------------------------------ states (--states)

// The states SKILL.md asks a page with mock data to show through ?state= (States → Mock data).
export const STATES = Object.freeze(['empty', 'error', 'loading']);
const RETRY = /retry|try again|reload|thử lại|tải lại|重试|重新加载|再试/i;

// url with ?state=<state>, keeping its other parameters and its hash.
export function stateUrl(url, state) {
  const u = new URL(url);
  u.searchParams.set('state', state);
  return u.href;
}

// How often each action's name appears, with every number in it read as #: the tab "All 52" that became "All 0" is the
// same tab, not an action of the empty state.
const withoutNumbers = (name) => name.replace(/\d[\d.,\s]*\d|\d/g, '#');
function tally(actions) {
  const counts = {};
  for (const [name, count] of Object.entries(actions)) counts[withoutNumbers(name)] = (counts[withoutNumbers(name)] || 0) + count;
  return counts;
}

// Compares a state's snapshot with the page's own (both from snapshotInPage): the state must change the page, and
// show what SKILL.md asks of it. Returns { state, ok, problems: string[], details }.
export function checkState(state, base, snap) {
  const problems = [];
  const details = {};
  if (snap.text === base.text) problems.push(`?state=${state} shows the same page as without it: build the ${state} state (SKILL.md, States)`);
  if (state === 'empty') {
    if (snap.rows > 0) problems.push(`${snap.rows} data row${snap.rows === 1 ? '' : 's'} still show`);
    // Its own action: a name that is new, or one that now appears more often (the header's "Create order" plus the empty state's).
    const [before, now] = [tally(base.actions), tally(snap.actions)];
    const own = Object.keys(snap.actions).filter((name) => now[withoutNumbers(name)] > (before[withoutNumbers(name)] || 0));
    if (own.length) details.actions = own;
    else problems.push('no action of its own, such as "Create order" or "Clear filters"');
  } else if (state === 'error') {
    const retry = Object.keys(snap.actions).find((name) => RETRY.test(name));
    if (snap.alerts.length) details.alert = snap.alerts[0];
    else problems.push('no visible role="alert" message saying what failed');
    if (retry) details.retry = retry;
    else problems.push('no Retry action');
  } else if (state === 'loading') {
    if (snap.placeholders > 0) details.placeholders = snap.placeholders;
    else problems.push('no skeleton: show placeholder rows or blocks in the final layout (aria-busy="true" or animate-pulse); a spinner alone is not enough');
  }
  return { state, ok: problems.length === 0, problems, details };
}

// ------------------------------------------------------------------ behaviour checks (--checks)

// What SKILL.md asks of a screen's behaviour, tested by using the page as a person would: a search that matches
// nothing, Export, Print, a destructive action, and a region for status messages. No special markup is needed.
export const CHECKS = Object.freeze(['search', 'export', 'print', 'confirm', 'live-region']);
// No digits, so a "No orders match …" message that repeats the query does not look like a changed count.
const NO_MATCH_QUERY = 'zzqxwv';
// Passed to the page as strings, read there with the flags i and u. English, Vietnamese and Chinese names.
export const PATTERNS = Object.freeze({
  search:
    'input[type="search"], [role="searchbox"], input[aria-label*="search" i], input[placeholder*="search" i], input[aria-label*="tìm" i], input[placeholder*="tìm" i], input[aria-label*="搜索"], input[placeholder*="搜索"]',
  // The names of a button that applies a search. Enter clicks a form's first submit button, whatever that one does.
  applyRe: String.raw`\b(search|find|filter|apply|go)\b|tìm|lọc|tra cứu|áp dụng|搜索|查询|查找|筛选`,
  // "Xuất" exports data only at the start of a name, before a number, a file format or what data is called: "Đăng xuất" is
  // sign out, "Sản xuất" production, "Xuất kho" a goods issue. Another "Xuất …" is ambiguous, so it is not judged.
  exportRe: String.raw`\bexport\b|导出|(?:^|[^\p{L}\s]\s*)(?:(?:kết|trích) )?xuất(?!\p{L}|[^\p{L}\p{N}]*(?:kho|khẩu|nhập|hàng|bản|xứ)(?!\p{L}))(?=[^\p{L}\p{N}]*$|.*\d|[^\p{L}\p{N}]*(?:ra|file|tệp|tập tin|dữ liệu|báo cáo|bảng|danh sách|đơn hàng|khách hàng|tất cả|excel|xlsx?|csv|pdf)(?!\p{L}))`,
  printRe: String.raw`\bprint\b|^in$|^in (phiếu|hóa đơn|hoá đơn|báo cáo|bảng|danh sách|trang)|打印`,
  destructiveRe: String.raw`\b(delete|remove|deactivate|terminate)\b|(?<!đã )(xóa|xoá)|vô hiệu|ngừng hoạt động|(?<!已)删除|移除|停用`,
  // Removing a filter, a search, a form line or a row before saving is undone in place and needs no confirmation.
  notDestructiveRe: String.raw`\bremove (all )?(filter|line|row)|(xóa|xoá) (dòng|(\S+ ){0,3}(lọc|tìm kiếm))|(删除|移除|清除).{0,4}(筛选|搜索)`,
  // The same in a filter bar, where "Xóa tất cả" is Clear all and "Remove Status: Pending" a chip; elsewhere they delete.
  clearsRe: String.raw`^(remove|xóa|xoá|移除|删除) ?((all|tất cả|hết|全部)$|[^:：]+[:：])`,
  filterRe: String.raw`\bfilters?\b|\bclear all\b|lọc|筛选`,
  noResultsRe: String.raw`\bno\b.{0,60}\b(match|matches|matching|results?|found)\b|nothing (matches|found)|không (có|tìm thấy)|没有.{0,20}(结果|匹配)|无结果|未找到`,
});

// CheckResult: { check, ok, skipped, unverified, blocked: string[], problems: string[], note, error: string|null,
//   evidence: { method, basis, observed, limitation } (null when status is error), status?, required? }. status (pass | fail | not_applicable |
//   not_verified | error) and required are set by withRequirement / notApplicable, not by the judge functions. A
// skipped check is ok. unverified: the page has what the check needs, but the check did not run, so nothing was
// verified (the note says why). blocked: requests the check stopped before they left the browser, as "DELETE https://…".
const outcome = (check, { skipped = false, unverified = false, blocked = [], problems = [], note = '', evidence } = {}) => ({ check, ok: problems.length === 0, skipped, unverified, blocked, problems, note, error: null, evidence });

// evidence: what a check saw and what it does not establish. method: interaction | dom | print-media | manual;
// basis: direct | heuristic | manual.
const evidence = (method, basis, observed, limitation = null) => ({ method, basis, observed, limitation });
const absent = (what) => evidence('dom', 'heuristic', `no ${what} matched the name patterns`, 'the control may exist under another name');

// Adds status and required to a judged result. Undeclared (required false): a control not found or a click not made is
// not_verified. Required: a control not found fails, and a click not made stays not_verified.
export function withRequirement(result, { required = false } = {}) {
  if (result.status === 'not_applicable') return result;
  let out = { ...result, required };
  if (out.error) return { ...out, status: 'error' };
  if (required && out.skipped && !out.unverified) {
    const problem = `required ${out.check}: no matching control found`;
    out = { ...out, ok: false, problems: out.problems.includes(problem) ? out.problems : [...out.problems, problem] };
  }
  const status = out.problems.length ? 'fail' : out.unverified || out.skipped ? 'not_verified' : 'pass';
  return { ...out, status };
}

// A check that could not run: an error, with no evidence.
export const failedCheck = (check, err) => ({ check, ok: false, skipped: false, unverified: false, blocked: [], problems: [], note: '', error: err.message, evidence: null });

// A check the person declared not applicable: it does not run.
export function notApplicable(check) {
  const note = 'declared not applicable with --not-applicable';
  return { ...outcome(check, { skipped: true, note, evidence: evidence('manual', 'manual', note) }), status: 'not_applicable', required: false };
}

// Whether a search was applied: it matches nothing, so the data rows went, or on a page without rows the message came.
export const searchApplied = (before, after) => (before.rows > 0 ? after.rows < before.rows : after.noResults && !before.noResults);

// before and after the search: { rows, numbers, noResults } from the page (data rows; short texts with a number outside
// the table body and the controls; whether it says nothing matches). Only a list must show a count that changes. box: the
// search box's name; enter: Enter was pressed, since typing changed nothing; unsafe: the button Enter would have clicked,
// which does not search, so Enter was not pressed.
export function judgeSearch({ found, box = '', enter = false, unsafe = null, before, after, pageType = null }) {
  if (!found) return outcome('search', { skipped: true, note: 'no search box', evidence: absent('search box') });
  const how = `typing "${NO_MATCH_QUERY}"${box ? ` in "${box}"` : ''}${enter ? ' and pressing Enter' : ''}`;
  if (unsafe) {
    const note = `${how} changed nothing, and Enter was not pressed because it would click "${unsafe}"`;
    return outcome('search', { skipped: true, unverified: true, note, evidence: evidence('interaction', 'heuristic', note, 'whether the search works is not established') });
  }
  const problems = [];
  if (after.rows > 0) problems.push(`${after.rows} data row${after.rows === 1 ? '' : 's'} still show`);
  if (!after.noResults) problems.push('no "no results" message, such as "No orders match this search" with Clear search');
  const changed = [...before.numbers].sort().join('\n') !== [...after.numbers].sort().join('\n');
  if (!changed && pageType === 'list') problems.push('no count changed: show how many records match ("12 of 48 orders") and update it on every search');
  if (problems.length) problems[0] = `after a search that matches nothing (${how}), ${problems[0]}`;
  return outcome('search', {
    problems,
    note: problems.length ? `searched by ${how}` : `${how} empties the list and says so${changed ? ', and the count changes' : ''}`,
    evidence: evidence('interaction', 'direct', `${how} left ${after.rows} data row${after.rows === 1 ? '' : 's'}${after.noResults ? ' and a no-results message' : ' and no no-results message'}`, 'only one no-match query; real matching is not checked'),
  });
}

// names: the visible Export controls.
export function judgeExport(names) {
  if (!names.length) return outcome('export', { skipped: true, note: 'no Export control', evidence: absent('Export control') });
  const bare = names.filter((name) => !/\d/.test(name));
  const problems = bare.length ? [`"${bare[0]}" does not name what it exports: give the scope and count, as "Export 1.245 orders" or "Export 3 selected"`] : [];
  return outcome('export', {
    problems,
    note: `"${names[0]}"`,
    evidence: evidence('dom', 'direct', `the Export control reads "${names[0]}"`, "the export was not run; the file's scope and rows are not checked"),
  });
}

// printed: null without a Print control, else what shows in print media: { h1, nav, buttons }.
export function judgePrint(printed) {
  if (!printed) return outcome('print', { skipped: true, note: 'no Print control', evidence: absent('Print control') });
  const problems = [];
  if (!printed.h1) problems.push('the title (h1) does not print: keep it, with the period and totals');
  if (printed.nav) problems.push(`${printed.nav} navigation element${printed.nav === 1 ? ' still prints' : 's still print'} (hide the shell in @media print)`);
  if (printed.buttons) problems.push(`${printed.buttons} button${printed.buttons === 1 ? ' still prints' : 's still print'} (hide controls in @media print)`);
  return outcome('print', {
    problems,
    note: 'printing keeps the title and hides navigation and buttons',
    evidence: evidence('print-media', 'direct', `under print media: title ${printed.h1 ? 'shows' : 'missing'}, ${printed.nav} navigation and ${printed.buttons} button${printed.buttons === 1 ? '' : 's'} still show`, 'pagination and a full printed document are not checked'),
  });
}

// label: the first visible delete, remove or deactivate action that can be clicked, or null; disabled: there are some, but
// every one is disabled (label names the first); clicked: false when it was left alone, as it is without --disposable;
// dialog: a dialog showed after the click; native: the browser's confirm() opened; blocked: the requests the click sent
// that confirmCheck stopped.
export function judgeConfirm({ label, disabled = false, clicked = true, dialog = false, native = false, blocked = [] }) {
  if (!label) return outcome('confirm', { skipped: true, note: 'no visible delete, remove or deactivate action', evidence: absent('delete, remove or deactivate action') });
  if (disabled) {
    return outcome('confirm', {
      skipped: true,
      unverified: true,
      evidence: evidence('dom', 'heuristic', `"${label}" was found by its name, and it is disabled`, 'whether it asks first is not established'),
      note: `every delete, remove or deactivate action is disabled, such as "${label}", so none was clicked`,
    });
  }
  if (!clicked) {
    return outcome('confirm', {
      skipped: true,
      unverified: true,
      evidence: evidence('dom', 'heuristic', `"${label}" was found by its name but not clicked`, 'the click was not made without --disposable, so whether it asks first is not established'),
      note: `"${label}" was not clicked, since that could change real data. On mock data or a test copy you can reset, run again with --disposable to check that it asks first`,
    });
  }
  const sent = blocked.length ? `${blocked[0]}${blocked.length > 1 ? ` and ${blocked.length - 1} more` : ''}, which --checks blocked` : '';
  const also = sent ? `, but the click also sent ${sent}` : '';
  const seen = evidence(
    'interaction',
    'direct',
    `clicking "${label}" ${dialog ? 'opened a dialog' : native ? "opened the browser's confirm()" : 'acted at once'}; ${blocked.length} request${blocked.length === 1 ? '' : 's'} blocked`,
    'only the first destructive control; the confirm action is never submitted'
  );
  if (dialog) return outcome('confirm', { blocked, note: `"${label}" opens a dialog first${also}`, evidence: seen });
  if (native) return outcome('confirm', { blocked, note: `"${label}" asks with the browser's confirm()${also}; a dialog that names the record and the consequence is better`, evidence: seen });
  return outcome('confirm', {
    blocked,
    evidence: seen,
    problems: [`"${label}" acts at once${sent ? ` (it sent ${sent})` : ''}: open a dialog (role="alertdialog") that names the record and the consequence, with focus on Cancel`],
  });
}

// count: role="status", role="alert" and aria-live regions on the page.
export function judgeLive(count) {
  const problems = count ? [] : ['no role="status", role="alert" or aria-live region, so screen readers hear no messages: add <div role="status" aria-live="polite">'];
  return outcome('live-region', {
    problems,
    note: `${count} live region${count === 1 ? '' : 's'}`,
    evidence: evidence('dom', 'direct', `${count} role="status", role="alert" or aria-live region${count === 1 ? '' : 's'}`, 'whether messages are announced is not checked'),
  });
}

// PageResult: { target, url, error: string|null, loadingPlaceholders: number, result: audit result|null,
//               missingStyles: [{ url, reason }], the stylesheets the page was judged without,
//               states: null | [{ state, url, ok, problems, details, error }], checks: null | [CheckResult] }
// A result from behaviourChecks may have no status yet: read it as undeclared.
const statusOf = (c) => c.status ?? withRequirement(c).status;

export function exitCode(pages, strict) {
  const states = (p) => p.states || [];
  const checks = (p) => p.checks || [];
  if (pages.some((p) => p.error || states(p).some((s) => s.error) || checks(p).some((c) => c.error))) return 2;
  const fails = (v) => strict || v.severity === 'error';
  return pages.some((p) => (p.result && p.result.violations.some(fails)) || states(p).some((s) => !s.ok) || checks(p).some((c) => !c.ok || statusOf(c) === 'fail' || (c.required && statusOf(c) === 'not_verified'))) ? 1 : 0;
}

// 'Stylesheet did not load: https://… (HTTP 404)'
const notLoaded = (styles) => `Stylesheet${styles.length === 1 ? '' : 's'} did not load: ${styles.map((s) => `${s.url} (${s.reason})`).join(', ')}`;

function checkLine(c) {
  const name = c.required ? `${c.check} (required)` : c.check;
  const status = statusOf(c);
  if (status === 'error') return `✗ ${name}: could not check: ${c.error}`;
  if (status === 'fail') return `✗ ${name}: ${c.problems.map((p) => p.replace(`required ${c.check}: `, '')).join('; ')}`;
  if (status === 'not_verified') return `? ${name}: ${c.note}`;
  if (status === 'not_applicable') return `– ${name}: ${c.note}`;
  return `✓ ${name}: ${c.note}`;
}

// 'Checks: 2 pass · 1 fail …' (counts above zero only), then the required checks that are not shown to pass.
function checkSummary(checks) {
  const count = (s) => checks.filter((c) => statusOf(c) === s).length;
  const parts = [['pass', 'pass'], ['fail', 'fail'], ['not_verified', 'not verified'], ['not_applicable', 'not applicable'], ['error', 'error']]
    .filter(([s]) => count(s) > 0)
    .map(([s, label]) => `${count(s)} ${label}`);
  const lines = [`Checks: ${parts.join(' · ')}`];
  const reason = (c) => {
    if (statusOf(c) === 'error') return 'could not run';
    if (c.unverified && /--disposable/.test(c.note)) return 'not clicked: needs --disposable, on mock data or a test copy only';
    if (statusOf(c) === 'fail') return c.problems.some((p) => p.startsWith('required ')) ? 'no matching control found' : 'failed';
    return c.note;
  };
  const open = checks.filter((c) => c.required && statusOf(c) !== 'pass');
  if (open.length) lines.push(`Required but not shown to pass: ${open.map((c) => `${c.check} (${reason(c)})`).join(', ')}`);
  return lines;
}

function stateLine(s) {
  if (s.error) return `✗ ${s.state}: could not audit: ${s.error}`;
  if (!s.ok) return `✗ ${s.state}: ${s.problems.join('; ')}`;
  const d = s.details;
  if (s.state === 'empty') return `✓ empty: no data rows, its own action ${d.actions.map((a) => `"${a}"`).join(', ')}`;
  if (s.state === 'error') return `✓ error: "${d.alert}" with "${d.retry}"`;
  return `✓ loading: ${d.placeholders} loading placeholder(s)`;
}

function viewportLines(result, { includeSkippedRules = true } = {}) {
  if (!result?.viewport) return [];
  const { width, height } = result.viewport;
  const lines = [`Viewport: ${width}×${height}`];
  if (includeSkippedRules && result.skippedRules?.length) lines.push(`Skipped desktop-density rules: ${result.skippedRules.join(', ')}`);
  return lines;
}

export function formatText(pages, pageType = null) {
  return pages
    .map((p) => {
      const lines = [`${p.target}  (pageType: ${pageType || 'none'})`, p.error ? `✗ Could not audit: ${p.error}` : p.result.summary];
      lines.splice(1, 0, ...viewportLines(p.result, { includeSkippedRules: false }));
      if (p.loadingPlaceholders > 0) {
        lines.push(`! Still loading after 8 s: ${p.loadingPlaceholders} loading placeholder(s) on the page, so the audit saw a loading state.`);
      }
      if (p.missingStyles?.length) lines.push(`! ${notLoaded(p.missingStyles)}. The page was judged without it.`);
      if (p.states) lines.push('States (?state=):', ...p.states.map(stateLine));
      if (p.checks) lines.push('Checks:', ...p.checks.map(checkLine), ...(p.checks.length ? checkSummary(p.checks) : []));
      return lines.join('\n');
    })
    .join('\n\n');
}

// ------------------------------------------------------------------ reports for a pull request (--format markdown, github)

// What fails on a page or needs a look: { severity: 'error' | 'warn', rule, message, example }.
function problemsOf(page) {
  if (page.error) return [{ severity: 'error', rule: 'could not audit', message: page.error, example: '' }];
  const list = page.result.violations.map((v) => {
    const ex = v.examples && v.examples[0];
    const example = ex ? `${ex.selector || 'page'}: ${ex.actual} (expected ${ex.expected})` : '';
    return { severity: v.severity, rule: v.count > 1 ? `${v.rule} ×${v.count}` : v.rule, message: v.message, example };
  });
  if (page.missingStyles?.length) list.push({ severity: 'warn', rule: 'missing stylesheet', message: `${notLoaded(page.missingStyles)}. The page was judged without it`, example: '' });
  for (const s of page.states || []) {
    if (s.error || !s.ok) list.push({ severity: 'error', rule: `state ${s.state}`, message: s.error ? `could not audit: ${s.error}` : s.problems.join('; '), example: '' });
  }
  for (const c of page.checks || []) {
    const status = statusOf(c);
    if (status === 'fail' || status === 'error' || (c.required && status === 'not_verified')) {
      list.push({ severity: 'error', rule: `check ${c.check}`, message: checkLine(c).replace(/^\S+ [^:]+: /, ''), example: '' });
    }
  }
  return list;
}

const mdCell = (s) => String(s).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').replace(/</g, '&lt;');

// One table row per page, then what to fix on each page that has something to fix.
export function formatMarkdown(pages, pageType = null) {
  const lines = [`### Audit${pageType ? ` (${pageType})` : ''}`, ''];
  // All pages in this CLI run use the same viewport. Only describe a viewport that was actually measured.
  for (const line of viewportLines(pages.find((p) => p.result?.viewport)?.result)) lines.push(line, '');
  lines.push('| | Page | Score | Errors | Warnings | States | Checks |', '|---|---|---|---|---|---|---|');
  const details = [];
  for (const p of pages) {
    const problems = problemsOf(p);
    const errors = problems.filter((x) => x.severity === 'error').length;
    const states = p.states ? `${p.states.filter((s) => s.ok && !s.error).length} of ${p.states.length}` : '–';
    const checks = p.checks && p.checks.length ? checkSummary(p.checks)[0].replace('Checks: ', '') : '–';
    lines.push(`| ${errors ? '❌' : problems.length ? '⚠️' : '✅'} | \`${mdCell(p.target)}\` | ${p.error ? '–' : p.result.score} | ${errors} | ${problems.length - errors} | ${states} | ${checks} |`);
    if (!problems.length) continue;
    details.push('', `**${mdCell(p.target)}**`, '', '| | Rule | What to fix | Example |', '|---|---|---|---|');
    for (const x of problems) details.push(`| ${x.severity === 'error' ? '❌' : '⚠️'} | ${mdCell(x.rule)} | ${mdCell(x.message)} | ${x.example ? `\`${mdCell(x.example).replace(/`/g, "'")}\`` : ''} |`);
  }
  return [...lines, ...details, ''].join('\n');
}

// GitHub workflow commands need %, CR and LF escaped in the message, and also : and , in properties.
const escapeData = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escapeProperty = (s) => escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
const annotation = (severity, title, message, file) =>
  `::${severity === 'error' ? 'error' : 'warning'} ${file ? `file=${escapeProperty(file)},` : ''}title=${escapeProperty(title)}::${escapeData(message)}`;

// One annotation per problem, then the text report. A target that is a file is named, so its annotation shows on the file.
export function formatGithub(pages, pageType = null, cwd = process.cwd()) {
  const lines = pages.flatMap((p) => {
    const file = /^https?:/i.test(p.target) ? null : relative(cwd, resolve(cwd, p.target)).replace(/\\/g, '/');
    return problemsOf(p).map((x) => annotation(x.severity, `${x.rule} on ${p.target}`, x.example ? `${x.message}. For example ${x.example}` : x.message, file));
  });
  return [...lines, formatText(pages, pageType)].join('\n');
}

// ------------------------------------------------------------------ consistency across pages (--consistency)

// The shared patterns --consistency compares, in report order, with their names in the report.
export const CONSISTENCY_PATTERNS = Object.freeze(['pagination', 'filterBar', 'pageHeader']);
const PATTERN_NAMES = Object.freeze({ pagination: 'Pagination', filterBar: 'Filter bar', pageHeader: 'Page header' });

// A pattern whose reading failed in the page: { error }. It is never counted as consistent.
const unreadable = (s) => Boolean(s) && typeof s === 'object' && typeof s.error === 'string';

// Whether two pages' signatures of one pattern agree, as the project's consistency grader judges them. Pagination: the
// same kinds of control (range, page size, page numbers, Previous/Next, Load more) on the same side of the table. Filter
// bar: the search box on the same side, the same kind of status filter (tabs and chips are one kind: the markup differs,
// the design does not) and the same place for other filters (inline or a panel); a part one page does not have is not
// compared, since a list with one status needs no status filter. Page header: the same heading level and size, a
// breadcrumb on both or neither, and the primary action in the same place when both have one.
export function agreeSignatures(pattern, a, b) {
  if (pattern === 'pagination') return a.position === b.position && a.kinds.join(',') === b.kinds.join(',');
  if (pattern === 'filterBar') {
    const kind = (key, value) => (key === 'status' && value === 'tabs' ? 'chips' : value);
    return ['search', 'status', 'others'].every((key) => a[key] === 'none' || b[key] === 'none' || kind(key, a[key]) === kind(key, b[key]));
  }
  if (pattern === 'pageHeader') {
    return a.tag === b.tag && a.fontSize === b.fontSize && a.breadcrumb === b.breadcrumb && (a.action === 'none' || b.action === 'none' || a.action === b.action);
  }
  throw new Error(`Unknown pattern ${pattern}`);
}

// The largest groups of items that all agree with each other (maximum cliques: Bron–Kerbosch with a pivot, so pages
// that all agree take one pass, not 2^n). A part one page lacks agrees with anything, so agreement is not transitive and
// one page can sit in two groups.
function largestGroups(items, agree) {
  const ok = items.map((a, i) => items.map((b, j) => i !== j && agree(a, b)));
  let size = 0;
  let groups = [];
  const grow = (group, candidates, excluded) => {
    if (!candidates.length && !excluded.length) {
      if (group.length > size) [size, groups] = [group.length, []];
      if (group.length === size) groups.push(group);
      return;
    }
    // The pivot agrees with the most candidates; a group that misses all of them would not be maximal.
    let pivot = -1;
    let most = -1;
    for (const u of [...candidates, ...excluded]) {
      const n = candidates.filter((v) => ok[u][v]).length;
      if (n > most) [pivot, most] = [u, n];
    }
    let left = candidates;
    let done = excluded;
    for (const v of candidates.filter((c) => !ok[pivot][c])) {
      grow([...group, v], left.filter((c) => ok[v][c]), done.filter((c) => ok[v][c]));
      left = left.filter((c) => c !== v);
      done = [...done, v];
    }
  };
  grow([], items.map((_, i) => i), []);
  return groups.map((group) => group.map((i) => items[i]));
}

// pages: [{ target, error, signatures: { pagination, filterBar, pageHeader } | null }]. For each pattern, by target:
// shared, the pages that share the pattern most pages share; differs, the pages that differ from it; absent, the pages
// without the pattern (not compared, since a settings page has no pager); unreadable, the pages where reading it failed.
// status: same (every page that has it agrees), differs (one group of more than half the pages agrees, the rest differ),
// split (no group of more than half: differs lists every page that disagrees with another), not_compared (fewer than
// two pages have it), unreadable (reading failed on a page; never consistent, whatever the others show).
export function comparePatterns(pages) {
  const read = pages.filter((p) => !p.error && p.signatures);
  const patterns = {};
  for (const pattern of CONSISTENCY_PATTERNS) {
    const sig = (p) => p.signatures[pattern];
    const compared = read.filter((p) => sig(p) != null && !unreadable(sig(p)));
    const result = {
      status: 'not_compared',
      shared: [],
      differs: [],
      absent: read.filter((p) => sig(p) == null).map((p) => p.target),
      unreadable: read.filter((p) => unreadable(sig(p))).map((p) => p.target),
    };
    if (compared.length >= 2) {
      const agree = (a, b) => agreeSignatures(pattern, sig(a), sig(b));
      const groups = largestGroups(compared, agree);
      const group = groups[0];
      if (group.length === compared.length) {
        result.status = 'same';
        result.shared = compared.map((p) => p.target);
      } else if (groups.length === 1 && group.length * 2 > compared.length) {
        result.status = 'differs';
        result.shared = compared.filter((p) => group.includes(p)).map((p) => p.target);
        result.differs = compared.filter((p) => !group.includes(p)).map((p) => p.target);
      } else {
        result.status = 'split';
        result.differs = compared.filter((p) => compared.some((o) => o !== p && !agree(p, o))).map((p) => p.target);
      }
    }
    if (result.unreadable.length) result.status = 'unreadable';
    patterns[pattern] = result;
  }
  return patterns;
}

const PAGER_PARTS = [
  ['range-text', 'range'],
  ['page-size-select', 'size'],
  ['numbered', 'page numbers'],
  ['prev-next', 'prev/next'],
  ['load-more', 'load more'],
];
const ACTION_PLACES = { 'header-right': 'action right', 'header-left': 'action left', 'below-title': 'action below title' };

// A signature in a few words: "range, size, prev/next", "search left, status tabs", "h1 20px, breadcrumb, action right".
export function describeSignature(pattern, s) {
  if (s == null) return 'none';
  if (unreadable(s)) return 'unreadable';
  let parts;
  if (pattern === 'pagination') {
    parts = PAGER_PARTS.filter(([kind]) => s.kinds.includes(kind)).map(([, name]) => name);
    if (s.position === 'above') parts.push('above the table');
  } else if (pattern === 'filterBar') {
    parts = [s.search !== 'none' && `search ${s.search}`, s.status !== 'none' && `status ${s.status}`, s.others === 'inline' ? 'inline filters' : s.others === 'panel' ? 'filter panel' : null];
  } else {
    parts = [`${s.tag} ${s.fontSize}px`, s.breadcrumb && 'breadcrumb', ACTION_PLACES[s.action]];
  }
  return parts.filter(Boolean).join(', ') || 'none';
}

// A short name for each target: the file or the last part of the URL path, without .html; the whole target when two
// would read the same.
export function pageLabels(targets) {
  const short = targets.map((target) => {
    let name = '';
    try {
      if (/^(?:https?|file):/i.test(target)) {
        const u = new URL(target);
        name = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '') || u.host;
      } else {
        name = target.split(/[\\/]/).filter(Boolean).pop() || '';
      }
    } catch {
      name = '';
    }
    return name.replace(/\.html?$/i, '') || target;
  });
  return short.map((name, i) => (short.indexOf(name) === short.lastIndexOf(name) ? name : targets[i]));
}

// The targets that differ from the others in any pattern, in the order given.
const differing = (report) => report.pages.map((p) => p.target).filter((t) => Object.values(report.patterns).some((r) => r.differs.includes(t)));

// 2 when a page or a pattern could not be read; 1 when pages differ; else 0.
export function consistencyExitCode(report) {
  if (report.pages.some((p) => p.error) || Object.values(report.patterns).some((r) => r.unreadable.length)) return 2;
  return Object.values(report.patterns).some((r) => r.status === 'differs' || r.status === 'split') ? 1 : 0;
}

const listOf = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

// A table with a row per page and a column per pattern, a line per pattern, then how many pages differ.
export function formatConsistency(report) {
  const { pages, patterns } = report;
  const labels = pageLabels(pages.map((p) => p.target));
  const label = new Map(pages.map((p, i) => [p.target, labels[i]]));
  const mark = (pattern, target) => {
    const r = patterns[pattern];
    if (r.unreadable.includes(target)) return '?';
    if (!r.differs.includes(target)) return '';
    return r.status === 'split' ? '≠' : '✗';
  };
  const cells = pages.map((p) => [
    label.get(p.target),
    ...CONSISTENCY_PATTERNS.map((pattern) => (p.error ? 'could not read' : describeSignature(pattern, p.signatures[pattern]))),
  ]);
  const head = ['Page', ...CONSISTENCY_PATTERNS.map((pattern) => PATTERN_NAMES[pattern])];
  const widths = head.map((h, col) => Math.max(h.length, ...cells.map((row) => row[col].length)));
  const line = (row, marks) =>
    row
      .map((cell, col) => (col === 0 ? cell.padEnd(widths[col]) : `${cell.padEnd(widths[col])} ${(marks[col - 1] || '').padEnd(1)}`))
      .join('   ')
      .trimEnd();
  const lines = [
    `Consistency of ${pages.length} pages: pagination, filter bar and page header`,
    '',
    line(head, []),
    ...pages.map((p, i) => line(cells[i], CONSISTENCY_PATTERNS.map((pattern) => mark(pattern, p.target)))),
    '',
  ];
  for (const p of pages) {
    if (p.error) lines.push(`✗ ${label.get(p.target)}: could not read: ${p.error}`);
    else if (p.loadingPlaceholders > 0) lines.push(`! ${label.get(p.target)}: still loading after 8 s (${p.loadingPlaceholders} loading placeholder(s)), so its patterns were read from a loading state.`);
    if (p.missingStyles?.length) lines.push(`! ${label.get(p.target)}: ${notLoaded(p.missingStyles)}.`);
  }
  for (const pattern of CONSISTENCY_PATTERNS) {
    const r = patterns[pattern];
    const name = PATTERN_NAMES[pattern];
    const names = (targets) => listOf(targets.map((t) => label.get(t)));
    if (r.unreadable.length) {
      const errors = r.unreadable.map((t) => `${label.get(t)}: ${pages.find((p) => p.target === t).signatures[pattern].error}`);
      lines.push(`? ${name}: could not be read on ${errors.join('; ')}`);
    } else if (r.status === 'same') {
      lines.push(`✓ ${name}: the same on ${r.shared.length} pages${r.absent.length ? ` (none on ${names(r.absent)})` : ''}`);
    } else if (r.status === 'differs') {
      const shared = describeSignature(pattern, pages.find((p) => p.target === r.shared[0]).signatures[pattern]);
      lines.push(`✗ ${name}: ${names(r.differs)} ${r.differs.length === 1 ? 'differs' : 'differ'} from the pattern ${r.shared.length} of ${r.shared.length + r.differs.length} pages share (${shared})`);
    } else if (r.status === 'split') {
      lines.push(`≠ ${name}: no pattern most pages share; ${names(r.differs)} disagree. Choose one (DESIGN.md › Shared patterns) and move every page to it`);
    } else {
      lines.push(`– ${name}: on fewer than two pages, not compared`);
    }
  }
  const differ = differing(report);
  const shown = new Set(pages.flatMap((p) => CONSISTENCY_PATTERNS.map((pattern) => mark(pattern, p.target))));
  const none = pages.some((p) => !p.error && CONSISTENCY_PATTERNS.some((pattern) => p.signatures[pattern] == null));
  const legend = [
    shown.has('✗') && '✗ differs from the pattern most pages share',
    shown.has('≠') && '≠ no pattern most pages share',
    shown.has('?') && '? could not be read',
    none && 'none: not on the page, not compared',
  ].filter(Boolean);
  let verdict;
  if (differ.length) verdict = `${differ.length} of ${pages.length} pages ${differ.length === 1 ? 'differs' : 'differ'}.`;
  else if (consistencyExitCode(report) === 2) verdict = 'No page differs in what could be read, but a page or pattern could not be read.';
  else verdict = 'No page differs.';
  lines.push('', [verdict, legend.join(' · ')].filter(Boolean).join(' '));
  return lines.join('\n');
}

const consistencyMarkdown = (report) => ['### Consistency', '', '```text', formatConsistency(report), '```', ''].join('\n');
const consistencyGithub = (report) => {
  const text = formatConsistency(report);
  const lines = text.split('\n').filter((line) => /^[✗≠?] /.test(line));
  return [...lines.map((line) => annotation('error', 'consistency', line)), text].join('\n');
};

// ------------------------------------------------------------------ the browser

const AUDIT_JS = fileURLToPath(new URL('./audit.js', import.meta.url));
const START_TIMEOUT_MS = 60000; // the first start on a cold CI machine can take longer than 15 s
const CALL_TIMEOUT_MS = 15000;
const LOAD_TIMEOUT_MS = 30000;
const NETWORK_IDLE = { quietMs: 500, timeoutMs: 15000 };
const SETTLE = { quietMs: 800, capMs: 8000 };
const SETTLE_TIMEOUT_MS = SETTLE.capMs + 10000;
const AUDIT_TIMEOUT_MS = 30000;
const PROFILE_PREFIX = 'eaui-audit-';
const STALE_PROFILE_MS = 24 * 3600 * 1000;

// Browsers of this process, stopped and removed if the process is interrupted.
const ACTIVE = new Set();

// Removes temp profiles that a killed run left behind: eaui-audit-* folders older than a day. A folder still in use
// is either recent or locked by its browser; anything else in dir is never touched.
export function sweepStaleProfiles({ dir = tmpdir(), olderThanMs = STALE_PROFILE_MS, now = Date.now() } = {}) {
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    if (!name.startsWith(PROFILE_PREFIX)) continue;
    const path = join(dir, name);
    try {
      const stat = lstatSync(path); // a link is not followed
      if (stat.isDirectory() && now - stat.mtimeMs >= olderThanMs) rmSync(path, { recursive: true, force: true });
    } catch {
      // in use, or another user's
    }
  }
}

// Reads NUL-separated JSON messages from text chunks split anywhere. A message that is not JSON, or a handler that
// throws, goes to onError instead of throwing out of a stream callback.
export function createMessageReader(onMessage, onError) {
  let buffer = '';
  return (text) => {
    buffer += text;
    for (let end = buffer.indexOf('\0'); end >= 0; end = buffer.indexOf('\0')) {
      const raw = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      let message;
      try {
        message = JSON.parse(raw);
      } catch {
        onError(new Error(`The browser sent a message that is not JSON: ${raw.slice(0, 80)}`));
        continue;
      }
      try {
        onMessage(message);
      } catch (err) {
        onError(err);
      }
    }
  };
}

// Chrome features Playwright 1.64.1 turns off (chromiumSwitches.ts), minus the ones that only matter to its request
// interception: background downloads and queries of a fresh profile, Translate, media routing, relaunches that lose
// the pipe (AutoDeElevate on Windows, Edge's forced sign-in and updater).
const DISABLED_FEATURES = [
  'AvoidUnnecessaryBeforeUnloadCheckSync',
  'DestroyProfileOnBrowserClose',
  'DialMediaRouteProvider',
  'GlobalMediaControls',
  'HttpsUpgrades',
  'LensOverlay',
  'MediaRouter',
  'PaintHolding',
  'ThirdPartyStoragePartitioning',
  'Translate',
  'AutoDeElevate',
  'OptimizationHints',
  'NetworkTimeServiceQuerying',
  'AimEnabled',
  'msForceBrowserSignIn',
  'msEdgeUpdateLaunchServicesPreferredVersion',
];

// Why Chrome's sandbox cannot start here, or null when it can. Only on Linux: as root Chrome refuses to start
// sandboxed, most containers lack the namespaces it needs, and CI runners such as GitHub's Ubuntu 24.04 block them
// with AppArmor. On a personal machine the sandbox stays on.
export function sandboxBlocked({ platform = process.platform, uid = process.getuid?.(), env = process.env, exists = existsSync } = {}) {
  if (platform !== 'linux') return null;
  if (uid === 0) return 'root';
  if (env.container || exists('/.dockerenv') || exists('/run/.containerenv')) return 'container';
  if (/^(?:1|true)$/i.test(env.CI || '')) return 'CI';
  return null;
}

// Launch flags: headless over a pipe, with the switches Playwright 1.64.1 launches Chromium with, so pages render as
// they do in the benchmark and a fresh profile does no background work (default apps, model downloads, component
// extensions). --no-sandbox only when sandbox is false: see sandboxBlocked and the --no-sandbox flag.
export function browserArgs({ platform = process.platform, sandbox = true } = {}) {
  const args = [
    '--headless=new',
    '--remote-debugging-pipe',
    '--hide-scrollbars',
    '--mute-audio',
    '--disable-field-trial-config',
    '--disable-background-networking',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-back-forward-cache',
    '--disable-breakpad',
    '--disable-client-side-phishing-detection',
    '--disable-component-extensions-with-background-pages',
    '--disable-component-update',
    '--no-default-browser-check',
    '--disable-default-apps',
    '--disable-dev-shm-usage',
    '--disable-edgeupdater',
    '--disable-extensions',
    `--disable-features=${DISABLED_FEATURES.join(',')}`,
    '--allow-pre-commit-input',
    '--disable-hang-monitor',
    '--disable-ipc-flooding-protection',
    '--disable-popup-blocking',
    '--disable-prompt-on-repost',
    '--disable-renderer-backgrounding',
    '--disable-updater-scheduler',
    '--force-color-profile=srgb',
    '--metrics-recording-only',
    '--no-first-run',
    '--password-store=basic',
    '--use-mock-keychain',
    '--no-service-autorun',
    '--disable-search-engine-choice-screen',
    '--edge-skip-compat-layer-relaunch',
    '--disable-infobars',
    '--disable-sync',
  ];
  if (!sandbox) args.push('--no-sandbox');
  return args;
}

const delay = (ms) => new Promise((done) => setTimeout(done, ms));

// Waits for promise, at most ms. The timer is cleared either way, so it never keeps the process alive.
async function within(promise, ms) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((done) => (timer = setTimeout(done, ms)))]);
  } finally {
    clearTimeout(timer);
  }
}

// A DevTools-protocol connection to a browser started with --remote-debugging-pipe: JSON messages separated by
// NUL bytes, written to the browser's fd 3 and read from its fd 4.
class Browser {
  // A browser that exits fails at once; one that says nothing, after startTimeoutMs.
  static async launch(executable, { sandbox = true, startTimeoutMs = START_TIMEOUT_MS } = {}) {
    const profile = mkdtempSync(join(tmpdir(), PROFILE_PREFIX));
    let child;
    try {
      child = spawn(executable, [...browserArgs({ sandbox }), `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
    } catch (err) {
      rmSync(profile, { recursive: true, force: true });
      throw new Error(`Browser could not start (${err.code || err.message}): ${executable}`);
    }
    const browser = new Browser(child, profile);
    ACTIVE.add(browser);
    try {
      await browser.send('Browser.getVersion', {}, undefined, startTimeoutMs);
      return browser;
    } catch (err) {
      await delay(100); // let the last stderr lines arrive
      const reason = browser.exitCode ?? (err.timeout ? `no answer in ${startTimeoutMs / 1000} s` : err.message);
      const tail = browser.stderr.trim().split(/\r?\n/).slice(-5).join('\n');
      await browser.close();
      const hint = sandbox && /sandbox/i.test(tail) ? '\nChrome could not start its sandbox here. If this is a container or a CI runner, pass --no-sandbox.' : '';
      throw new Error(`Browser could not start (${reason}): ${tail || executable}${hint}`);
    }
  }

  constructor(child, profile) {
    this.child = child;
    this.profile = profile;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Set();
    this.waiters = new Set();
    this.stderr = '';
    this.failure = null;
    this.exitCode = null;
    this.exited = new Promise((done) => {
      child.once('exit', (code, signal) => {
        this.exitCode = code ?? signal;
        this.fail(new Error(`Browser exited (${this.exitCode})`));
        done();
      });
      child.once('error', (err) => {
        this.exitCode = err.code || err.message;
        this.fail(err);
        done();
      });
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (text) => {
      this.stderr = (this.stderr + text).slice(-8000);
    });
    child.stdio[3].on('error', () => {}); // EPIPE once the browser has gone
    const input = child.stdio[4];
    input.setEncoding('utf8');
    input.on('data', createMessageReader((message) => this.dispatch(message), (err) => this.fail(err)));
    input.on('error', (err) => this.fail(err));
  }

  fail(err) {
    this.failure = this.failure || err;
    for (const { reject } of this.pending.values()) reject(this.failure);
    this.pending.clear();
    for (const cancel of this.waiters) cancel(null);
  }

  dispatch(message) {
    if (message.id !== undefined) {
      const call = this.pending.get(message.id);
      if (!call) return;
      this.pending.delete(message.id);
      if (message.error) call.reject(new Error(`${call.method}: ${message.error.message}`));
      else call.resolve(message.result);
      return;
    }
    for (const listener of this.listeners) listener(message);
  }

  // A protocol call. It rejects with err.timeout = true when the browser has not answered within timeoutMs.
  send(method, params = {}, sessionId = undefined, timeoutMs = CALL_TIMEOUT_MS) {
    if (this.failure) return Promise.reject(this.failure);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(Object.assign(new Error(`${method} did not respond within ${Math.round(timeoutMs / 1000)} s`), { timeout: true }));
      }, timeoutMs);
      const settle = (fn) => (value) => {
        clearTimeout(timer);
        fn(value);
      };
      this.pending.set(id, { resolve: settle(resolve), reject: settle(reject), method });
      this.child.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
    });
  }

  // Calls listener(message) for every event until the returned function is called.
  on(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // { promise, cancel }: the promise gives the first event that matches, or null after timeoutMs, on cancel()
  // or when the browser goes away.
  waitFor(match, timeoutMs) {
    let cancel;
    const promise = new Promise((resolve) => {
      const timer = setTimeout(() => cancel(null), timeoutMs);
      const off = this.on((message) => match(message) && cancel(message));
      cancel = (value = null) => {
        clearTimeout(timer);
        off();
        this.waiters.delete(cancel);
        resolve(value);
      };
      this.waiters.add(cancel);
    });
    return { promise, cancel };
  }

  async close() {
    if (!this.failure) await within(this.send('Browser.close').catch(() => {}), 5000);
    if (this.exitCode === null) {
      await within(this.exited, 5000);
      if (this.exitCode === null) {
        this.child.kill();
        await within(this.exited, 2000);
      }
      if (this.exitCode === null) {
        this.child.kill('SIGKILL'); // a browser that ignores SIGTERM
        await within(this.exited, 2000);
      }
      if (this.exitCode === null) this.child.unref(); // never keep this process alive for it
    }
    for (const stream of this.child.stdio) if (stream) stream.destroy();
    this.removeProfile();
    ACTIVE.delete(this);
  }

  // On Ctrl+C or SIGTERM, or a page past --timeout: stop at once, without the protocol, and try to remove the profile.
  abort() {
    try {
      this.child.kill('SIGKILL');
    } catch {
      // already gone
    }
    this.removeProfile();
    ACTIVE.delete(this);
  }

  // On Windows the browser's helper processes hold profile files for a moment after it exits; retry for about 2 s.
  removeProfile() {
    try {
      rmSync(this.profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch {
      // still held: the next run's sweep removes the folder
    }
  }
}

// Runs in the page: the benchmark's settle. Resolves with the number of loading placeholders still present.
// waitForPlaceholders: false (for ?state=loading, which holds its skeleton) counts them without waiting.
async function settleInPage({ quietMs, capMs, waitForPlaceholders = true }) {
  const started = Date.now();
  await new Promise((resolve) => {
    let quiet = null;
    let cap = null;
    const observer = new MutationObserver(() => {
      clearTimeout(quiet);
      quiet = setTimeout(done, quietMs);
    });
    function done() {
      observer.disconnect();
      clearTimeout(quiet);
      clearTimeout(cap);
      resolve();
    }
    observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    quiet = setTimeout(done, quietMs);
    cap = setTimeout(done, capMs);
  });
  const remaining = waitForPlaceholders ? Math.max(0, capMs - (Date.now() - started)) : 0;
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  };
  // A placeholder is a visible, text-less block of at least 12×12 px; small dots and pulsing badges with text are decoration.
  const placeholder = (el) => {
    const r = el.getBoundingClientRect();
    return visible(el) && !el.textContent.trim() && r.width >= 12 && r.height >= 12;
  };
  const count = () =>
    [...document.querySelectorAll('[aria-busy="true"]')].filter(visible).length +
    [...document.querySelectorAll('.animate-pulse')].filter((el) => !el.closest('[aria-busy="true"]') && placeholder(el)).length;
  const left = await new Promise((resolve) => {
    const end = Date.now() + remaining;
    const tick = () => {
      const n = count();
      if (n === 0 || Date.now() >= end) resolve(n);
      else setTimeout(tick, 100);
    };
    tick();
  });
  // A font host that never answers must not hold the page.
  await Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 3000))]);
  for (const animation of document.getAnimations()) {
    try {
      animation.finish();
    } catch {
      // infinite animations (spinners, pulses) cannot finish
    }
  }
  window.scrollTo(0, 0);
  // Frames do not run while a stylesheet that never answers blocks rendering, so do not wait for them forever.
  await new Promise((resolve) => {
    setTimeout(resolve, 1000);
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
  return left;
}

// Runs in the page: the address of its Tailwind script (the v3 Play CDN or the v4 browser build) when the page has no
// Tailwind styles, else null. It has them when the script ran (v3 sets window.tailwind, v4 writes a style element), or
// when the base styles arrived another way, as in the prebuilt stylesheet that the skill's page templates link: v3 sets
// custom properties on every element, v4 theme variables on the root.
function tailwindInPage() {
  const vars = getComputedStyle(document.body || document.documentElement);
  const script = [...document.scripts].find((s) => /cdn\.tailwindcss\.com|@tailwindcss\/browser/.test(s.src));
  const ran = typeof window.tailwind !== 'undefined' || [...document.querySelectorAll('style')].some((s) => /^\/\*! tailwindcss v/.test(s.textContent));
  const styled = ran || ['--tw-ring-offset-width', '--tw-border-spacing-x', '--default-font-family'].some((name) => vars.getPropertyValue(name).trim() !== '');
  return script && !styled ? script.src : null;
}

// Runs in the page, with the addresses of the stylesheets that did not load. missing: those this screen asks for, so not
// one for print, an alternate one or one that a fallback replaced. needed: whether the page cannot be judged without
// them, because one comes from its own site or because most of the page's classes have no styles left. A font or widget
// stylesheet from another site leaves the page's own classes styled; a CSS framework from a CDN does not.
function missingStylesInPage(failed) {
  const missing = new Set();
  let css = '';
  let hidden = false; // a stylesheet of another site loaded, and its rules cannot be read
  const read = (sheet) => {
    if (sheet.disabled || !matchMedia(sheet.media.mediaText || 'all').matches) return;
    let rules = null;
    try {
      rules = [...sheet.cssRules];
    } catch {
      // another site's
    }
    if (failed.includes(sheet.href) && !(rules && rules.length)) return void missing.add(sheet.href);
    if (!rules) hidden = true;
    for (const rule of rules || []) {
      if (rule.styleSheet) read(rule.styleSheet);
      else css += rule.cssText;
    }
  };
  [...document.styleSheets, ...document.adoptedStyleSheets].forEach(read);
  const styled = new Set(css.match(/\.(?:\\[\da-f]{1,6} ?|\\.|[\w-]|[^\x00-\x7f])+/gi));
  const classes = [...new Set([...document.querySelectorAll('body [class]')].flatMap((el) => [...el.classList]))];
  const bare = classes.filter((c) => !styled.has(`.${CSS.escape(c)}`)).length;
  const own = [...missing].some((href) => new URL(href).hostname === location.hostname);
  return { missing: [...missing], needed: missing.size > 0 && (own || (!hidden && bare * 2 > classes.length)) };
}

// Runs in the page: whether it shows anything the audit can measure (visible text, a form control or a canvas) where its
// content belongs: the main region, since a sidebar still shows when the page inside it crashed, or else the body. Text
// kept for screen readers does not count. frame: the address of a frame that fills an otherwise empty page.
function contentInPage() {
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && r.right > 0 && r.bottom > 0 && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  };
  const shows = (root) => {
    if ([...root.querySelectorAll('input, select, textarea, button, canvas')].some(shown)) return true;
    const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) if (texts.currentNode.nodeValue.trim() && shown(texts.currentNode.parentElement)) return true;
    return false;
  };
  const mains = [...document.querySelectorAll('main, [role="main"]')].filter((el) => el.checkVisibility()); // an empty one still has a box
  const frame = [...document.querySelectorAll('iframe[src], frame[src]')].find(shown);
  return { shows: (mains.length ? mains : [document.body]).some((root) => root && shows(root)), main: mains.length > 0, frame: frame ? frame.src : null };
}

// Runs in the page: what checkState compares. Main-content text; visible actions (buttons and links outside navigation)
// by name with their count; data rows (two or more filled cells, so a "No orders yet" row spanning the table and
// skeleton rows do not count, and neither do label–value rows such as "Customer | Minh Phat"); visible role="alert"
// messages; loading placeholders, counted as settleInPage does.
function snapshotInPage() {
  const root = document.querySelector('main, [role="main"]') || document.body;
  const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  };
  const actions = {};
  for (const el of root.querySelectorAll('button, a[href], [role="button"]')) {
    if (!visible(el) || el.disabled || el.closest('nav, [role="navigation"]')) continue;
    const name = clean(el.getAttribute('aria-label') || el.innerText || el.getAttribute('title'));
    if (name) actions[name] = (actions[name] || 0) + 1;
  }
  let rows = 0;
  for (const row of root.querySelectorAll('tbody tr, [role="row"]')) {
    if (!visible(row) || row.closest('thead') || row.querySelector('[role="columnheader"]')) continue;
    const cells = row.querySelectorAll('td, th, [role="cell"], [role="gridcell"], [role="rowheader"]');
    // A row header and one value is a label–value row: a field of the record, which stays when its lists are empty.
    const labelValue = cells.length === 2 && (cells[0].tagName === 'TH' || cells[0].getAttribute('role') === 'rowheader');
    if (!labelValue && [...cells].filter((c) => clean(c.innerText)).length >= 2) rows++;
  }
  const alerts = [...document.querySelectorAll('[role="alert"], [aria-live="assertive"]')]
    .filter((el) => visible(el) && clean(el.innerText))
    .map((el) => clean(el.innerText).slice(0, 120));
  const placeholder = (el) => {
    const r = el.getBoundingClientRect();
    return visible(el) && !el.textContent.trim() && r.width >= 12 && r.height >= 12;
  };
  const placeholders =
    [...document.querySelectorAll('[aria-busy="true"]')].filter(visible).length +
    [...document.querySelectorAll('.animate-pulse')].filter((el) => !el.closest('[aria-busy="true"]') && placeholder(el)).length;
  return { text: clean(root.innerText), actions, rows, alerts, placeholders };
}

// Runs in the page: the controls --checks uses, outside open dialogs. A control's name is its aria-label or its text. A
// link in a nav opens another page, so it is no control of this one. Marks the first destructive action that can be
// clicked data-eaui-confirm, so confirmTargetInPage can find it; disabled names one when every one is disabled.
function controlsInPage(patterns) {
  const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  };
  const name = (el) => clean(el.getAttribute('aria-label') || el.innerText || el.getAttribute('title'));
  const re = (source) => new RegExp(source, 'iu');
  const controls = [...document.querySelectorAll('button, a[href], [role="button"], [role="menuitem"]')].filter(
    (el) => visible(el) && !el.closest('[role="dialog"], [role="alertdialog"], dialog') && !(el.matches('a') && el.closest('nav, [role="navigation"]'))
  );
  // Whether el stands in a filter bar: a search box, a select or a filter button in the same block, or in a block beside
  // it, up to the page title or the records.
  const inFilterBar = (el) => {
    const beyond = 'h1, table, [role="table"], [role="grid"], [role="row"]';
    const holds = (block, selector) => block.matches(selector) || block.querySelector(selector);
    const filters = (block) =>
      holds(block, `${patterns.search}, select, [role="combobox"]`) || controls.some((c) => c !== el && block.contains(c) && re(patterns.filterRe).test(name(c)));
    if (el.closest(beyond)) return false;
    let bar = el;
    while (bar.parentElement && bar.parentElement !== document.body && !holds(bar.parentElement, beyond)) bar = bar.parentElement;
    if (filters(bar)) return true;
    for (const side of ['previousElementSibling', 'nextElementSibling']) {
      for (let block = bar[side]; block && !holds(block, beyond); block = block[side]) if (filters(block)) return true;
    }
    return false;
  };
  // A tab or a pressed button such as "Ngừng hoạt động" (Inactive) filters by a status, and a reset button clears a form.
  const deletes = (el) =>
    re(patterns.destructiveRe).test(name(el)) &&
    !re(patterns.notDestructiveRe).test(name(el)) &&
    !el.matches('[role="tab"], [aria-pressed], [type="reset"]') &&
    !(re(patterns.clearsRe).test(name(el)) && inFilterBar(el));
  const enabled = (el) => !el.matches(':disabled') && !el.closest('[aria-disabled="true"], [inert]') && getComputedStyle(el).pointerEvents !== 'none';
  const destructives = controls.filter(deletes);
  const destructive = destructives.find(enabled);
  if (destructive) destructive.setAttribute('data-eaui-confirm', '');
  return {
    search: [...document.querySelectorAll(patterns.search)].some((el) => visible(el) && !el.disabled && !el.readOnly),
    exports: controls.map(name).filter((n) => re(patterns.exportRe).test(n)),
    print: controls.some((el) => re(patterns.printRe).test(name(el))),
    destructive: destructive ? name(destructive) : null,
    disabled: !destructive && destructives.length ? name(destructives[0]) : null,
    live: document.querySelectorAll('[role="status"], [role="alert"], [aria-live]').length,
  };
}

// Runs in the page: short texts that hold a number, outside the table body, rows, controls and dialogs (a count such as
// "48 orders" or "12 of 48"), and whether the page says nothing matches.
function countsInPage(patterns) {
  const root = document.querySelector('main, [role="main"]') || document.body;
  const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  };
  const skip = 'tbody, [role="row"], button, a, [role="button"], select, option, script, style, [role="dialog"], [role="alertdialog"], dialog';
  const numbers = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!/\d/.test(node.nodeValue) || !el || el.closest(skip) || !visible(el)) continue;
    numbers.push(clean(el.innerText).slice(0, 80));
  }
  return { numbers, noResults: new RegExp(patterns.noResultsRe, 'i').test(root.innerText) };
}

// Runs in the page: focuses the list's own search box and selects its text, so typing replaces it. A box in the app's
// header, a nav or an aside searches something else, so it is taken only when there is no other; of the others, the one
// nearest to the top of the table with the most rows, or the first of those in one line. Returns null, or its name and
// the button that Enter would click (its form's first submit button) when that button does not search.
function focusSearchInPage(patterns) {
  const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  };
  const middle = (el) => el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2;
  const rows = (table) => table.querySelectorAll('tr, [role="row"]').length;
  const [table] = [...document.querySelectorAll('table, [role="table"], [role="grid"]')].filter(visible).sort((a, b) => rows(b) - rows(a));
  const far = (el) => (table ? Math.abs(middle(el) - table.getBoundingClientRect().top) : 0);
  const MAIN = 'main, [role="main"]';
  const aside = (el) =>
    Boolean(el.closest('nav, aside, [role="navigation"], [role="banner"], [role="complementary"]') || (el.closest('header') && !el.closest(`${MAIN}, section, article`)));
  const rank = (el) => (aside(el) ? 2 : 0) + (el.closest(MAIN) ? 0 : 1);
  const all = [...document.querySelectorAll(patterns.search)].filter((box) => visible(box) && !box.disabled && !box.readOnly);
  const best = Math.min(...all.map(rank));
  const boxes = all.filter((box) => rank(box) === best);
  const nearest = Math.min(...boxes.map(far));
  const el = boxes.find((box) => far(box) < nearest + 24);
  if (!el) return null;
  el.scrollIntoView({ block: 'center' });
  el.focus();
  if (typeof el.select === 'function') el.select();
  if (document.activeElement !== el) return null;
  const labelledBy = document.getElementById(el.getAttribute('aria-labelledby') || '');
  const labels = [labelledBy && labelledBy.innerText, el.getAttribute('aria-label'), ...[...(el.labels || [])].map((l) => l.innerText), el.placeholder, el.title];
  const submits = el.form ? [...document.querySelectorAll('button, input')].filter((b) => b.form === el.form && /^(submit|image)$/.test(b.type)) : [];
  const button = submits.length ? clean(submits[0].getAttribute('aria-label') || submits[0].innerText || submits[0].value || submits[0].alt || submits[0].title) : '';
  // An icon button without a name is taken for the search only when the form has no other.
  const searches = !submits.length || (button ? new RegExp(patterns.applyRe, 'iu').test(button) : submits.length === 1);
  return { name: clean(labels.find((t) => clean(t))).slice(0, 80), unsafe: searches ? null : button || 'a button without a name' };
}

// Runs in the page: the centre of the action controlsInPage marked, scrolled into view.
function confirmTargetInPage() {
  const el = document.querySelector('[data-eaui-confirm]');
  if (!el) return null;
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

// Runs in the page: whether a dialog shows.
function dialogInPage() {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open]')].some(visible);
}

// Runs in the page, in print media: what would print.
function printInPage() {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  return {
    h1: [...document.querySelectorAll('h1')].some(visible),
    nav: [...document.querySelectorAll('nav, aside, [role="navigation"]')].filter(visible).length,
    buttons: [...document.querySelectorAll('button')].filter(visible).length,
  };
}

// Runs in the page: the --consistency signatures of the pagination, the filter bar and the page header, read as the
// project's consistency grader (tests/agent-eval/consistency/grade.mjs) reads them, so equivalent markup reads the same:
// icon-only Previous/Next found by name, chips as buttons or links, tabs, range text anywhere near the table, English
// and Vietnamese labels. The results are the visible table, role="table" or role="grid" with the most data rows; a page
// without one has no pagination or filter bar (null). Sidebars, top bars and menus are skipped. A pattern the page does
// not have is null; one whose reading threw is { error }. search: the CSS selector for a search box.
function patternsInPage(SEARCH) {
  const all = (root, sel) => Array.from(root.querySelectorAll(sel));
  const rectOf = (el) => el.getBoundingClientRect();
  const vis = (el) => {
    const r = rectOf(el);
    if (!r.width && !r.height) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const text = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();
  const main = document.querySelector('main, [role="main"]') || document.body;
  // Chrome (sidebar, navigation, menus) never holds the page's content, so a layout wrapper around <main> is not chrome;
  // a sidebar at the left edge whose only h1 is its brand or logo still is.
  const CHROME = 'aside, nav, [role="navigation"], [class*="sidebar" i], [class*="menu" i], [class*="topbar" i]';
  // Tabs that filter the list by status can be a nav, too: <nav aria-label="Filter by status"> with pressed buttons.
  const filtersList = (c) => c.matches('nav, [role="navigation"]') && main.contains(c) && (/status|filter|trạng thái|tình trạng|lọc/i.test(c.getAttribute('aria-label') || '') || c.querySelectorAll('[aria-pressed], [role="tab"]').length > 1);
  const chromeCache = new Map();
  const isChromeEl = (c) => {
    if (!chromeCache.has(c)) {
      const brandOnly = (h) => {
        const b = h.closest('[class*="brand" i], [class*="logo" i]');
        return !!b && c.contains(b);
      };
      const heads = all(c, 'h1');
      const brandH1 = heads.length > 0 && c.matches('aside, nav') && rectOf(c).left <= 8 && heads.every(brandOnly);
      chromeCache.set(c, c.matches(CHROME) && !filtersList(c) && !c.contains(main) && !c.querySelector('main, [role="main"], table, [role="table"], [role="grid"], [role="row"]') && (!heads.length || brandH1));
    }
    return chromeCache.get(c);
  };
  const inChrome = (el) => {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) if (isChromeEl(e)) return true;
    return false;
  };
  const accName = (el) => {
    const direct = el.getAttribute('aria-label');
    if (direct && direct.trim()) return direct.trim();
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const t = by.split(/\s+/).map((id) => (document.getElementById(id) || {}).textContent || '').join(' ').trim();
      if (t) return t.replace(/\s+/g, ' ');
    }
    const t = text(el);
    if (t) return t;
    const title = el.getAttribute('title');
    if (title && title.trim()) return title.trim();
    const inner = el.querySelector('[aria-label], img[alt], svg title, [title]');
    if (inner) return (inner.getAttribute('aria-label') || inner.getAttribute('alt') || inner.getAttribute('title') || inner.textContent || '').trim();
    return '';
  };
  const stripMarks = (s) => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').trim();
  // Search boxes: the audit's selector, plus a visible text input whose label reads as search ("Search", "Tìm kiếm").
  const SEARCH_LABEL = /search|tìm kiếm|tìm/i;
  const labelText = (el) => {
    const names = Array.from(el.labels || []).map(text);
    const by = el.getAttribute('aria-labelledby');
    if (by) names.push(...by.split(/\s+/).map((id) => text(document.getElementById(id) || document.createElement('i'))));
    return names.join(' ');
  };
  const searchBoxes = () =>
    all(document, 'input, [role="searchbox"]').filter((b) => (b.matches(SEARCH) || (b.tagName === 'INPUT' && /^(?:text|)$/i.test(b.getAttribute('type') || '') && SEARCH_LABEL.test(labelText(b)))) && vis(b) && !b.closest('aside'));
  const CELL = 'td, [role="cell"], [role="gridcell"]';
  const cellsOf = (row) => {
    const c = all(row, CELL);
    return c.length ? c : [row];
  };

  // The results: the visible table or grid with the most data rows (a row spanning the table, such as "No orders
  // yet", is not a data row).
  const isData = (r) => {
    if (!vis(r)) return false;
    const cells = all(r, 'td, th, [role="cell"], [role="gridcell"]');
    return !(cells.length === 1 && (Number(cells[0].getAttribute('colspan')) > 1 || cells[0].classList.contains('empty')));
  };
  const tableRows = (t) =>
    (t.tagName === 'TABLE' ? all(t, 'tbody tr').filter((r) => !r.closest('thead')) : all(t, '[role="row"]').filter((r) => !r.querySelector('[role="columnheader"]'))).filter(isData);
  let table = null;
  let dataRows = [];
  for (const t of all(document, 'table, [role="table"], [role="grid"]').filter(vis)) {
    const rows = tableRows(t);
    if (!table || rows.length > dataRows.length) {
      table = t;
      dataRows = rows;
    }
  }
  const rowSet = new Set(dataRows);
  const inRow = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) if (rowSet.has(e)) return true;
    return false;
  };
  const inTable = (el) => inRow(el) || !!(table && table.contains(el) && !el.closest('tfoot'));
  // The list's own search: the visible box nearest the table's top edge (a global search in the top bar is further away).
  const listSearchBox = (ok) => {
    let box = null;
    let best = Infinity;
    const top = table ? rectOf(table).top : 0;
    for (const b of searchBoxes()) {
      if (!ok(b)) continue;
      const r = rectOf(b);
      const d = Math.abs(r.top + r.height / 2 - top);
      if (d < best) {
        best = d;
        box = b;
      }
    }
    return box;
  };

  const out = {};
  const guard = (name, fn) => {
    try {
      out[name] = fn();
    } catch (e) {
      out[name] = { error: String((e && e.message) || e) };
    }
  };

  // The table's container: the nearest section, article, form, region, card or panel around it.
  let container = null;
  if (table) {
    container = table.parentElement;
    for (let el = table.parentElement; el && el !== document.body && el !== main; el = el.parentElement) {
      if (el.matches('section, article, form, [role="region"], [class*="card" i], [class*="panel" i]')) {
        container = el;
        break;
      }
    }
  }

  // ---- pagination: { kinds, position }, kinds from range-text, page-size-select, numbered, prev-next, load-more
  const RANGE = /\d[\d.,]*\s*(?:[–—-]|to|đến)\s*\d[\d.,]*\s*(?:of|trên|của|\/|trong tổng số|trong)\s*\d/i;
  const PREV = /^(?:prev(?:ious)?(?: page)?|back|trước|trang trước|trước đó|lùi)$/i;
  const NEXT = /^(?:next(?: page)?|sau|trang sau|tiếp|tiếp theo|kế tiếp)$/i;
  const MORE = /^(?:load more|show more|view more|see more|more results|xem thêm|tải thêm|hiển thị thêm|thêm nữa)\b/i;
  const PAGE_SIZE_OPT = /^\s*\d{1,3}\s*(?:\/\s*(?:page|trang)|per page|rows|dòng|mục|items?|bản ghi)?\s*$/i;
  const PAGE_SIZE_NAME = /(per page|page size|rows per|items per|mỗi trang|số dòng|số bản ghi|số mục|hiển thị)/i;
  // a total: "Total 128 items", "Tổng số 128 mục"; a page size written as text: "10 / page" (Ant Design)
  const TOTAL = /^(?:total|tổng(?: số)?)\s*:?\s*\d[\d.,]*\s*(?:items?|records?|rows?|results?|mục|bản ghi|dòng|kết quả)?$/i;
  const SIZE_TEXT = /^\d{1,3}\s*\/\s*(?:page|trang)$/i;
  const COUNT = (s) => RANGE.test(s) || TOTAL.test(s);
  const isPageSize = (s) => {
    const opts = all(s, 'option').map((o) => text(o));
    const name = (s.labels && s.labels.length ? text(s.labels[0]) : '') + ' ' + (s.getAttribute('aria-label') || '') + ' ' + (s.getAttribute('title') || '');
    return (opts.length >= 2 && opts.every((o) => PAGE_SIZE_OPT.test(o))) || PAGE_SIZE_NAME.test(name);
  };
  // a button that opens a listbox with a count (MUI's "10" beside "Rows per page") is a page-size control, not a page.
  // MUI writes role="combobox" on that control, and a combobox opens a listbox.
  const isPageSizeButton = (c) => {
    const popup = (c.getAttribute('aria-haspopup') || '').toLowerCase();
    return (popup === 'listbox' || c.getAttribute('role') === 'combobox') && /^\d{1,3}$/.test(text(c));
  };
  const stepName = (c) => {
    const name = stripMarks(accName(c));
    const raw = accName(c).trim();
    // an icon button inside a titled list item (<li title="Next Page"><button aria-label="right">)
    const li = c.closest('li');
    const item = li ? stripMarks(li.getAttribute('title') || '') : '';
    return PREV.test(name) || NEXT.test(name) || PREV.test(item) || NEXT.test(item) || /^[‹«<←❮◀]$/.test(raw) || /^[›»>→❯▶]$/.test(raw);
  };
  // keep narrows what a scope offers (only what follows the table, when the scope is <main>).
  const detectPagination = (scope, keep = () => true) => {
    const kinds = new Set();
    const els = [];
    const ctrls = all(scope, 'button, a, [role="button"], [role="link"], [role="tab"], [role="combobox"]').filter((c) => !c.closest('thead, tbody') && !inRow(c) && vis(c) && keep(c));
    const digits = ctrls.filter((c) => !isPageSizeButton(c) && (/^\d{1,4}$/.test(text(c)) || /^(?:page|trang)\s*\d+$/i.test(c.getAttribute('aria-label') || '')));
    const stepped = ctrls.filter(stepName);
    // A single page number is a numbered pager when it is the current page or sits beside Previous or Next (in a
    // <ul><li><a> pager the current mark is on the li, and Previous and Next are in sibling li elements).
    const ACTIVE_CLASS = /(^|[\s_-])(active|selected|current|is-active)([\s_-]|$)/i;
    const isCurrent = (d) => [d, d.closest('li')].some((e) => e && (e.getAttribute('aria-current') === 'page' || (e.tagName === 'LI' && ACTIVE_CLASS.test(e.getAttribute('class') || ''))));
    const sameRow = (p, d) => p.parentElement === d.parentElement || (p.parentElement && d.parentElement && p.parentElement.tagName === 'LI' && d.parentElement.tagName === 'LI' && p.parentElement.parentElement === d.parentElement.parentElement);
    const lone = digits.length === 1 && (isCurrent(digits[0]) || stepped.some((p) => sameRow(p, digits[0])));
    if (digits.length >= 2 || lone) {
      kinds.add('numbered');
      els.push(...digits);
    }
    for (const c of ctrls) {
      if (stepName(c)) {
        kinds.add('prev-next');
        els.push(c);
      } else if (MORE.test(stripMarks(accName(c)))) {
        kinds.add('load-more');
        els.push(c);
      } else if (isPageSizeButton(c)) {
        kinds.add('page-size-select');
        els.push(c);
      }
    }
    for (const s of all(scope, 'select')) {
      if (inTable(s) || !vis(s) || !keep(s)) continue;
      if (isPageSize(s)) {
        kinds.add('page-size-select');
        els.push(s);
      }
    }
    const sizeText = all(scope, '*').filter((e) => !inTable(e) && !e.closest('thead, tbody, select, option') && keep(e) && vis(e) && SIZE_TEXT.test(text(e)) && !all(e, '*').some((k) => SIZE_TEXT.test(text(k))));
    if (sizeText.length) {
      kinds.add('page-size-select');
      els.push(sizeText[0]);
    }
    const holders = all(scope, '*').filter((e) => !inTable(e) && !e.closest('thead, tbody') && keep(e) && COUNT(text(e)) && !all(e, '*').some((k) => COUNT(text(k))));
    if (holders.length) {
      kinds.add('range-text');
      els.push(holders[0]);
    }
    return { kinds, els };
  };
  guard('pagination', () => {
    if (!table || !container) return null;
    let found = detectPagination(container);
    if (!found.kinds.size && container.parentElement && container.parentElement !== main && container.parentElement !== document.body) {
      found = detectPagination(container.parentElement);
    }
    // A pager beside the table's block, inside <main>: what follows the table in document order. Sidebars and top bars
    // are skipped; a <nav class="pagination"> under the table is chrome by name but sits in the table's column.
    const tcol = rectOf(table);
    const overlapsColumn = (e) => {
      const r = rectOf(e);
      return r.right > tcol.left && r.left < tcol.right;
    };
    if (!found.kinds.size) {
      found = detectPagination(main, (e) => !(inChrome(e) && !overlapsColumn(e)) && !table.contains(e) && !!(table.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING));
    }
    if (!found.kinds.size) return null;
    const tableMid = tcol.top + tcol.height / 2;
    const ys = found.els.map((e) => {
      const r = rectOf(e);
      return r.top + r.height / 2;
    });
    const mean = ys.reduce((a, b) => a + b, 0) / ys.length;
    return { kinds: [...found.kinds].sort(), position: mean >= tableMid ? 'below' : 'above' };
  });

  // Status badges in the rows, label → colour, so a filter whose options are the statuses reads as the status filter.
  const readBadges = () => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 1;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    const parseColour = (c) => {
      if (!c) return null;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#123456';
      ctx.fillStyle = c;
      if (ctx.fillStyle === '#123456') return null;
      ctx.fillRect(0, 0, 1, 1);
      if (!ctx.getImageData(0, 0, 1, 1).data[3]) return null;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 1, 1);
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
    };
    const cands = new Set();
    for (const r of dataRows) for (const cell of cellsOf(r)) for (const e of all(cell, '*')) cands.add(e);
    for (const e of all(main, '[class*="badge" i]')) if (!e.closest('thead')) cands.add(e);
    const map = {};
    for (const e of cands) {
      if (e.matches('button, a, input, select, textarea, svg, svg *, [role="button"]') || e.closest('button, a, [role="button"]')) continue;
      if (!vis(e)) continue;
      const label = stripMarks(text(e));
      if (!label || label.length > 32) continue;
      if (all(e, '*').some((k) => text(k) === text(e) && parseColour(getComputedStyle(k).backgroundColor))) continue; // the inner-most
      const cs = getComputedStyle(e);
      const colour = parseColour(cs.backgroundColor);
      if (!colour) continue;
      const r = rectOf(e);
      if (r.width > 220 || r.height > 56) continue;
      const radius = parseFloat(cs.borderTopLeftRadius) || 0;
      if (label.length <= 2 && radius >= Math.min(r.width, r.height) * 0.4) continue; // an initials avatar
      if (!(label in map)) map[label] = colour;
    }
    return map;
  };

  // ---- filter bar: { search: none | left | right, status: none | tabs | chips | select, others: none | inline | panel }
  guard('filterBar', () => {
    if (!table) return null;
    const tr = rectOf(table);
    // The list's search sits above the table, in its column; a global search in the app header or chrome is not it.
    const box = listSearchBox((b) => {
      if (inChrome(b) || b.closest('[role="banner"]')) return false;
      const hd = b.closest('header');
      if (hd && !main.contains(hd)) return false;
      const r = rectOf(b);
      return r.top <= tr.top + 4 && r.right > tr.left && r.left < tr.right;
    });
    let search = 'none';
    if (box) {
      const r = rectOf(box);
      search = r.left + r.width / 2 < tr.left + tr.width / 2 ? 'left' : 'right';
    }
    const free = (el) => !inChrome(el) && !inTable(el) && !el.closest('table, [role="grid"], [role="table"]') && vis(el);
    // Chips and tabs sit in the content column, just above the results.
    const nearTable = (el) => {
      const r = rectOf(el);
      return r.bottom <= tr.top + 4 && tr.top - r.top <= 400 && r.left >= tr.left - 48;
    };
    const FILTER_WORD = /^(?:more )?(?:filters?|bộ lọc|lọc|lọc nâng cao|advanced filters?)$/i;
    const panelButton = all(document, 'button, [role="button"]').some((b) => {
      if (!free(b)) return false;
      const name = stripMarks(accName(b)).replace(/\s*[(\[]?\d+[)\]]?\s*$/, '').trim();
      return FILTER_WORD.test(name) || (/filter|lọc/i.test(name) && b.hasAttribute('aria-expanded') && name.length <= 24 && !/^(?:xóa|clear|reset|đặt lại|bỏ)/i.test(name));
    });
    // Each control that filters the list: a tab list, a group of chips, or a select (a page-size select is not one).
    const norm = (t) => stripMarks(t).toLowerCase().replace(/\s*[(\[]?\d+[)\]]?\s*$/, '').trim();
    let badgeTexts = new Set();
    try {
      badgeTexts = new Set(Object.keys(readBadges()).map(norm));
    } catch {
      badgeTexts = new Set();
    }
    const nameOf = (el) => {
      const parts = [el.getAttribute('aria-label') || '', el.getAttribute('title') || ''];
      if (el.labels && el.labels.length) parts.push(text(el.labels[0]));
      for (const id of (el.getAttribute('aria-labelledby') || '').split(/\s+/)) {
        const l = id && document.getElementById(id);
        if (l) parts.push(text(l));
      }
      const fs = el.closest('fieldset');
      if (fs && fs.querySelector('legend')) parts.push(text(fs.querySelector('legend')));
      const prev = el.previousElementSibling; // a short heading or label just before the control
      if (prev && !prev.matches('input, select, button, table') && text(prev).length <= 30) parts.push(text(prev));
      return parts.join(' ');
    };
    const STATUS_WORD = /trạng thái|tình trạng|status/i;
    const controls = [];
    const seen = new Set();
    for (const l of all(document, '[role="tablist"]')) {
      const tabs = all(l, '[role="tab"]');
      if (free(l) && nearTable(l) && tabs.length >= 2) {
        seen.add(l);
        controls.push({ kind: 'tabs', el: l, texts: tabs.map((k) => text(k)) });
      }
    }
    const parents = new Set();
    for (const c of all(document, 'button, a, [role="tab"], [role="radio"]')) if (free(c) && c.parentElement) parents.add(c.parentElement);
    for (const p of parents) {
      if (seen.has(p) || inChrome(p) || !nearTable(p)) continue;
      const kids = Array.from(p.children).filter((k) => k.matches('button, a, [role="tab"], [role="radio"], label') && vis(k));
      if (kids.length < 2) continue;
      if (kids.some((k) => /^\d{1,4}$/.test(text(k)))) continue;
      if (kids.some(stepName)) continue;
      const stateful = kids.filter((k) => k.hasAttribute('aria-pressed') || k.hasAttribute('aria-selected') || k.getAttribute('role') === 'tab' || k.getAttribute('role') === 'radio').length;
      const active = kids.filter((k) => (k.getAttribute('aria-current') !== null && k.getAttribute('aria-current') !== 'false') || /(^|[\s_-])(active|selected|current|is-active)([\s_-]|$)/i.test(k.getAttribute('class') || '')).length;
      if (stateful >= 2 || (kids.length >= 3 && active >= 1)) {
        const tabLike = kids.filter((k) => k.getAttribute('role') === 'tab').length * 2 > kids.length;
        controls.push({ kind: tabLike ? 'tabs' : 'chips', el: p, texts: kids.map((k) => text(k)) });
      }
    }
    for (const s of all(document, 'select, [role="combobox"]')) {
      if (!free(s) || (s.tagName === 'SELECT' && isPageSize(s)) || rectOf(s).bottom > tr.top + 4) continue;
      const opts = s.tagName === 'SELECT' ? all(s, 'option').map((o) => text(o)) : [];
      controls.push({ kind: 'select', el: s, texts: opts, first: opts[0] || '' });
    }
    const isStatus = (c) => {
      if (STATUS_WORD.test(nameOf(c.el)) || (c.kind === 'select' && STATUS_WORD.test(c.first || ''))) return true;
      return new Set(c.texts.map(norm).filter((t) => t && badgeTexts.has(t))).size >= 2;
    };
    controls.sort((x, y) => (x.el.compareDocumentPosition(y.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const statusControl = controls.find(isStatus);
    const status = statusControl ? statusControl.kind : 'none';
    // Inline filters win over a panel button beside them; only a lone panel button reads as a panel.
    const others = controls.some((c) => c !== statusControl) ? 'inline' : panelButton ? 'panel' : 'none';
    return search !== 'none' || status !== 'none' || others !== 'none' ? { search, status, others } : null;
  });

  // ---- page header: { tag, fontSize, action: none | header-right | header-left | below-title, breadcrumb }
  guard('pageHeader', () => {
    let h = all(main, 'h1, [role="heading"][aria-level="1"]').filter((e) => vis(e) && !e.closest('aside'))[0];
    if (!h) h = all(document, 'h1, [role="heading"][aria-level="1"]').filter((e) => vis(e) && !e.closest('aside, nav'))[0];
    if (!h) {
      const h2 = all(main, 'h2').filter((e) => vis(e) && !e.closest('aside'))[0];
      if (h2 && (!table || rectOf(h2).top < rectOf(table).top)) h = h2;
    }
    if (!h) return null;
    const hr = rectOf(h);
    let action = null;
    let level = h;
    for (let i = 0; i < 3 && !action; i++) {
      level = level.parentElement;
      if (!level || level === main || level === document.body || level.tagName === 'ASIDE') break;
      if (table && level.contains(table)) break;
      action = all(level, 'button, a[class*="btn" i], a[class*="button" i], [role="button"]').find((b) => vis(b) && !b.closest('nav, [class*="breadcrumb" i], [class*="crumb" i]') && b !== h && !h.contains(b));
    }
    let position = 'none';
    if (action) {
      const br = rectOf(action);
      if (br.top >= hr.bottom - 4) position = 'below-title';
      else position = br.left + br.width / 2 > hr.left + hr.width / 2 ? 'header-right' : 'header-left';
    }
    const breadcrumb = all(document, 'nav[aria-label*="breadcrumb" i], nav[aria-label*="đường dẫn" i], [aria-label="Breadcrumb" i], ol[class*="crumb" i], [class*="breadcrumb" i], [class*="crumbs" i]').some((c) => vis(c) && !c.closest('aside'));
    const tag = h.tagName === 'H1' || h.tagName === 'H2' ? h.tagName.toLowerCase() : 'h1';
    return { tag, fontSize: Math.round(parseFloat(getComputedStyle(h).fontSize)), action: position, breadcrumb };
  });
  return out;
}

// Resolves true once busy() has been false for quietMs, or false after timeoutMs.
async function waitForQuiet(busy, quietMs, timeoutMs) {
  const end = Date.now() + timeoutMs;
  let since = null;
  while (Date.now() < end) {
    if (busy()) since = null;
    else if (since === null) since = Date.now();
    else if (Date.now() - since >= quietMs) return true;
    await delay(50);
  }
  return false;
}

async function evaluate(send, expression, awaitPromise = false, timeoutMs = CALL_TIMEOUT_MS) {
  let reply;
  try {
    reply = await send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true }, timeoutMs);
  } catch (err) {
    if (err.timeout) throw new Error(`The page did not respond within ${Math.round(timeoutMs / 1000)} s; a script may be stuck in a loop`);
    throw err;
  }
  const { result, exceptionDetails } = reply;
  if (exceptionDetails) {
    throw new Error(`Script in the page failed: ${(exceptionDetails.exception && exceptionDetails.exception.description) || exceptionDetails.text}`);
  }
  return result.value;
}

// The benchmark's light colour scheme, in screen and in print media.
const MEDIA_FEATURES = Object.freeze([
  { name: 'prefers-color-scheme', value: 'light' },
  { name: 'prefers-reduced-motion', value: 'no-preference' },
]);

// The browser shows a source file or an API's JSON as plain text, and plain text breaks no rule.
const HTML_TYPES = ['text/html', 'application/xhtml+xml'];
const notHtml = (url, type) =>
  new Error(`Not an HTML page (${type})${/^file:/i.test(url) ? '. To audit what a source file renders, run the app and give the URL of the page, such as http://localhost:3000/orders' : ` from ${url}`}`);

// The route in a URL's hash, as "#/orders" in an app with hash routes, without its query; '' for a plain anchor.
const hashRoute = (url) => (/^#!?\/[^?]*/.exec(new URL(url, 'http://x').hash) || [''])[0];
// Where a URL leads, for a message: its path and hash route, without the query, which may hold a token.
const placeOf = (url) => new URL(url, 'http://x').pathname + hashRoute(url);

// Whether two URLs (or paths) have the same pathname and, when the first has a hash route, the same route, ignoring one
// trailing slash, the query and a plain anchor.
export function samePath(requested, final) {
  const trim = (p) => (p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p);
  const path = (u) => trim(new URL(u, 'http://x').pathname);
  return path(requested) === path(final) && (!hashRoute(requested) || trim(hashRoute(requested)) === trim(hashRoute(final)));
}

// Opens url in a new tab of its own browser context (no storage or cookies from other targets), waits for it to load
// and settle, and returns work(send, { loadingPlaceholders, dialogs, on, faults, busy }); dialogs() counts the alert(),
// confirm() and prompt() dialogs the page has opened (each is dismissed); on(fn) calls fn(method, params) for each later
// event of the tab; faults: { thrown: the page's first uncaught error or null, broken: Map(request id → { type, url,
// reason }) of the scripts and stylesheets that did not load }; busy(): whether a request sent since then has no answer
// yet. The tab and its context close afterwards. With cookies (name=value), each is set for url before navigating. With
// cookies or expectText, the page must stay on url's path and hash route (else a Setup error: it redirected, e.g. to a
// login page) and show every expectText once settled (else a Setup error: wrong user, role or page); nothing is graded
// then.
async function withPage(browser, url, { waitForPlaceholders = true, cookies = [], expectText = [], viewport = DEFAULT_VIEWPORT } = {}, work) {
  const { browserContextId } = await browser.send('Target.createBrowserContext');
  try {
    const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params, timeoutMs) => browser.send(method, params, sessionId, timeoutMs);
    const ours = (message) => message.sessionId === sessionId;

    let navigating = false;
    let response = null;
    let dialogs = 0;
    const faults = { thrown: null, broken: new Map() };
    const requested = new Map(); // request id → the address first asked for, before any redirect
    const broke = ({ requestId, type }, reason) => {
      if (/^(?:Script|Stylesheet)$/.test(type) && requested.has(requestId) && !faults.broken.has(requestId)) faults.broken.set(requestId, { type, url: requested.get(requestId), reason });
    };
    // The browser refuses a stylesheet sent as another type, such as the app's own page that a server gives for every
    // address it does not know. One sent without a type is fine.
    const wrongType = ({ type, response: { headers } }) => {
      const sent = type === 'Stylesheet' && Object.keys(headers).find((name) => name.toLowerCase() === 'content-type');
      return sent && !/^\s*text\/css/i.test(headers[sent]) ? headers[sent].split(';')[0].trim() : null;
    };
    const inflight = new Set();
    const listeners = new Set();
    const offEvents = browser.on((message) => {
      if (!ours(message)) return;
      const { method, params } = message;
      for (const fn of listeners) fn(method, params);
      if (method === 'Page.javascriptDialogOpening') {
        dialogs++;
        send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {}); // as Playwright does with no dialog handler
      } else if (method === 'Runtime.exceptionThrown') {
        const { exception, text } = params.exceptionDetails;
        faults.thrown ??= String(exception?.description ?? exception?.value ?? text).split('\n')[0].slice(0, 200);
      } else if (method === 'Network.requestWillBeSent') {
        inflight.add(params.requestId);
        if (!requested.has(params.requestId)) requested.set(params.requestId, params.request.url);
      } else if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed') {
        inflight.delete(params.requestId);
        if (params.errorText && !params.canceled) broke(params, params.blockedReason || params.errorText);
      } else if (method === 'Network.responseReceived') {
        if (params.type === 'Document' && params.frameId === targetId) response = params.response; // the main frame's id is the target's id
        else if (params.response.status >= 400) broke(params, `HTTP ${params.response.status}`);
        else if (wrongType(params)) broke(params, wrongType(params));
      }
    });
    const loaded = browser.waitFor((message) => navigating && ours(message) && message.method === 'Page.loadEventFired', LOAD_TIMEOUT_MS);
    try {
      await send('Page.enable');
      await send('Network.enable');
      await send('Runtime.enable');
      await send('Emulation.setDeviceMetricsOverride', { ...viewport, deviceScaleFactor: 1, mobile: false, screenWidth: viewport.width, screenHeight: viewport.height });
      await send('Emulation.setEmulatedMedia', { media: '', features: MEDIA_FEATURES });
      await send('Emulation.setFocusEmulationEnabled', { enabled: true });

      for (const cookie of cookies) {
        const at = cookie.indexOf('=');
        const set = await send('Network.setCookie', { name: cookie.slice(0, at), value: cookie.slice(at + 1), url, path: '/' });
        if (!set.success) throw new Error(`Could not set the cookie "${cookie.slice(0, at)}" for ${url}`);
      }

      navigating = true;
      let nav;
      try {
        nav = await send('Page.navigate', { url }, LOAD_TIMEOUT_MS);
      } catch (err) {
        if (err.timeout) throw new Error(`Could not load ${url}: no response after 30 s`);
        throw err;
      }
      if (nav.isDownload) throw notHtml(url, response ? response.mimeType : 'a download');
      if (nav.errorText) throw new Error(`Could not load ${url}: ${nav.errorText}`);
      if (!(await loaded.promise) && (await evaluate(send, 'document.readyState')) === 'loading') {
        throw new Error(`Could not load ${url}: no load event after 30 s`);
      }
      if (response && response.status >= 400) throw new Error(`HTTP ${response.status} from ${response.url}`);
      const type = await evaluate(send, 'document.contentType');
      if (!HTML_TYPES.includes(type)) throw notHtml(url, type);
      const identity = cookies.length > 0 || expectText.length > 0;
      const redirected = (to) => new Error(`Setup: redirected to ${placeOf(to)} — sign in first (--cookie), or audit the page it redirected to`);
      // The final URL is the main frame's last Document response (a redirect gives no response of its own). A response has
      // no hash, so the hash route is compared once the page has settled.
      const finalUrl = identity ? (response ? response.url : await evaluate(send, 'location.href')) : url;
      if (identity && !samePath(url.split('#')[0], finalUrl)) throw redirected(finalUrl);
      // Like the benchmark's goto(networkidle): no request in flight for 500 ms, or go on after 15 s.
      await waitForQuiet(() => inflight.size > 0, NETWORK_IDLE.quietMs, NETWORK_IDLE.timeoutMs);

      const settle = { ...SETTLE, waitForPlaceholders };
      const loadingPlaceholders = await evaluate(send, `(${settleInPage})(${JSON.stringify(settle)})`, true, SETTLE_TIMEOUT_MS);
      let landedUrl = finalUrl;
      if (identity) {
        // A script may have navigated after load (location.replace): the page it is on now is the one that counts.
        landedUrl = await evaluate(send, 'location.href');
        if (!samePath(url, landedUrl)) throw redirected(landedUrl);
      }
      if (expectText.length) {
        const shown = await evaluate(send, 'document.body ? document.body.innerText : ""');
        const missing = expectText.find((text) => !shown.includes(text));
        if (missing !== undefined) throw new Error(`Setup: "${missing}" not found on ${placeOf(landedUrl)} — wrong user, role or page`);
      }
      const open = inflight.size; // a long poll or an event stream, which never ends
      return await work(send, { loadingPlaceholders, dialogs: () => dialogs, on: (fn) => listeners.add(fn), faults, busy: () => inflight.size > open });
    } finally {
      loaded.cancel();
      offEvents();
    }
  } finally {
    // Closes the tab with its context.
    await browser.send('Target.disposeBrowserContext', { browserContextId }, undefined, 5000).catch(() => {});
  }
}

// Throws when the page cannot be judged: it shows nothing, as after a crash, or it lacks its styles. An empty page breaks
// no rule, so it would score 100. Returns the stylesheets that did not load and that the page can do without, as
// [{ url, reason }].
async function assertJudgeable(send, { loadingPlaceholders, faults }) {
  const content = await evaluate(send, `(${contentInPage})()`);
  if (!content.shows) {
    const script = [...faults.broken.values()].find((b) => b.type === 'Script');
    const why = faults.thrown
      ? `. It threw "${faults.thrown}"`
      : script
        ? `. Its script ${script.url} did not load (${script.reason})`
        : content.frame
          ? `. Its content is in a frame: audit ${content.frame}`
          : loadingPlaceholders
            ? '. It was still loading after 8 s'
            : '';
    throw new Error(`The page is empty: no visible text, form control or canvas${content.main ? ' in its main region' : ''}${why}`);
  }
  const tailwind = await evaluate(send, `(${tailwindInPage})()`);
  if (tailwind) throw new Error(`Tailwind CDN did not load, so the page has none of its styles (${tailwind}). Check the network and run again`);
  const failed = [...faults.broken.values()].filter((b) => b.type === 'Stylesheet');
  if (!failed.length) return [];
  const { missing, needed } = await evaluate(send, `(${missingStylesInPage})(${JSON.stringify(failed.map((b) => b.url))})`);
  const lost = missing.map((url) => ({ url, reason: failed.find((b) => b.url === url).reason }));
  if (needed) throw new Error(`${notLoaded(lost)}, so the page lacks its styles. Fix the address or the network and run again`);
  return lost;
}

// The page's audit; with snapshot, also the page's own snapshot that checkState compares each state with.
function auditPage(browser, url, pageType, auditSource, { snapshot = false, ...who } = {}) {
  return withPage(browser, url, who, async (send, page) => {
    const { loadingPlaceholders } = page;
    const missingStyles = await assertJudgeable(send, page);
    await evaluate(send, auditSource);
    const result = await evaluate(send, `enterpriseAdminAudit(${JSON.stringify({ pageType })})`, false, AUDIT_TIMEOUT_MS);
    const base = snapshot ? await evaluate(send, `(${snapshotInPage})()`) : null;
    return { url: result.url, loadingPlaceholders, missingStyles, result, base };
  });
}

// One ?state= variant (its URL from stateUrl), checked against the page's own snapshot. ?state=loading holds its
// skeleton, so its settle does not wait for placeholders to go.
async function auditState(browser, target, state, base, who = {}) {
  const snap = await withPage(browser, target, { ...who, waitForPlaceholders: state !== 'loading' }, (send) => evaluate(send, `(${snapshotInPage})()`));
  const { ok, problems, details } = checkState(state, base, snap);
  return { state, url: target, ok, problems, details, error: null, status: ok ? 'pass' : 'fail' };
}

// After typing, pressing Enter or clicking: wait for a debounced handler, for the answers to what it asked the server
// (as long as at load), then for the page to settle again. When the action opens a new page, the old one's script is cut
// off: settle the new one.
const AFTER_ACTION = { quietMs: 300, capMs: 3000 };
async function settleAfterAction(send, ms, busy) {
  await delay(ms);
  await waitForQuiet(busy, 200, NETWORK_IDLE.timeoutMs);
  const settle = () => evaluate(send, `(${settleInPage})(${JSON.stringify(AFTER_ACTION)})`, true, SETTLE_TIMEOUT_MS);
  await settle().catch((err) => {
    if (/did not respond/.test(err.message)) throw err;
    return settle();
  });
}

const controlsOf = (send) => evaluate(send, `(${controlsInPage})(${JSON.stringify(PATTERNS)})`);

// The read-only checks, from one tab: the controls, then what prints (print media last, as it changes the page). With print false (declared not applicable), print media is never emulated.
function readControls(browser, url, { print = true, ...who } = {}) {
  return withPage(browser, url, who, async (send) => {
    const controls = await controlsOf(send);
    controls.printed = null;
    if (print && controls.print) {
      await send('Emulation.setEmulatedMedia', { media: 'print', features: MEDIA_FEATURES });
      controls.printed = await evaluate(send, `(${printInPage})()`);
    }
    return controls;
  });
}

const ENTER = Object.freeze({ key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });

// Types a search that matches nothing into the list's search box, as a person would, and compares the page before and
// after. When typing changes nothing, it presses Enter: a list may search on Enter, in place or by loading a new page.
function searchCheck(browser, url, pageType, who = {}) {
  return withPage(browser, url, who, async (send, { busy }) => {
    const read = async () => ({
      ...(await evaluate(send, `(${countsInPage})(${JSON.stringify(PATTERNS)})`)),
      rows: (await evaluate(send, `(${snapshotInPage})()`)).rows,
    });
    const focus = () => evaluate(send, `(${focusSearchInPage})(${JSON.stringify(PATTERNS)})`);
    const before = await read();
    const box = await focus();
    if (!box) return judgeSearch({ found: false });
    await send('Input.insertText', { text: NO_MATCH_QUERY });
    await settleAfterAction(send, 700, busy);
    let after = await read();
    let enter = false;
    if (!searchApplied(before, after)) {
      const again = await focus(); // the form may have changed, and its button with it
      if (again && again.unsafe) return judgeSearch({ found: true, box: box.name, unsafe: again.unsafe });
      enter = Boolean(again);
    }
    if (enter) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', ...ENTER, text: '\r' });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...ENTER }).catch(() => {}); // the page may be gone
      await settleAfterAction(send, 700, busy);
      after = await read();
    }
    return judgeSearch({ found: true, box: box.name, enter, before, after, pageType });
  });
}

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Clicks the first destructive action with the mouse and looks for a dialog, or the browser's confirm(). From just
// before the click, each request the tab sends with a method other than GET, HEAD or OPTIONS is failed before it leaves
// the browser, and listed. That is a safeguard, not isolation: a GET, a WebSocket, a service worker or a frame of its
// own can still change data, which is why the click needs --disposable.
function confirmCheck(browser, url, who = {}) {
  return withPage(browser, url, who, async (send, { dialogs, on, busy }) => {
    const { destructive } = await controlsOf(send);
    const point = destructive ? await evaluate(send, `(${confirmTargetInPage})()`) : null;
    if (!point) return judgeConfirm({ label: null });
    const blocked = [];
    on((method, params) => {
      if (method !== 'Fetch.requestPaused') return;
      const { requestId, request } = params;
      if (READ_METHODS.has(request.method)) {
        send('Fetch.continueRequest', { requestId }).catch(() => {});
      } else {
        blocked.push(`${request.method} ${request.url}`);
        send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
      }
    });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    const before = dialogs();
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await settleAfterAction(send, 400, busy);
    const dialog = await evaluate(send, `(${dialogInPage})()`);
    return judgeConfirm({ label: destructive, dialog, native: dialogs() > before, blocked });
  });
}

// The five checks of CHECKS, in order, each tab under the same per-page time limit. A check that fails to run gets an error.
// Only with disposable is the destructive action clicked; without it, confirm is unverified. A check declared not
// applicable is not run at all (no tab, no click); every other result gets its status from withRequirement.
async function behaviourChecks(limited, url, pageType, disposable, { require = [], notApplicable: declared = [], cookies = [], expectText = [], viewport = DEFAULT_VIEWPORT } = {}) {
  const who = { cookies, expectText, viewport };
  const failed = failedCheck;
  const wrap = (check, result) => withRequirement(result, { required: require.includes(check) });
  const todo = CHECKS.filter((check) => !declared.includes(check));
  let controls;
  if (todo.length) {
    try {
      controls = await limited((b) => readControls(b, url, { print: !declared.includes('print'), ...who }));
    } catch (err) {
      return CHECKS.map((check) => (declared.includes(check) ? notApplicable(check) : wrap(check, failed(check, err))));
    }
  }
  const attempt = async (check, work) => {
    try {
      return await limited(work);
    } catch (err) {
      return failed(check, err);
    }
  };
  const run = {
    search: () => (controls.search ? attempt('search', (b) => searchCheck(b, url, pageType, who)) : judgeSearch({ found: false })),
    export: () => judgeExport(controls.exports),
    print: () => judgePrint(controls.printed),
    confirm: () =>
      !controls.destructive
        ? judgeConfirm({ label: controls.disabled, disabled: true })
        : disposable
          ? attempt('confirm', (b) => confirmCheck(b, url, who))
          : judgeConfirm({ label: controls.destructive, clicked: false }),
    'live-region': () => judgeLive(controls.live),
  };
  const results = [];
  for (const check of CHECKS) results.push(declared.includes(check) ? notApplicable(check) : wrap(check, await run[check]()));
  return results;
}

// The page's --consistency signatures (patternsInPage), after it loads and settles as for the audit.
function readPatterns(browser, url, who = {}) {
  return withPage(browser, url, who, async (send, page) => {
    const missingStyles = await assertJudgeable(send, page);
    const signatures = await evaluate(send, `(${patternsInPage})(${JSON.stringify(PATTERNS.search)})`, false, AUDIT_TIMEOUT_MS);
    return { loadingPlaceholders: page.loadingPlaceholders, missingStyles, signatures };
  });
}

// One browser for a run, started now. limited(work) runs work(browser) for one tab, at most timeoutS; a tab that takes
// longer may have hung the browser, so it is stopped and the next tab starts a new one. close() stops the last one.
async function browserRunner(executable, timeoutS, launch) {
  let browser = await Browser.launch(executable, launch);
  const limited = async (work) => {
    if (!browser) browser = await Browser.launch(executable, launch);
    const running = work(browser);
    running.catch(() => {}); // it settles after the race once its browser is stopped
    let timer;
    try {
      return await Promise.race([
        running,
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            reject(Object.assign(new Error(`The page did not finish within ${timeoutS} s, so the browser was stopped. Raise --timeout for a slow page`), { deadline: true }));
          }, timeoutS * 1000);
        }),
      ]);
    } catch (err) {
      if (err.deadline) {
        const stopped = browser;
        browser = null;
        stopped.abort();
        await within(stopped.exited, 5000); // then its files are free
        stopped.removeProfile();
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };
  const close = async () => {
    if (browser) await browser.close();
  };
  return { limited, close };
}

// The targets as pages, each with its URL, or with an error when the target cannot be opened.
const pagesFor = (targets, fields) =>
  targets.map((target) => {
    try {
      return { target, url: toUrl(target), error: null, loadingPlaceholders: 0, missingStyles: [], ...fields };
    } catch (err) {
      return { target, url: null, error: err.message, loadingPlaceholders: 0, missingStyles: [], ...fields };
    }
  });

// One browser for all targets, a new tab for each. A target that fails gets an error; a browser that cannot start rejects.
// With states, each page that was audited is also opened with ?state=empty, error and loading; with checks, it gets the
// behaviour checks. Each page, state and check tab gets at most timeoutS; one that takes longer may have hung the
// browser, so it is stopped and a new one started.
export async function auditTargets(targets, { pageType = null, browser: executable, states = false, checks = false, require = [], notApplicable = [], disposable = false, cookies = [], expectText = [], timeoutS = DEFAULT_PAGE_TIMEOUT_S, startTimeoutMs, viewport = DEFAULT_VIEWPORT, sandbox = sandboxBlocked() === null }) {
  const pages = pagesFor(targets, { result: null, states: null, checks: null });
  const todo = pages.filter((p) => !p.error);
  if (!todo.length) return pages;
  const auditSource = readFileSync(AUDIT_JS, 'utf8');
  const { limited, close } = await browserRunner(executable, timeoutS, { sandbox, startTimeoutMs });
  try {
    for (const page of todo) {
      let base;
      try {
        const audited = await limited((b) => auditPage(b, page.url, pageType, auditSource, { snapshot: states, cookies, expectText, viewport }));
        base = audited.base;
        delete audited.base;
        Object.assign(page, audited);
      } catch (err) {
        page.error = err.message;
        continue;
      }
      if (states) {
        page.states = [];
        for (const state of STATES) {
          const url = stateUrl(page.url, state);
          try {
            page.states.push(await limited((b) => auditState(b, url, state, base, { cookies, expectText, viewport })));
          } catch (err) {
            page.states.push({ state, url, ok: false, problems: [], details: {}, error: err.message, status: 'error' });
          }
        }
      }
      if (checks) page.checks = await behaviourChecks(limited, page.url, pageType, disposable, { require, notApplicable, cookies, expectText, viewport });
    }
  } finally {
    await close();
  }
  return pages;
}

// --consistency: reads each target's signatures in a tab of one browser, then compares them (comparePatterns).
// Returns { pages: [{ target, url, error, loadingPlaceholders, signatures }], patterns, differs }; differs lists the
// targets that differ from the others in any pattern. A browser that cannot start rejects.
export async function consistencyTargets(targets, { browser: executable, cookies = [], expectText = [], timeoutS = DEFAULT_PAGE_TIMEOUT_S, sandbox = sandboxBlocked() === null }) {
  const pages = pagesFor(targets, { signatures: null });
  const todo = pages.filter((p) => !p.error);
  if (todo.length) {
    const { limited, close } = await browserRunner(executable, timeoutS, { sandbox });
    try {
      for (const page of todo) {
        try {
          Object.assign(page, await limited((b) => readPatterns(b, page.url, { cookies, expectText })));
        } catch (err) {
          page.error = err.message;
        }
      }
    } finally {
      await close();
    }
  }
  const report = { pages, patterns: comparePatterns(pages) };
  report.differs = differing(report);
  return report;
}

// ------------------------------------------------------------------ command line

const HELP = `Usage: node audit-cli.mjs <url | file.html | folder>... [--type <type>] [--states] [--checks [--disposable] [--require <checks>] [--not-applicable <checks>]] [--cookie <name=value> | --cookie-file <path> | --cookie-env <name>] [--expect-text <text>] [--format ${FORMATS.join('|')}] [--strict] [--viewport <WxH>] [--browser <path>] [--no-sandbox]
       node audit-cli.mjs --consistency <url | file.html | folder>... [--cookie <name=value> | --cookie-file <path> | --cookie-env <name>] [--expect-text <text>] [--format ${FORMATS.join('|')}] [--browser <path>] [--no-sandbox]

Audits each page with enterprise-admin-ui's audit.js in a headless Chrome, Edge or Chromium. Default viewport: 1440×900.

  <url | file.html | folder>
                     an http(s) URL, such as a running dev server, a local HTML file, or a folder: every .html and
                     .htm file in it and its subfolders, without node_modules and folders that start with a dot
  --type <type>      the page type: ${PAGE_TYPES.join(', ')}
  --format <name>    text (default); json, the full results (also --json); markdown, tables for a pull request comment;
                     github, which adds annotations and writes the job summary when GITHUB_STEP_SUMMARY is set
  --strict           exit 1 on warnings too
  --viewport <WxH>   viewport in whole CSS pixels (1–10000 each), such as 390x844 or 320x180; default 1440x900.
                     Below 1024px wide, desktop table-density rules are skipped and named in the report.
  --states           also open the page with ?state=empty, ?state=error and ?state=loading and check each state:
                     a changed page; empty: no data rows and an action of its own; error: a role="alert" message
                     and Retry; loading: a skeleton. For pages with mock data, as SKILL.md asks
  --checks           also use the page as a person would and check what SKILL.md asks of its behaviour: a search that
                     matches nothing (typed, then Enter if typing changes nothing) empties the list, says so and (on a
                     list) changes the count; Export names its count; Print hides navigation and buttons and keeps the
                     title; Delete opens a dialog first (only with --disposable); a role="status" region exists. A check
                     the page gives no control for is "? not verified", never a pass, unless you declare it with
                     --require or --not-applicable. Each check ends as pass, fail, not_verified, not_applicable or
                     error; an error has evidence null
  --require <checks> with --checks: the checks (comma-separated: ${CHECKS.join(', ')})
                     this page must have. One with no matching control fails; one still not verified (Delete
                     without --disposable) exits 1
  --not-applicable <checks>
                     with --checks: the checks (comma-separated) this page has no use for. They are not run, and
                     print as "– name"
  --disposable       the page's data is mock data or a test copy you can reset, so --checks may click Delete. Even
                     then, requests that click sends with a method other than GET, HEAD or OPTIONS are blocked, but a
                     GET, a WebSocket or a service worker can still change data: never use it on real data. Without
                     it, "? confirm" means Delete was not checked. Every run loads each page and runs its scripts
  --cookie <name=value>
                     set this cookie before each page, state and check tab opens (repeatable; http(s) URLs only).
                     Command lines are visible to other local processes: use a test session, or one of the next two
  --cookie-file <path>
                     the same, with the cookies read from a file: name=value, one per line or separated by ";";
                     lines starting with # are comments (repeatable)
  --cookie-env <name>
                     the same, with the cookies read from this environment variable, such as a CI secret:
                     name=value, several separated by ";" (repeatable)
  --expect-text <text>
                     the page must show this text once loaded (repeatable). With a cookie or --expect-text, a
                     page that redirects (to a login page) or lacks the text is a setup failure, exit 2, not graded
  --timeout <s>      give up on a page (or a state) after this many seconds and restart the browser; default ${DEFAULT_PAGE_TIMEOUT_S}
  --browser <path>   the browser to use; default CHROME_PATH, then an installed Chrome, Chromium or Edge
  --no-sandbox       start the browser without Chrome's sandbox. On Linux it is already off as root, in a container
                     or when CI is set, where the sandbox cannot start; everywhere else it stays on

Exit code: 0 nothing failed; 1 an ✗ error (or any violation with --strict), a failed state, a check that failed, or a
required check that is not verified; 2 a usage error, or a page, state or check that could not run. That includes a
target that is not HTML, a page that shows nothing and a page that lacks its stylesheet.

--consistency compares two or more pages instead of auditing them. For each page it reads the pagination (range,
page size, page numbers, prev/next, load more, and its side of the table), the filter bar (the search box's side, a
status filter as tabs, chips or a select, other filters inline or in a panel) and the page header (heading level and
size, breadcrumb, where the primary action sits). The pattern most pages share is the shared one: a page that differs
from it is marked ✗; when no pattern is shared by more than half the pages, every page that disagrees is marked ≠.
Tabs and chips count as one kind of status filter, and a part one page lacks (no status filter, no header action) is
not compared. A page without the pattern shows none and is not compared, so a list that lost its pager is not caught
here. Only records in a table, role="table" or role="grid" are read: a list of cards shows none. It takes --cookie,
--expect-text, --timeout, --format and --browser. Exit code: 0 every page shares each pattern it shows; 1 a page differs,
or no pattern is shared by most pages; 2 a usage error, or a page or pattern that could not be read.`;

export async function main(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseCli(argv);
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    process.stderr.write(`${err.message}\nRun with --help for usage.\n`);
    return 2;
  }
  if (opts.help) {
    process.stdout.write(HELP + '\n');
    return 0;
  }
  let executable;
  try {
    executable = findBrowser({ flag: opts.browser });
  } catch (err) {
    process.stderr.write(err.message + '\n');
    return 2;
  }
  if (!executable) {
    process.stderr.write('No Chrome, Edge or Chromium found. Install one, pass --browser <path>, or set CHROME_PATH.\n');
    return 2;
  }
  sweepStaleProfiles();
  // Ctrl+C or SIGTERM: stop the browser and remove its profile before leaving (130 and 143, as shells report them).
  const onSignal = (signal) => {
    for (const browser of ACTIVE) browser.abort();
    process.exit(signal === 'SIGINT' ? 130 : 143);
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  let pages;
  let report;
  try {
    const sandbox = !opts.noSandbox && sandboxBlocked() === null;
    if (opts.consistency) report = await consistencyTargets(opts.targets, { browser: executable, cookies: opts.cookies, expectText: opts.expectText, timeoutS: opts.timeout, sandbox });
    else pages = await auditTargets(opts.targets, { pageType: opts.pageType, browser: executable, states: opts.states, checks: opts.checks, require: opts.require, notApplicable: opts.notApplicable, disposable: opts.disposable, cookies: opts.cookies, expectText: opts.expectText, timeoutS: opts.timeout, viewport: opts.viewport, sandbox });
  } catch (err) {
    process.stderr.write(err.message + '\n');
    return 2;
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  }
  const { format } = opts;
  const say = (data, text, markdown, github) => {
    process.stdout.write((format === 'json' ? JSON.stringify(data, null, 2) : format === 'markdown' ? markdown() : format === 'github' ? github() : text()) + '\n');
    if (format === 'github' && process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown() + '\n');
  };
  if (report) {
    say(report, () => formatConsistency(report), () => consistencyMarkdown(report), () => consistencyGithub(report));
    return consistencyExitCode(report);
  }
  say(pages, () => formatText(pages, opts.pageType), () => formatMarkdown(pages, opts.pageType), () => formatGithub(pages, opts.pageType));
  return exitCode(pages, opts.strict);
}

// Run as a command. Node gives import.meta.url the real path, so compare real paths: the skill folder is often a link
// (npx skills add links agent folders unless --copy is passed).
function isMain() {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

// An unexpected error exits 2 ("could not audit"), never 1, which means the page has an ✗ error.
if (isMain()) {
  process.exitCode = await main().catch((err) => {
    process.stderr.write(`Internal error: ${(err && err.stack) || err}\n`);
    return 2;
  });
}
