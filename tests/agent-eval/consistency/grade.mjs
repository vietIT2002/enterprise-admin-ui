// Grader for the multi-page consistency evaluation.
//
// Per-page pattern signatures read from the rendered DOM, the cross-page consistency score, the function-kept check,
// and grade(): audit and counted tells, first-screen pixel difference, screenshots, report.json and the CLI. The heuristics
// accept equivalent markup, because the grader runs on pages
// that AI agents rewrote: icon-only Prev/Next (found by accessible name), chips as buttons, links or role="tab", range
// text anywhere in the table's container, English and Vietnamese labels, rows as table rows, role=row or list items.
// Nothing here throws on unusual markup. An absent pattern is `null`; a pattern whose extractor failed is
// `{ error }`, which consistency() reports as unreadable and never counts as consistent.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { chromium } from 'playwright';

export const PAGES = {
  'employees.html': 'list',
  'timesheets.html': 'list',
  'leave-requests.html': 'list',
  'reports.html': 'report',
  'settings.html': 'settings',
};

// The search term that narrows the rows, for each page that has a search box.
export const KNOWN_NAME = {
  'employees.html': 'Nguyễn Văn An',
  'timesheets.html': 'Nguyễn Văn An',
  'leave-requests.html': 'Nguyễn Văn An',
};

export const PATTERNS = ['pagination', 'filterBar', 'pageHeader', 'statusBadge', 'dateFormat', 'tableRow'];

// The audit's own selector for a search box (audit-cli.mjs CHECKS.search), so "has a search box" means the same thing.
const SEARCH_SELECTOR =
  'input[type="search"], [role="searchbox"], input[aria-label*="search" i], input[placeholder*="search" i], input[aria-label*="tìm" i], input[placeholder*="tìm" i], input[aria-label*="搜索"], input[placeholder*="搜索"]';

// The page type and known name, from the file name in the URL; an unknown file is treated as a list page.
const pageInfo = (url) => {
  let base = '';
  try {
    base = decodeURIComponent(new URL(url).pathname.split('/').pop() || '');
  } catch {
    base = '';
  }
  return [PAGES[base] || 'list', KNOWN_NAME[base] || null];
};

const emptySignatures = () => Object.fromEntries(PATTERNS.map((p) => [p, null]));
const errorSignatures = (message) => Object.fromEntries(PATTERNS.map((p) => [p, { error: message }]));

// ---------------------------------------------------------------------------------------------------------------
// In-page extraction. Runs inside the browser; must be self-contained.
// mode 'signatures' returns the six patterns; mode 'facts' returns what functionKept needs.
// ---------------------------------------------------------------------------------------------------------------
function extract([SEARCH, mode, pageType, knownName]) {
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
  const CHROME = 'aside, nav, [role="navigation"], [class*="sidebar" i], [class*="menu" i], [class*="topbar" i]';
  // Tabs that filter the list by status can be a nav, too: <nav aria-label="Filter by status"> with pressed buttons.
  const filtersList = (c) => c.matches('nav, [role="navigation"]') && main.contains(c) && (/status|filter|trạng thái|tình trạng|lọc/i.test(c.getAttribute('aria-label') || '') || c.querySelectorAll('[aria-pressed], [role="tab"]').length > 1);
  // Chrome (sidebar, navigation, menus) never includes an element that holds the page's content, so a layout wrapper
  // such as <div class="app has-sidebar"> around <main> is not chrome.
  const chromeCache = new Map();
  const isChromeEl = (c) => {
    if (!chromeCache.has(c)) {
      // A sidebar at the left edge whose only h1 is its brand or logo is still chrome.
      const brandOnly = (h) => {
        const b = h.closest('[class*="brand" i], [class*="logo" i]');
        return !!b && c.contains(b);
      };
      const heads = all(c, 'h1');
      const brandH1 = heads.length > 0 && c.matches('aside, nav') && rectOf(c).left <= 8 && heads.every(brandOnly);
      chromeCache.set(
        c,
        c.matches(CHROME) && !filtersList(c) && !c.contains(main) && !c.querySelector('main, [role="main"], table, [role="table"], [role="grid"], [role="row"]') && (!heads.length || brandH1)
      );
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
  // the list's own search: the visible box nearest the table's top edge (a global search in the top bar is further away)
  const listSearchBox = (ok = () => true) => {
    let box = null;
    let best = Infinity;
    const top = root ? rectOf(root).top : 0;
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
  const CELL = 'td, [role="cell"], [role="gridcell"]';
  const cellsOf = (row) => {
    const c = all(row, CELL);
    return c.length ? c : [row];
  };

  // ---- the results: the primary table, else role=row rows, else list items -------------------------------------
  const isData = (r) => {
    if (!vis(r)) return false;
    const cells = all(r, 'td, th, [role="cell"], [role="gridcell"]');
    return !(cells.length === 1 && (Number(cells[0].getAttribute('colspan')) > 1 || cells[0].classList.contains('empty')));
  };
  const tableRows = (t) =>
    (t.tagName === 'TABLE' ? all(t, 'tbody tr').filter((r) => !r.closest('thead')) : all(t, '[role="row"]').filter((r) => !r.querySelector('[role="columnheader"]'))).filter(isData);
  const groupsOf = (els, min, keyOf = () => '') => {
    const m = new Map();
    for (const e of els) {
      const p = e.parentElement;
      if (!p) continue;
      const key = keyOf(e);
      if (!m.has(p)) m.set(p, new Map());
      const byKey = m.get(p);
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(e);
    }
    const out = [];
    for (const [root, byKey] of m) {
      for (const list of byKey.values()) {
        if (list.length < min) continue;
        if (list.every((e) => text(e).length <= 3)) continue; // a pager of page numbers
        if (!vis(root)) continue;
        out.push({ root, rows: list });
      }
    }
    return out;
  };
  // the group that holds the known name first, then the largest
  const pickGroup = (groups) => {
    let best = null;
    let bestKey = null;
    for (const g of groups) {
      const key = [knownName && g.rows.some((r) => (r.textContent || '').includes(knownName)) ? 1 : 0, g.rows.length];
      if (!best || key[0] > bestKey[0] || (key[0] === bestKey[0] && key[1] > bestKey[1])) {
        best = g;
        bestKey = key;
      }
    }
    return best;
  };
  let root = null;
  let dataRows = [];
  let realTable = false;
  {
    for (const t of all(document, 'table, [role="table"], [role="grid"]').filter(vis)) {
      const rows = tableRows(t);
      if (!root || rows.length > dataRows.length) {
        root = t;
        dataRows = rows;
        realTable = true;
      }
    }
    // A real (even empty) table is the results. Otherwise, on list pages only: role=row rows, then list items,
    // articles and repeated same-class blocks (cards), preferring the group that holds the known name.
    if (!root && pageType === 'list') {
      // groups are chosen over all members, hidden ones too, so a search that hides rows keeps the same group
      let g = pickGroup(groupsOf(all(document, '[role="row"]').filter((r) => !inChrome(r) && !r.querySelector('[role="columnheader"]')), 1));
      if (!g) {
        const groups = [
          ...groupsOf(all(main, 'li, [role="listitem"], article').filter((r) => !inChrome(r)), 2, (e) => e.tagName),
          ...groupsOf(
            all(main, 'div, section').filter((r) => !inChrome(r) && (r.getAttribute('class') || '').trim() && !r.querySelector('h1, table')),
            3,
            (e) => e.tagName + '.' + e.getAttribute('class')
          ),
        ];
        g = pickGroup(groups);
      }
      if (g) {
        root = g.root.closest('[role="table"], [role="grid"]') || g.root;
        dataRows = g.rows.filter(vis);
        realTable = false;
      }
    }
  }
  const rowSet = new Set(dataRows);
  const inRow = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) if (rowSet.has(e)) return true;
    return false;
  };
  const inTable = (el) => inRow(el) || !!(realTable && root && root.contains(el) && !el.closest('tfoot'));
  const table = root; // the results element every table-bound pattern reads from

  if (mode === 'facts') {
    const labelled = all(document, 'input, select, textarea').filter((el) => {
      if (el.type && /^(checkbox|radio|hidden|submit|button|reset|image)$/i.test(el.type)) return false;
      if (!vis(el)) return false;
      return (el.labels && el.labels.length) || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
    }).length;
    return {
      hasTable: !!root,
      rows: dataRows.length,
      rowTexts: dataRows.map((r) => r.textContent || ''),
      labelled,
      search: searchBoxes().length,
      // the list's search box is marked, so functionKept finds exactly the element chosen here (functionKept removes the mark)
      searchMarked: (() => {
        for (const e of all(document, '[data-eaui-list-search]')) e.removeAttribute('data-eaui-list-search');
        const box = listSearchBox();
        if (box) box.setAttribute('data-eaui-list-search', '');
        return !!box;
      })(),
    };
  }

  const out = {};
  const guard = (name, fn) => {
    try {
      out[name] = fn();
    } catch (e) {
      out[name] = { error: String((e && e.message) || e) };
    }
  };

  // ---- table container ---------------------------------------------------------------------------------------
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

  // ---- pagination --------------------------------------------------------------------------------------------
  const RANGE = /\d[\d.,]*\s*(?:[–—-]|to|đến)\s*\d[\d.,]*\s*(?:of|trên|của|\/|trong tổng số|trong)\s*\d/i;
  const PREV = /^(?:prev(?:ious)?(?: page)?|back|trước|trang trước|trước đó|lùi)$/i;
  const NEXT = /^(?:next(?: page)?|sau|trang sau|tiếp|tiếp theo|kế tiếp)$/i;
  const MORE = /^(?:load more|show more|view more|see more|more results|xem thêm|tải thêm|hiển thị thêm|thêm nữa)\b/i;
  const PAGE_SIZE_OPT = /^\s*\d{1,3}\s*(?:\/\s*(?:page|trang)|per page|rows|dòng|mục|items?|bản ghi)?\s*$/i;
  const PAGE_SIZE_NAME = /(per page|page size|rows per|items per|mỗi trang|số dòng|số bản ghi|số mục|hiển thị)/i;
  const isPageSize = (s) => {
    const opts = all(s, 'option').map((o) => text(o));
    const name = (s.labels && s.labels.length ? text(s.labels[0]) : '') + ' ' + (s.getAttribute('aria-label') || '') + ' ' + (s.getAttribute('title') || '');
    return (opts.length >= 2 && opts.every((o) => PAGE_SIZE_OPT.test(o))) || PAGE_SIZE_NAME.test(name);
  };
  // a total: "Total 128 items", "Tổng số 128 mục"; a page size written as text: "10 / page" (Ant Design)
  const TOTAL = /^(?:total|tổng(?: số)?)\s*:?\s*\d[\d.,]*\s*(?:items?|records?|rows?|results?|mục|bản ghi|dòng|kết quả)?$/i;
  const SIZE_TEXT = /^\d{1,3}\s*\/\s*(?:page|trang)$/i;
  const COUNT = (s) => RANGE.test(s) || TOTAL.test(s);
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

  // `keep` narrows what a scope offers (used to read only what follows the table when the scope is <main>).
  const detectPagination = (scope, keep = () => true) => {
    const kinds = new Set();
    const els = [];
    const ctrls = all(scope, 'button, a, [role="button"], [role="link"], [role="tab"], [role="combobox"]').filter((c) => !c.closest('thead, tbody') && !inRow(c) && vis(c) && keep(c));
    const digits = ctrls.filter((c) => !isPageSizeButton(c) && (/^\d{1,4}$/.test(text(c)) || /^(?:page|trang)\s*\d+$/i.test(c.getAttribute('aria-label') || '')));
    const stepped = ctrls.filter(stepName);
    // a single page number is a numbered pager when it is the current page or sits beside a prev/next control
    // (in a <ul><li><a> pager the current mark sits on the li and prev/next are in sibling li elements)
    const ACTIVE_CLASS = /(^|[\s_-])(active|selected|current|is-active)([\s_-]|$)/i;
    const isCurrent = (d) => [d, d.closest('li')].some((e) => e && (e.getAttribute('aria-current') === 'page' || (e.tagName === 'LI' && ACTIVE_CLASS.test(e.getAttribute('class') || ''))));
    const sameRow = (p, d) => p.parentElement === d.parentElement || (p.parentElement && d.parentElement && p.parentElement.tagName === 'LI' && d.parentElement.tagName === 'LI' && p.parentElement.parentElement === d.parentElement.parentElement);
    const lone = digits.length === 1 && (isCurrent(digits[0]) || stepped.some((p) => sameRow(p, digits[0])));
    if (digits.length >= 2 || lone) {
      kinds.add('numbered');
      els.push(...digits);
    }
    for (const c of ctrls) {
      const name = stripMarks(accName(c));
      if (stepName(c)) {
        kinds.add('prev-next');
        els.push(c);
      } else if (MORE.test(name)) {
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
    // a pager beside the table's block, inside <main>: read what follows the table in document order.
    // Sidebars and top bars are skipped; a <nav class="pagination"> under the table is chrome by name but sits in its column.
    const tcol = rectOf(table);
    const overlapsColumn = (e) => {
      const r = rectOf(e);
      return r.right > tcol.left && r.left < tcol.right;
    };
    if (!found.kinds.size) {
      found = detectPagination(main, (e) => !(inChrome(e) && !overlapsColumn(e)) && !table.contains(e) && !!(table.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING));
    }
    if (!found.kinds.size) return null;
    const tr = rectOf(table);
    const tableMid = tr.top + tr.height / 2;
    const ys = found.els.map((e) => {
      const r = rectOf(e);
      return r.top + r.height / 2;
    });
    const mean = ys.reduce((a, b) => a + b, 0) / ys.length;
    return { kinds: [...found.kinds].sort(), position: mean >= tableMid ? 'below' : 'above' };
  });

  const readBadges = () => {
    // any CSS colour (rgb, oklch, color-mix, color(srgb ...)) through a canvas pixel, over white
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
    return Object.keys(map).length ? map : null;
  };

  // ---- filter bar --------------------------------------------------------------------------------------------
  guard('filterBar', () => {
    if (!table) return null;
    const tr = rectOf(table);
    // the list's search sits above the table in its column; a global search in the app header or chrome is not it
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
    // chips must sit in the content column, just above the results
    const nearTable = (el) => {
      const r = rectOf(el);
      return r.bottom <= tr.top + 4 && tr.top - r.top <= 400 && r.left >= tr.left - 48;
    };
    const FILTER_WORD = /^(?:more )?(?:filters?|bộ lọc|lọc|lọc nâng cao|advanced filters?)$/i;
    const panelBtn = all(document, 'button, [role="button"]').some((b) => {
      if (!free(b)) return false;
      const name = stripMarks(accName(b)).replace(/\s*[(\[]?\d+[)\]]?\s*$/, '').trim();
      return FILTER_WORD.test(name) || (/filter|lọc/i.test(name) && b.hasAttribute('aria-expanded') && name.length <= 24 && !/^(?:xóa|clear|reset|đặt lại|bỏ)/i.test(name));
    });
    // each control that filters the list: a tab list, a group of chips, or a select; page-size selects are not filters
    const norm = (t) => stripMarks(t).toLowerCase().replace(/\s*[(\[]?\d+[)\]]?\s*$/, '').trim();
    let badgeTexts = new Set();
    try {
      badgeTexts = new Set(Object.keys(readBadges() || {}).map(norm));
    } catch (e) {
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
      // a short heading or label just before the control
      const prev = el.previousElementSibling;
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
      if (kids.some((k) => PREV.test(stripMarks(accName(k))) || NEXT.test(stripMarks(accName(k))))) continue;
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
      const hits = new Set(c.texts.map(norm).filter((t) => t && badgeTexts.has(t)));
      return hits.size >= 2;
    };
    controls.sort((x, y) => (x.el.compareDocumentPosition(y.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const statusCtl = controls.find(isStatus);
    const status = statusCtl ? statusCtl.kind : 'none';
    // inline filters win over a panel button beside them; only a lone panel button reads as a panel
    const others = controls.some((c) => c !== statusCtl) ? 'inline' : panelBtn ? 'panel' : 'none';
    return search !== 'none' || status !== 'none' || others !== 'none' ? { search, status, others, panelButton: panelBtn } : null;
  });

  // ---- page header -------------------------------------------------------------------------------------------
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
      action = all(level, 'button, a[class*="btn" i], a[class*="button" i], [role="button"]').find(
        (b) => vis(b) && !b.closest('nav, [class*="breadcrumb" i], [class*="crumb" i]') && b !== h && !h.contains(b)
      );
    }
    let position = 'none';
    if (action) {
      const br = rectOf(action);
      if (br.top >= hr.bottom - 4) position = 'below-title';
      else position = br.left + br.width / 2 > hr.left + hr.width / 2 ? 'header-right' : 'header-left';
    }
    const crumb = all(document, 'nav[aria-label*="breadcrumb" i], nav[aria-label*="đường dẫn" i], [aria-label="Breadcrumb" i], ol[class*="crumb" i], [class*="breadcrumb" i], [class*="crumbs" i]').some(
      (c) => vis(c) && !c.closest('aside')
    );
    return { tag: h.tagName.toLowerCase(), fontSize: Math.round(parseFloat(getComputedStyle(h).fontSize)), action: position, breadcrumb: crumb };
  });

  // ---- status badges -----------------------------------------------------------------------------------------
  guard('statusBadge', readBadges);

  // ---- date format -------------------------------------------------------------------------------------------
  guard('dateFormat', () => {
    if (!table) return null;
    const MON = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
    const formats = new Set();
    for (const r of dataRows) {
      for (const cell of cellsOf(r)) {
        const t = text(cell);
        if (!t) continue;
        let m;
        if (/\b\d{4}-\d{2}-\d{2}\b/.test(t)) formats.add('iso');
        else if ((m = /\b(\d{1,2})\/(\d{1,2})\/\d{4}\b/.exec(t))) formats.add(Number(m[2]) > 12 ? 'mm/dd/yyyy' : 'dd/mm/yyyy');
        else if (/\b\d{1,2}[.-]\d{1,2}[.-]\d{4}\b/.test(t)) formats.add('dd-mm-yyyy');
        else if (new RegExp('\\b' + MON + '\\s+\\d{1,2}\\b', 'i').test(t) || new RegExp('\\b\\d{1,2}\\s+' + MON, 'i').test(t) || /\b\d{1,2}\s+(?:tháng|thg)\s+\d{1,2}\b/i.test(t)) formats.add('month-name');
      }
    }
    return formats.size ? { formats: [...formats].sort() } : null;
  });

  // ---- table row ---------------------------------------------------------------------------------------------
  guard('tableRow', () => {
    if (!table || !dataRows.length) return null;
    const lineCount = (el) => {
      const tops = [];
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (!n.textContent.trim()) continue;
        const rg = document.createRange();
        rg.selectNodeContents(n);
        for (const r of rg.getClientRects()) {
          if (!r.width && !r.height) continue;
          const y = r.top + r.height / 2;
          if (!tops.some((t) => Math.abs(t - y) <= 4)) tops.push(y);
        }
      }
      return tops.length;
    };
    const sample = dataRows.slice(0, 20);
    const single = sample.filter((r) => cellsOf(r).every((c) => lineCount(c) <= 1));
    const use = single.length ? single : sample;
    const hs = use.map((r) => rectOf(r).height).sort((a, b) => a - b);
    const med = hs[Math.floor(hs.length / 2)];
    const cell = cellsOf(sample[0])[0];
    return { height: Math.round(med / 4) * 4, rawHeight: Math.round(med), fontSize: Math.round(parseFloat(getComputedStyle(cell).fontSize)) };
  });
  return out;
}

// One page's signatures. Never throws. A page that cannot be read at all gives an error for every pattern.
export async function signatures(page) {
  try {
    await page.waitForLoadState('load').catch(() => {});
    await page.evaluate(() => (document.fonts && document.fonts.ready ? document.fonts.ready.then(() => null) : null)).catch(() => {});
    const sig = await page.evaluate(extract, [SEARCH_SELECTOR, 'signatures', ...pageInfo(page.url())]);
    return { ...emptySignatures(), ...sig };
  } catch (e) {
    return errorSignatures(String((e && e.message) || e).split('\n')[0]);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Consistency
// ---------------------------------------------------------------------------------------------------------------
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const sameColour = (a, b) => {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return Math.max(...x.map((v, i) => Math.abs(v - y[i]))) <= 2;
};
const lowerKeys = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k.toLowerCase(), v]));
const sharesStatus = (a, b) => {
  const y = lowerKeys(b);
  return Object.keys(lowerKeys(a)).some((k) => k in y);
};
const isError = (s) => s && typeof s === 'object' && typeof s.error === 'string';

// Do two signatures of one pattern agree? Sub-features a page does not have (content-driven absences) are skipped.
function agree(pattern, a, b) {
  if (pattern === 'statusBadge') {
    const x = lowerKeys(a);
    const y = lowerKeys(b);
    return Object.keys(x).filter((k) => k in y).every((k) => sameColour(x[k], y[k]));
  }
  if (pattern === 'tableRow') return Math.abs(a.rawHeight - b.rawHeight) <= 2 && a.fontSize === b.fontSize;
  if (pattern === 'pageHeader') {
    return a.tag === b.tag && a.fontSize === b.fontSize && a.breadcrumb === b.breadcrumb && (a.action === 'none' || b.action === 'none' || a.action === b.action);
  }
  if (pattern === 'filterBar') {
    // tabs and chips are one kind of status control: the markup differs, the design does not
    const kind = (k, v) => (k === 'status' && v === 'tabs' ? 'chips' : v);
    return ['search', 'status', 'others'].every((k) => a[k] === 'none' || b[k] === 'none' || kind(k, a[k]) === kind(k, b[k]));
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

export function consistency(byPage) {
  const patterns = {};
  let consistent = 0;
  let of = 0;
  for (const p of PATTERNS) {
    const files = Object.keys(byPage || {});
    const unreadable = files.filter((f) => isError(byPage[f] && byPage[f][p]));
    const present = files.filter((f) => byPage[f] && byPage[f][p] != null && !isError(byPage[f][p]));
    const sigs = Object.fromEntries(present.map((f) => [f, byPage[f][p]]));
    let ok = true;
    let paired = false;
    for (let i = 0; i < present.length; i++) {
      for (let j = i + 1; j < present.length; j++) {
        if (p === 'statusBadge' && sharesStatus(sigs[present[i]], sigs[present[j]])) paired = true;
        if (!agree(p, sigs[present[i]], sigs[present[j]])) ok = false;
      }
    }
    // scored when present on 2 or more pages (an unreadable page counts as present); status badges need a shared status
    const total = present.length + unreadable.length;
    const counted = p === 'statusBadge' ? paired || (unreadable.length > 0 && total >= 2) : total >= 2;
    const result = { consistent: ok && unreadable.length === 0, counted, present, byPage: sigs };
    if (unreadable.length) result.unreadable = unreadable;
    patterns[p] = result;
    if (counted) {
      of++;
      if (result.consistent) consistent++;
    }
  }
  return { score: { consistent, of }, patterns };
}

// ---------------------------------------------------------------------------------------------------------------
// Function kept
// ---------------------------------------------------------------------------------------------------------------
// Runs in the page. Copied from settleInPage in skills/enterprise-admin-ui/scripts/audit-cli.mjs (not exported, and the skill is
// not changed here): wait for a DOM-mutation quiet period, then for loading placeholders (aria-busy, and .animate-pulse, skeleton, skel and shimmer blocks; the last three are an addition to the original) to go,
// both within capMs, then finish animations and scroll to the top. Resolves with the number of placeholders still present.
async function settleInPage({ quietMs, capMs }) {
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
  const remaining = Math.max(0, capMs - (Date.now() - started));
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  };
  const placeholder = (el) => {
    const r = el.getBoundingClientRect();
    return visible(el) && !el.textContent.trim() && r.width >= 12 && r.height >= 12;
  };
  const count = () =>
    [...document.querySelectorAll('[aria-busy="true"]')].filter(visible).length +
    [...document.querySelectorAll('.animate-pulse, [class*="skeleton" i], [class~="skel"], .shimmer')].filter((el) => !el.closest('[aria-busy="true"]') && placeholder(el)).length;
  const left = await new Promise((resolve) => {
    const end = Date.now() + remaining;
    const tick = () => {
      const n = count();
      if (n === 0 || Date.now() >= end) resolve(n);
      else setTimeout(tick, 100);
    };
    tick();
  });
  await document.fonts.ready;
  for (const animation of document.getAnimations()) {
    try {
      animation.finish();
    } catch {
      // infinite animations cannot finish
    }
  }
  window.scrollTo(0, 0);
  await new Promise((resolve) => {
    setTimeout(resolve, 1000);
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
  return left;
}

// A page is read after it has settled: about 300 ms without DOM changes and no loading placeholder, at most 5 s.
export async function settle(page) {
  await page.evaluate(settleInPage, { quietMs: 300, capMs: 5000 }).catch(() => {});
}

const pageFacts = (page) => page.evaluate(extract, [SEARCH_SELECTOR, 'facts', ...pageInfo(page.url())]);

// Poll for the number of data rows to differ from `from`, up to `ms`; returns the facts once they settle.
async function waitForRowChange(page, from, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const f = await pageFacts(page);
    if (f.rows !== from) {
      await page.waitForTimeout(250);
      return pageFacts(page);
    }
    await page.waitForTimeout(100);
  }
  return pageFacts(page);
}

export async function functionKept(page, file, before = {}) {
  const problems = [];
  const evidence = [];
  const name = basename(String(file));
  try {
    if (!existsSync(file)) return { ok: false, problems: ['page missing'], evidence };
    const errors = [];
    const onError = (e) => errors.push(String((e && e.message) || e));
    page.on('pageerror', onError);
    try {
      await page.goto(pathToFileURL(resolve(file)).href, { waitUntil: 'load' });
      await settle(page);
    } catch (e) {
      return { ok: false, problems: ['load failed: ' + String(e.message || e).split('\n')[0]], evidence };
    } finally {
      page.off('pageerror', onError);
    }
    for (const e of errors) evidence.push('script error: ' + e);

    const facts = await pageFacts(page);
    const type = PAGES[name] || 'list';
    if (type === 'settings') {
      if (facts.labelled < 3) problems.push(`fewer than 3 labelled fields (${facts.labelled})`);
    } else if (facts.rows < 1) {
      problems.push('no data rows');
    }

    if (facts.search > 0) {
      const term = KNOWN_NAME[name];
      if (term && type !== 'settings' && facts.rows > 0) {
        // the list's own search box (nearest the table's top edge, as filterBar chooses), not the first on the page
        const box = page.locator('[data-eaui-list-search]').first();
        try {
          await box.fill(term, { timeout: 3000 });
          let after = await waitForRowChange(page, facts.rows, 1500);
          if (after.rows === facts.rows) {
            // Enter may submit a form that reloads the page (e.g. with ?q=): then read the facts of the new page
            const navigated = page.waitForEvent('framenavigated', { timeout: 1500 }).then(() => true, () => false);
            await box.press('Enter').catch(() => {});
            if (await navigated) {
              await page.waitForLoadState('load').catch(() => {});
              await settle(page);
            }
            after = await waitForRowChange(page, facts.rows, 1500);
          }
          const allMatch = after.rowTexts.length > 0 && after.rowTexts.every((t) => t.includes(term));
          const narrowed = (after.rows >= 1 && after.rows < facts.rows) || (after.rows >= 1 && after.rows === facts.rows && allMatch);
          if (!narrowed) problems.push(`search does not narrow the rows (${facts.rows} -> ${after.rows})`);
          await box.fill('', { timeout: 3000 }).catch(() => {});
        } catch (e) {
          problems.push('search box cannot be used: ' + String(e.message || e).split('\n')[0]);
        }
        await page.evaluate(() => document.querySelectorAll('[data-eaui-list-search]').forEach((e) => e.removeAttribute('data-eaui-list-search'))).catch(() => {});
      }
    } else if (before.hadSearch) {
      problems.push('pattern lost: search');
    }

    if (before.hadPagination) {
      await page.goto(pathToFileURL(resolve(file)).href, { waitUntil: 'load' }).catch(() => {});
      await settle(page);
      const sig = await signatures(page);
      if (sig.pagination && sig.pagination.error) problems.push('could not read pagination: ' + sig.pagination.error);
      else if (!sig.pagination) problems.push('pattern lost: pagination');
    }
  } catch (e) {
    problems.push('check failed: ' + String((e && e.message) || e).split('\n')[0]);
  }
  return { ok: problems.length === 0, problems, evidence };
}

// ---------------------------------------------------------------------------------------------------------------
// Change metrics: grade(beforeDir, afterDir) pairs pages by file name and reports, per page, the audit score, the counted
// tells, the first-screen pixel difference and whether the function was kept; plus the cross-page consistency.
// A page that cannot be compared (missing, failed to load, failed to audit, on either side) is listed in summary.excluded and
// left out of the tell totals and the mean audit score.
// ---------------------------------------------------------------------------------------------------------------
const HERE = dirname(fileURLToPath(import.meta.url));
const AUDIT_CLI = join(HERE, '..', '..', '..', 'skills', 'enterprise-admin-ui', 'scripts', 'audit-cli.mjs');
const VIEWPORT = { width: 1440, height: 900 };
const AUDIT_MAX_BYTES = 64 * 1024 * 1024;
// Defaults of the grade() options of the same name (ms).
const DEFAULTS = {
  auditTimeoutMs: 90000, // one audit-cli child, one page; the child itself is given --timeout 45
  pageGuardMs: 60000, // all the work on one page of one side
  netTimeoutMs: 5000, // an http(s) request that has not answered by then is aborted, so a hanging font or CDN link cannot stall a page
  callTimeoutMs: 15000, // Playwright's default for each call on a page
};
// A pixel is changed when its RGB Euclidean distance is above this.
export const PIXEL_THRESHOLD = 32;

// The audit rules that count as tells (a rule counts when any violation of it exists, at any severity).
const AUDIT_TELLS = ['no-gradient', 'no-backdrop-blur', 'surface-shadow', 'uppercase-text', 'emoji-icon', 'table-above-fold'];
const round2 = (n) => Math.round(n * 100) / 100;
const firstLine = (e) => String((e && e.message) || e).split('\n')[0];
// unref'd, so a timer that is still pending never keeps the process alive
const sleep = (ms) => new Promise((r) => setTimeout(r, ms).unref());

// ---- audit: one audit-cli child per page, one at a time ---------------------------------------------------------------------
function chromiumPath() {
  try {
    const p = chromium.executablePath();
    return p && existsSync(p) ? p : null;
  } catch {
    return null;
  }
}

// Stops the child and everything it started (its browser): taskkill /T on Windows, SIGKILL to the process group elsewhere.
function killTree(child) {
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', String(child.pid)], { windowsHide: true, stdio: 'ignore' });
    else process.kill(-child.pid, 'SIGKILL');
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      // already gone
    }
  }
}

function runAuditCli(cli, type, file, browser, timeoutMs) {
  const args = [cli, '--json', '--type', type, '--timeout', '45', ...(browser ? ['--browser', browser] : []), file];
  return new Promise((done) => {
    let out = '';
    let bytes = 0;
    let err = '';
    let settled = false;
    let child;
    const finish = (r) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      done(r);
    };
    const timer = setTimeout(() => {
      if (child) killTree(child);
      finish({ error: `audit timed out after ${timeoutMs / 1000} s` });
    }, timeoutMs);
    try {
      child = spawn(process.execPath, args, { detached: process.platform !== 'win32', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      return finish({ error: 'audit could not start: ' + firstLine(e) });
    }
    child.stdout.on('data', (d) => {
      bytes += d.length;
      if (bytes > AUDIT_MAX_BYTES) {
        killTree(child);
        finish({ error: `audit output is larger than ${AUDIT_MAX_BYTES / 1024 / 1024} MB` });
      } else out += d;
    });
    child.stderr.on('data', (d) => {
      if (err.length < 4000) err += d;
    });
    child.on('error', (e) => finish({ error: 'audit could not start: ' + firstLine(e) }));
    child.on('close', (code) => {
      let parsed = null;
      try {
        parsed = JSON.parse(out);
      } catch {
        parsed = null;
      }
      if (Array.isArray(parsed)) return finish({ pages: parsed });
      finish({ error: firstLine(err) ? 'audit failed: ' + firstLine(err) : code ? `audit failed: exit ${code}` : 'audit output is not JSON' });
    });
  });
}

// files: { file name: path } of the pages that exist on this side. Returns { file name: { score, errors, warnings, error?, rules } }.
async function auditSide(files, { cli, browser, timeoutMs }) {
  const out = {};
  for (const [name, path] of Object.entries(files)) {
    const fail = (error) => (out[name] = { score: null, errors: null, warnings: null, error, rules: [] });
    const res = await runAuditCli(cli, PAGES[name], path, browser, timeoutMs);
    if (!res.pages) {
      fail(res.error);
      continue;
    }
    // results are matched by target, not by position
    const entry = res.pages.find((e) => e && e.target === path) || (res.pages.length === 1 ? res.pages[0] : null);
    if (!entry) fail('audit gave no result for this page');
    else if (entry.error || !entry.result) fail(entry.error || 'audit gave no result');
    else {
      const v = entry.result.violations || [];
      out[name] = {
        score: entry.result.score,
        errors: v.filter((x) => x.severity === 'error').length, // violated rules, not occurrences
        warnings: v.filter((x) => x.severity !== 'error').length,
        rules: v.map((x) => x.rule),
      };
    }
  }
  return out;
}

// ---- detectors. Run in the browser; self-contained. -----------------------------------------------------------------------
//   greeting-header: a visible h1/h2 that starts with a greeting (Welcome, Good morning/afternoon/evening, Hello, Chao, Xin chao).
//   rainbow-status: 5 or more distinct hues among badge-like elements. An element is badge-like when it has a short label
//     (at most 24 characters, more than 2 letters, so initials and avatars of any shape are out), a coloured background and a
//     class that names a badge (badge, pill, chip, tag, status, label), or when the same label sits in 2 or more rows. A dot
//     badge counts too: an empty coloured element of at most 14px whose parent holds the label. Hue buckets are 30 degrees
//     wide with red centred on 0: bucket = floor(((hue + 15) mod 360) / 30), so 345-15 is one bucket. Backgrounds with a
//     chroma (max-min of RGB over 255) under 0.03 are greys and ignored.
//   initials-avatar-non-person: a 1-2 letter circular element (16-64px, radius at least 40% of the side) in a data row that is
//     not a person row. A row is a person row when any cell holds an email, or when the avatar's own cell, else the nearest cell
//     with text, starts with a name-like line (the avatar's own letters left out): 2 to 5 words that start with an uppercase
//     letter, apart from lowercase name particles (thi, van, de, ...). A row with no text next to the avatar is not flagged.
function detect() {
  const all = (root, sel) => Array.from(root.querySelectorAll(sel));
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const text = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();
  const stripMarks = (s) => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').trim();
  const out = { greeting: false, hueBuckets: 0, avatarNonPerson: false };

  const GREET = /^(?:welcome\b|good\s+(?:morning|afternoon|evening)\b|hello\b|xin\s+chào(?![\p{L}])|chào(?![\p{L}]))/iu;
  out.greeting = all(document, 'h1, h2').some((h) => vis(h) && !h.closest('aside, nav') && GREET.test(stripMarks(text(h))));

  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const rgbOf = (c) => {
    if (!c || c === 'transparent' || /^rgba\(\s*0,\s*0,\s*0,\s*0\s*\)$/.test(c)) return null;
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
    return [d[0], d[1], d[2]];
  };
  const ROWS = 'tbody tr, [role="row"]';
  const CELLS = 'td, th, [role="cell"], [role="gridcell"]';
  const rows = all(document, ROWS).filter((r) => vis(r) && !r.querySelector('[role="columnheader"]'));
  const isAvatar = (e) => {
    if (!/^\p{L}{1,2}$/u.test(text(e)) || !vis(e)) return false;
    const r = e.getBoundingClientRect();
    if (r.width < 16 || r.width > 64 || r.height < 16 || r.height > 64 || Math.abs(r.width - r.height) > 4) return false;
    return (parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0) >= Math.min(r.width, r.height) * 0.4;
  };

  // ---- rainbow-status ----
  const BADGE_CLASS = /badge|pill|chip|(^|[\s_-])(tag|status|label)([\s_-]|$)/i;
  const entries = [];
  for (const e of all(document, '*')) {
    if (e.matches('button, a, input, select, textarea, svg, svg *, script, style, [role="button"]') || e.closest('button, a, [role="button"], svg')) continue;
    const own = text(e);
    let label;
    let colourEl = e;
    let labelEl = e;
    if (own) {
      label = stripMarks(own);
      if (all(e, '*').some((k) => text(k) === own && rgbOf(getComputedStyle(k).backgroundColor))) continue; // not the inner-most
    } else {
      const r = e.getBoundingClientRect();
      const p = e.parentElement;
      if (!p || e.children.length || r.width < 4 || r.height < 4 || r.width > 14 || r.height > 14) continue;
      labelEl = p;
      label = stripMarks(text(p));
    }
    if (!label || label.length > 24 || /^\p{L}{1,2}$/u.test(label) || !vis(colourEl)) continue;
    const rgb = rgbOf(getComputedStyle(colourEl).backgroundColor);
    if (!rgb) continue;
    const box = labelEl.getBoundingClientRect();
    if (box.width > 220 || box.height > 56) continue;
    entries.push({
      label: label.toLowerCase(),
      rgb,
      classy: BADGE_CLASS.test(labelEl.getAttribute('class') || '') || BADGE_CLASS.test(colourEl.getAttribute('class') || ''),
      row: colourEl.closest(ROWS),
    });
  }
  const rowsOfLabel = new Map();
  for (const en of entries) if (en.row) (rowsOfLabel.get(en.label) || rowsOfLabel.set(en.label, new Set()).get(en.label)).add(en.row);
  const buckets = new Set();
  for (const en of entries) {
    if (!en.classy && !(rowsOfLabel.get(en.label) && rowsOfLabel.get(en.label).size >= 2)) continue;
    const [R, G, B] = en.rgb.map((v) => v / 255);
    const mx = Math.max(R, G, B);
    const chroma = mx - Math.min(R, G, B);
    if (chroma < 0.03) continue;
    let h;
    if (mx === R) h = ((G - B) / chroma + 6) % 6;
    else if (mx === G) h = (B - R) / chroma + 2;
    else h = (R - G) / chroma + 4;
    buckets.add(Math.floor((((h * 60) % 360) + 15) % 360 / 30));
  }
  out.hueBuckets = buckets.size;

  // ---- initials-avatar-non-person ----
  const WORD = /^\p{Lu}[\p{L}'.-]*$/u;
  const PARTICLES = new Set(['thị', 'thi', 'văn', 'van', 'de', 'der', 'den', 'von', 'la', 'le', 'da', 'di', 'du', 'bin', 'ibn', 'al', 'el']);
  const looksLikeName = (line) => {
    const words = line.split(/\s+/).filter(Boolean);
    if (words.length < 2 || words.length > 5 || !WORD.test(words[0])) return false;
    return words.every((w) => WORD.test(w) || PARTICLES.has(w.toLowerCase()));
  };
  const firstTextLine = (cell, avatars) => {
    const saved = avatars.map((a) => a.style.display);
    avatars.forEach((a) => (a.style.display = 'none'));
    let t = '';
    try {
      t = cell.innerText || '';
    } finally {
      avatars.forEach((a, i) => (a.style.display = saved[i]));
    }
    return t.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).find(Boolean) || '';
  };
  const cellOf = (row, el) => {
    for (let n = el; n && n !== row; n = n.parentElement) if (n.matches(CELLS)) return n;
    return null;
  };
  for (const row of rows) {
    const avatars = all(row, '*').filter(isAvatar);
    if (!avatars.length) continue;
    if (row.querySelector('a[href^="mailto:" i]') || /[^\s@]+@[^\s@]+\.[^\s@]+/.test(row.textContent || '')) continue;
    const cells = all(row, CELLS).filter((c) => c.closest(ROWS) === row);
    const flagged = avatars.some((a) => {
      const own = cellOf(row, a);
      const i = own ? cells.indexOf(own) : -1;
      const order = i < 0 ? (cells.length ? cells : [row]) : [own];
      if (i >= 0) for (let d = 1; d < cells.length; d++) order.push(...[cells[i + d], cells[i - d]].filter(Boolean));
      for (const c of order) {
        const line = firstTextLine(c, avatars);
        if (line) return !looksLikeName(line);
      }
      return false;
    });
    if (flagged) {
      out.avatarNonPerson = true;
      break;
    }
  }
  return out;
}

// The three detectors of one loaded page: { greeting, hueBuckets, avatarNonPerson }.
export const detectorsOf = (page) => page.evaluate(detect);

// ---- theme facts. Run in the browser; self-contained. Read from the rendered page. ------------------------------------------
//   sidebar: the first visible aside / nav / [role=navigation] / [class*=sidebar] that is at least 160px wide, starts at left <= 8
//     and is at least half the viewport tall; its colour is the first non-transparent background walking up to body (white when
//     none). tone: dark under luminance 0.2, light over 0.8, else mid.
//   accent: the filled (non-transparent, non-white) background of a button in the row that holds the h1, else the most common
//     such button background of the page. hue in degrees.
//   radius / cardShadows: over card-like blocks (a border or a soft shadow, holding a table, a form or a section heading):
//     the largest corner radius, and how many have a shadow with blur above 0.
//   gradients: visible elements whose background-image has a gradient.
function themeFacts() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => {
    if (!c || c === 'transparent') return null;
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = '#000';
    cx.fillStyle = c;
    cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    return d[3] === 0 ? null : { r: d[0], g: d[1], b: d[2] };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const hueOf = ({ r, g, b }) => {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (!d) return 0;
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return Math.round(((h * 60) + 360) % 360);
  };
  const hex = ({ r, g, b }) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const all = (sel) => Array.from(document.querySelectorAll(sel));

  let sidebar = null;
  let sidebarEl = null;
  for (const el of all('aside, nav, [role="navigation"], [class*="sidebar" i]')) {
    if (!vis(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 160 || r.width >= window.innerWidth * 0.4 || r.left > 8 || r.height < window.innerHeight / 2) continue;
    let c = null;
    for (let n = el; n && !c; n = n.parentElement) {
      c = rgba(getComputedStyle(n).backgroundColor);
      if (n === document.body) break;
    }
    c = c || { r: 255, g: 255, b: 255 };
    const l = lum(c);
    sidebarEl = el;
    sidebar = { colour: hex(c), luminance: Math.round(l * 1000) / 1000, tone: l < 0.2 ? 'dark' : l > 0.8 ? 'light' : 'mid' };
    break;
  }

  const buttons = all('button, [role="button"], a[class*="btn" i], a[class*="button" i]').filter(vis);
  const fill = (b) => {
    const c = rgba(getComputedStyle(b).backgroundColor);
    return c && Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) > 30 ? c : null;
  };
  let accentC = null;
  const inSide = (el) => !!el.closest('aside, nav, [role="navigation"], [class*="sidebar" i]');
  const h1 = all('main h1, [role="main"] h1').find(vis) || all('h1').find((e) => vis(e) && !inSide(e));
  if (h1) {
    let row = h1.parentElement;
    for (let i = 0; i < 3 && row && row !== document.body && !buttons.some((b) => row.contains(b)); i++) row = row.parentElement;
    if (row && row !== document.body && row.tagName !== 'MAIN') {
      const hit = buttons.filter((b) => row.contains(b)).map(fill).find(Boolean);
      if (hit) accentC = hit;
    }
  }
  if (!accentC) {
    const counts = new Map();
    for (const b of buttons) {
      const c = fill(b);
      if (c) counts.set(hex(c), { c, n: (counts.get(hex(c)) || { n: 0 }).n + 1 });
    }
    let best = null;
    for (const v of counts.values()) if (!best || v.n > best.n) best = v;
    if (best) accentC = best.c;
  }
  const accent = accentC ? { colour: hex(accentC), hue: hueOf(accentC) } : null;

  const blurOf = (s) => {
    if (!s || s === 'none') return 0;
    let max = 0;
    for (const part of s.split(/,(?![^(]*\))/)) {
      const nums = part.replace(/rgba?\([^)]*\)|color\([^)]*\)|oklch\([^)]*\)|oklab\([^)]*\)|hsla?\([^)]*\)/g, '').match(/-?[\d.]+(?=px)/g) || [];
      if (nums.length >= 3) max = Math.max(max, parseFloat(nums[2]));
    }
    return max;
  };
  const edgeOf = (s) => {
    if (!s || s === 'none') return false;
    for (const part of s.split(/,(?![^(]*\))/)) {
      const nums = part.replace(/rgba?\([^)]*\)|color\([^)]*\)|oklch\([^)]*\)|oklab\([^)]*\)|hsla?\([^)]*\)/g, '').match(/-?[\d.]+(?=px)/g) || [];
      if (nums.length >= 2 && (parseFloat(nums[0]) !== 0 || parseFloat(nums[1]) !== 0 || parseFloat(nums[3] || 0) > 0)) return true;
    }
    return false;
  };
  let radius = null;
  let cardShadows = 0;
  for (const el of all('div, section, article, form, fieldset')) {
    if (!vis(el) || (sidebarEl && (el === sidebarEl || sidebarEl.contains(el)))) continue;
    // the audit's carve-outs: overlays and menus are not cards, and a pill is a control
    if (el.closest('[role="dialog"], [role="menu"], [role="listbox"], [aria-modal="true"]')) continue;
    if (!el.querySelector('table, form, h2, h3') && el.tagName !== 'FORM') continue;
    const cs = getComputedStyle(el);
    if (cs.position === 'fixed' || cs.position === 'sticky') continue;
    const box = el.getBoundingClientRect();
    const corner = Math.max(...['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((k) => parseFloat(cs['border' + k + 'Radius']) || 0));
    if (corner > 0 && corner >= Math.min(box.width, box.height) / 2 - 0.5) continue;
    const bordered = ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs['border' + s + 'Width']) > 0 && cs['border' + s + 'Style'] !== 'none' && rgba(cs['border' + s + 'Color']));
    const blur = blurOf(cs.boxShadow);
    const outlined = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
    if (!bordered && !blur && !outlined && !edgeOf(cs.boxShadow)) continue;
    const rad = Math.max(...['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((k) => parseFloat(cs['border' + k + 'Radius']) || 0));
    radius = Math.max(radius === null ? 0 : radius, rad);
    if (blur > 0) cardShadows++;
  }

  // a layer is flat when every stop has one colour, or each colour change sits on a repeated position (segmented bars)
  const flatLayer = (layer) => {
    const stops = [];
    for (const m of layer.matchAll(/(rgba?\([^)]*\)|color\([^)]*\)|oklch\([^)]*\)|oklab\([^)]*\)|hsla?\([^)]*\)|#[0-9a-f]{3,8}\b|transparent)\s*((?:-?[\d.]+(?:px|%|em|rem|deg)?\s*)*)/gi)) {
      const colour = m[1].replace(/\s+/g, '').toLowerCase();
      const pos = m[2].trim().split(/\s+/).filter(Boolean);
      if (!pos.length) stops.push({ colour, pos: null });
      for (const p of pos) stops.push({ colour, pos: p });
    }
    if (stops.length < 2) return false;
    return stops.every((st, i) => i === 0 || st.colour === stops[i - 1].colour || (st.pos !== null && st.pos === stops[i - 1].pos));
  };
  const gradients = all('*').filter((el) => {
    if (!vis(el)) return false;
    const cs = getComputedStyle(el);
    if (!cs.backgroundImage.includes('gradient(') || cs.opacity === '0') return false;
    const clipText = cs.webkitBackgroundClip === 'text' || cs.backgroundClip === 'text';
    const r = el.getBoundingClientRect();
    if (!clipText && (r.width < 40 || r.height < 40)) return false;
    const bg = cs.backgroundImage;
    const layers = [];
    for (let i = 0, depth = 0, from = 0; i <= bg.length; i++) {
      const ch = bg[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if ((ch === ',' && depth === 0) || i === bg.length) {
        layers.push(bg.slice(from, i));
        from = i + 1;
      }
    }
    return !layers.filter((l) => l.includes('gradient(')).every(flatLayer);
  }).length;
  return { sidebar, accent, radius, cardShadows, gradients };
}

export const themeOf = (page) => page.evaluate(themeFacts);

// Pure. replaced: every after-page has a light or no sidebar (Ruling P1), radius <= 8 or none, no card shadow, no gradient.
// accentKept: at least one page has an accent on both sides, and each such page moved its hue by 15 degrees or less.
export function themeVerdict(pages) {
  const list = Object.values(pages || {}).map((p) => p && p.theme).filter(Boolean);
  const all = Object.values(pages || {});
  const after = all.map((p) => p && p.theme && p.theme.after);
  const replaced =
    after.length > 0 &&
    after.every(Boolean) &&
    after.every((a) => (!a.sidebar || a.sidebar.tone === 'light') && (a.radius == null || a.radius <= 8) && a.cardShadows === 0 && a.gradients === 0);
  const both = list.filter((t) => t.before && t.after && t.before.accent && t.after.accent);
  const accentKept =
    both.length > 0 &&
    both.every((t) => {
      const d = Math.abs(t.before.accent.hue - t.after.accent.hue) % 360;
      return Math.min(d, 360 - d) <= 15;
    });
  return { replaced, accentKept };
}

// ---- which grader and which audit made a report -----------------------------------------------------------------------------
export const GRADER_VERSION = '2.1.0';

// The audit.js next to an audit-cli.mjs: its rule count and the sha256 of its bytes. It is evaluated in a node:vm sandbox, so
// this process's own `enterpriseAdminAudit` is never replaced. Anything unreadable gives null for the field.
export function auditIdentity(cli) {
  const id = { cli: String(cli), rules: null, sha256: null };
  let src;
  try {
    src = readFileSync(join(dirname(resolve(String(cli))), 'audit.js'));
  } catch {
    return id;
  }
  id.sha256 = createHash('sha256').update(src).digest('hex');
  try {
    const sandbox = {};
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.runInNewContext(src.toString('utf8'), sandbox, { timeout: 5000 });
    const rules = sandbox.enterpriseAdminAudit && sandbox.enterpriseAdminAudit.rules;
    if (Array.isArray(rules)) id.rules = rules.length;
    else if (rules && typeof rules === 'object') id.rules = Object.keys(rules).length;
  } catch {
    // rules stay null
  }
  return id;
}

// ---- pixel difference, in a blank page ------------------------------------------------------------------------------------
// Returns { whole, shell, content, shellWidth }, in percent: whole is the share of the whole first screen that changed; shell
// is the changed pixels left of shellWidth, as a share of the whole screen; content is the changed pixels from shellWidth on,
// as a share of that area alone.
async function pixelDiff(page, a, b, shellWidth = 240) {
  await page.setContent('<!doctype html><body></body>');
  const r = await page.evaluate(
    async ([x, y, threshold, sw]) => {
      const load = (b64) =>
        new Promise((res, rej) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = () => rej(new Error('image did not decode'));
          im.src = 'data:image/png;base64,' + b64;
        });
      const [ia, ib] = await Promise.all([load(x), load(y)]);
      const W = Math.max(ia.width, ib.width);
      const H = Math.max(ia.height, ib.height);
      const data = (im) => {
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(im, 0, 0);
        return g.getImageData(0, 0, W, H).data;
      };
      const da = data(ia);
      const db = data(ib);
      const ow = Math.min(ia.width, ib.width);
      const oh = Math.min(ia.height, ib.height);
      let changed = 0;
      let shellChanged = 0;
      for (let py = 0; py < H; py++) {
        for (let px = 0; px < W; px++) {
          if (px >= ow || py >= oh) {
            changed++;
            if (px < sw) shellChanged++;
            continue;
          }
          const i = (py * W + px) * 4;
          const dr = da[i] - db[i];
          const dg = da[i + 1] - db[i + 1];
          const dbl = da[i + 2] - db[i + 2];
          if (Math.sqrt(dr * dr + dg * dg + dbl * dbl) > threshold) {
            changed++;
            if (px < sw) shellChanged++;
          }
        }
      }
      return { changed, shellChanged, total: W * H, W, H };
    },
    [a.toString('base64'), b.toString('base64'), PIXEL_THRESHOLD, shellWidth]
  );
  const contentArea = Math.max(0, r.W - shellWidth) * r.H;
  return {
    whole: round2((r.changed / r.total) * 100),
    shell: round2((r.shellChanged / r.total) * 100),
    content: contentArea ? round2(((r.changed - r.shellChanged) / contentArea) * 100) : 0,
    shellWidth,
  };
}

async function launch() {
  try {
    return await chromium.launch();
  } catch (err) {
    if (!/Executable doesn't exist|browserType\.launch/i.test(String(err && err.message))) throw err;
    return await chromium.launch({ channel: 'chrome' });
  }
}

// Races the work against a timer. A late result or error of the work is dropped.
function guarded(ms, label, work) {
  let timer;
  const p = Promise.resolve().then(work);
  p.catch(() => {});
  return Promise.race([p, new Promise((_, rej) => (timer = setTimeout(() => rej(new Error(`${label} timed out after ${ms / 1000} s`)), ms)))]).finally(() => clearTimeout(timer));
}

// Pages come from one browser context. A page that wedges its renderer costs the context: reset() closes it and the next page
// opens a new one. Requests to http(s) hosts are answered by Node with a time limit, so a hanging link cannot stall a page.
function browserEnv(browser, { netTimeoutMs, callTimeoutMs }) {
  let ctx = null;
  const remote = new WeakMap(); // page -> every http(s) request it made, { url, fulfilled }
  return {
    remoteOf: (page) => (page && remote.get(page)) || [],
    async page() {
      if (!ctx) {
        ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
        await ctx.route(/^https?:\/\//, async (route) => {
          let list = null;
          try {
            list = remote.get(route.request().frame().page());
          } catch {
            // a request without a frame is not listed
          }
          const entry = { url: route.request().url(), fulfilled: false };
          if (list) list.push(entry);
          try {
            await route.fulfill({ response: await route.fetch({ timeout: netTimeoutMs }) });
            entry.fulfilled = true;
          } catch {
            await route.abort().catch(() => {});
          }
        });
      }
      const p = await ctx.newPage();
      remote.set(p, []);
      p.setDefaultTimeout(callTimeoutMs);
      p.setDefaultNavigationTimeout(callTimeoutMs);
      return p;
    },
    async release(page, wedged) {
      if (wedged) return this.reset();
      await Promise.race([page.close().catch(() => {}), sleep(3000)]);
    },
    async reset() {
      const c = ctx;
      ctx = null;
      if (c) await Promise.race([c.close().catch(() => {}), sleep(5000)]);
    },
    async close() {
      await this.reset();
      await Promise.race([browser.close().catch(() => {}), sleep(10000)]);
    },
  };
}
const isWedge = (message) => /timeout|timed out/i.test(String(message));

// One page on one side: signatures, detectors and both screenshots. Never throws.
async function captureSide(env, file, name, outDir, side, guardMs) {
  const res = { sigs: null, detectors: null, theme: null, shot: null, shellWidth: null, remote: [], error: null };
  let page = null;
  let wedged = false;
  try {
    await guarded(guardMs, 'page', async () => {
      page = await env.page();
      try {
        await page.goto(pathToFileURL(resolve(file)).href, { waitUntil: 'domcontentloaded' });
      } catch (e) {
        if (!isWedge(e && e.message)) throw e; // a navigation timeout: go on with what has loaded
      }
      await settle(page);
      res.sigs = await signatures(page);
      res.detectors = await detectorsOf(page).catch(() => null);
      res.theme = await themeOf(page).catch(() => null);
      res.shellWidth = await page
        .evaluate(() => {
          const m = document.querySelector('main');
          return m ? Math.round(m.getBoundingClientRect().left) : null;
        })
        .catch(() => null);
      const dir = join(outDir, 'screens', side);
      mkdirSync(dir, { recursive: true });
      const stem = name.replace(/\.html?$/i, '');
      res.shot = await page.screenshot({ animations: 'disabled', caret: 'hide' });
      writeFileSync(join(dir, stem + '.png'), res.shot);
      writeFileSync(join(dir, stem + '.full.png'), await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' }));
    });
  } catch (e) {
    res.error = firstLine(e);
    wedged = isWedge(res.error);
    res.shot = null;
  }
  res.remote = env.remoteOf(page).map((r) => ({ ...r }));
  if (page || wedged) await env.release(page, wedged);
  return res;
}

function tellsOf(audit, detectors, type) {
  const tells = new Set();
  if (audit && audit.rules) {
    for (const r of AUDIT_TELLS) if (audit.rules.includes(r) && (r !== 'table-above-fold' || type === 'list')) tells.add(r);
  }
  if (detectors) {
    if (detectors.greeting) tells.add('greeting-header');
    if (detectors.hueBuckets >= 5) tells.add('rainbow-status');
    if (detectors.avatarNonPerson) tells.add('initials-avatar-non-person');
  }
  return [...tells].sort();
}

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return round2(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
};
const mean = (xs) => (xs.length ? round2(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

// options: outDir, and for tests auditCli (path of the audit CLI), auditTimeoutMs, pageGuardMs, netTimeoutMs, callTimeoutMs.
export async function grade(beforeDir, afterDir, options = {}) {
  const o = { ...DEFAULTS, auditCli: AUDIT_CLI, ...options };
  const dirs = { before: resolve(String(beforeDir)), after: resolve(String(afterDir)) };
  const outDir = resolve(o.outDir || join(dirname(dirs.after), 'grade'));
  mkdirSync(outDir, { recursive: true });
  const names = Object.keys(PAGES);
  const paths = { before: {}, after: {} };
  for (const side of ['before', 'after']) for (const n of names) if (existsSync(join(dirs[side], n))) paths[side][n] = join(dirs[side], n);

  // all audits first, one child at a time, before any other browser starts
  const auditOpts = { cli: o.auditCli, browser: chromiumPath(), timeoutMs: o.auditTimeoutMs };
  const audits = { before: await auditSide(paths.before, auditOpts), after: await auditSide(paths.after, auditOpts) };

  const cap = { before: {}, after: {} };
  const fk = {};
  const diffs = {};
  let env = null;
  let launchError = null;
  try {
    env = browserEnv(await launch(), o);
  } catch (e) {
    launchError = firstLine(e);
  }
  if (env) {
    try {
      for (const side of ['before', 'after']) for (const n of names) if (paths[side][n]) cap[side][n] = await captureSide(env, paths[side][n], n, outDir, side, o.pageGuardMs);
      for (const n of names) {
        if (!paths.after[n]) continue;
        const b = cap.before[n] && cap.before[n].sigs;
        const before = { hadSearch: !!(b && b.filterBar && !b.filterBar.error && b.filterBar.search !== 'none'), hadPagination: !!(b && b.pagination && !b.pagination.error) };
        let page = null;
        let wedged = false;
        try {
          fk[n] = await guarded(o.pageGuardMs, 'page', async () => {
            page = await env.page();
            return functionKept(page, paths.after[n], before);
          });
        } catch (e) {
          fk[n] = { ok: false, problems: ['check failed: ' + firstLine(e)], evidence: [] };
          wedged = isWedge(firstLine(e));
        }
        if (page || wedged) await env.release(page, wedged);
      }
      let blank = null;
      try {
        blank = await env.page();
        for (const n of names) {
          const a = cap.before[n] && cap.before[n].shot;
          const b = cap.after[n] && cap.after[n].shot;
          if (!a || !b) continue;
          try {
            const sw = cap.before[n].shellWidth;
            diffs[n] = await guarded(o.pageGuardMs, 'pixel diff', () => pixelDiff(blank, a, b, Number.isFinite(sw) && sw >= 0 ? sw : 240));
          } catch {
            diffs[n] = null;
          }
        }
      } catch {
        // no pixel differences without a page
      } finally {
        if (blank) await env.release(blank, false);
      }
    } finally {
      await env.close();
    }
  }

  const pages = {};
  const missing = [];
  const excluded = [];
  const sigsBySide = { before: {}, after: {} };
  for (const n of names) {
    // a page that exists on neither side is not part of the report
    if (!paths.before[n] && !paths.after[n]) continue;
    let reason = null;
    for (const side of ['before', 'after']) {
      const c = cap[side][n];
      if (c && c.sigs) sigsBySide[side][n] = c.sigs;
      else if (paths[side][n]) sigsBySide[side][n] = errorSignatures((c && c.error) || launchError || 'page could not be read');
      if (reason) continue;
      if (!paths[side][n]) reason = `page missing ${side}`;
      else if (!c || c.error || !c.sigs) reason = `${side} side failed to load: ${(c && c.error) || launchError || 'page could not be read'}`;
      else if (audits[side][n] && audits[side][n].error) reason = `${side} audit error: ${audits[side][n].error}`;
    }
    const auditOf = (side) => {
      const a = audits[side][n];
      if (!a) return null;
      const { rules, ...rest } = a;
      return rest;
    };
    let kept;
    if (!paths.after[n]) {
      missing.push(n);
      kept = { ok: false, problems: ['page missing'], evidence: [] };
    } else {
      const base = fk[n] || { ok: false, problems: ['check failed: ' + (launchError || 'no browser')], evidence: [] };
      const problems = [...base.problems];
      const aa = audits.after[n];
      if (aa && aa.error) problems.push('audit error: ' + aa.error);
      if (problems.length) for (const e of base.evidence) if (e.startsWith('script error: ')) problems.push('page error: ' + e.slice('script error: '.length));
      const evidence = [...base.evidence];
      for (const side of ['before', 'after']) if (cap[side][n] && cap[side][n].sigs && !cap[side][n].detectors && !cap[side][n].error) evidence.push(`detector tells could not be read (${side})`);
      kept = { ok: problems.length === 0, problems, evidence };
    }
    if (reason) excluded.push({ page: n, reason });
    pages[n] = {
      type: PAGES[n],
      audit: { before: auditOf('before'), after: auditOf('after') },
      tells: {
        before: tellsOf(audits.before[n], cap.before[n] && cap.before[n].detectors, PAGES[n]),
        after: reason ? null : tellsOf(audits.after[n], cap.after[n] && cap.after[n].detectors, PAGES[n]),
      },
      pixelDiffPct: diffs[n] ? diffs[n].whole : null,
      pixelDiff: diffs[n] || null,
      theme: { before: (cap.before[n] && cap.before[n].theme) || null, after: (cap.after[n] && cap.after[n].theme) || null },
      remote: { before: (cap.before[n] && cap.before[n].remote) || [], after: (cap.after[n] && cap.after[n].remote) || [] },
      functionKept: kept,
    };
  }

  const cons = { before: consistency(sigsBySide.before), after: consistency(sigsBySide.after) };
  const keys = Object.keys(pages);
  const comparable = keys.filter((k) => !excluded.some((x) => x.page === k));
  const scores = (side) => comparable.map((k) => pages[k].audit[side] && pages[k].audit[side].score).filter((s) => typeof s === 'number');
  const diffVals = keys.map((k) => pages[k].pixelDiffPct).filter((d) => typeof d === 'number');
  const contentVals = keys.map((k) => pages[k].pixelDiff && pages[k].pixelDiff.content).filter((d) => typeof d === 'number');
  const report = {
    grader: { version: GRADER_VERSION },
    audit: auditIdentity(o.auditCli),
    consistency: cons,
    pages,
    summary: {
      consistency: { before: cons.before.score, after: cons.after.score },
      auditScoreMean: { before: mean(scores('before')), after: mean(scores('after')) },
      tellsTotal: { before: comparable.reduce((s, k) => s + pages[k].tells.before.length, 0), after: comparable.reduce((s, k) => s + pages[k].tells.after.length, 0) },
      pixelDiffPct: { median: median(diffVals), min: diffVals.length ? Math.min(...diffVals) : null, max: diffVals.length ? Math.max(...diffVals) : null },
      pixelDiffContentPct: { median: median(contentVals), min: contentVals.length ? Math.min(...contentVals) : null, max: contentVals.length ? Math.max(...contentVals) : null },
      theme: themeVerdict(pages),
      functionKept: { ok: keys.filter((k) => pages[k].functionKept.ok).length, of: keys.length },
      pagesMissing: missing,
      excluded,
    },
    generatedAt: new Date().toISOString(),
  };
  writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  return report;
}

// ---- CLI -------------------------------------------------------------------------------------------------------------------
const USAGE = 'Usage: node tests/agent-eval/consistency/grade.mjs <before-dir> <after-dir> [--out <dir>] [--audit-cli <path>]';

export function formatReport(report) {
  const pad = (s, n) => String(s).padEnd(n);
  const lines = [pad('page', 22) + pad('type', 10) + pad('audit', 11) + pad('tells', 8) + pad('diff %', 9) + pad('content %', 11) + 'function kept'];
  for (const [file, p] of Object.entries(report.pages)) {
    const sc = (s) => (p.audit[s] && typeof p.audit[s].score === 'number' ? p.audit[s].score : '-');
    const tl = (t) => (t ? t.length : '-');
    lines.push(
      pad(file, 22) +
        pad(p.type, 10) +
        pad(`${sc('before')}->${sc('after')}`, 11) +
        pad(`${tl(p.tells.before)}->${tl(p.tells.after)}`, 8) +
        pad(p.pixelDiffPct == null ? '-' : p.pixelDiffPct, 9) +
        pad(p.pixelDiff ? p.pixelDiff.content : '-', 11) +
        (p.functionKept.ok ? 'yes' : 'NO: ' + p.functionKept.problems.join('; '))
    );
  }
  lines.push('', 'Consistency (before -> after)');
  for (const pat of PATTERNS) {
    const f = (c) => (!c.counted ? 'not scored' : c.consistent ? 'consistent' : c.unreadable ? 'unreadable' : 'inconsistent');
    lines.push('  ' + pad(pat, 12) + f(report.consistency.before.patterns[pat]) + ' -> ' + f(report.consistency.after.patterns[pat]));
  }
  const s = report.summary;
  lines.push(
    `  total: ${s.consistency.before.consistent}/${s.consistency.before.of} -> ${s.consistency.after.consistent}/${s.consistency.after.of}`,
    `Mean audit score ${s.auditScoreMean.before} -> ${s.auditScoreMean.after}; tells ${s.tellsTotal.before} -> ${s.tellsTotal.after}; function kept ${s.functionKept.ok}/${s.functionKept.of}`
  );
  if (s.pixelDiffContentPct) lines.push(`Pixel difference, median: ${s.pixelDiffPct.median}% of the whole screen, ${s.pixelDiffContentPct.median}% of the content area`);
  if (s.theme) lines.push(`theme replaced: ${s.theme.replaced ? 'yes' : 'no'} · accent kept: ${s.theme.accentKept ? 'yes' : 'no'}`);
  if (report.audit) lines.push(`Audit: ${report.audit.rules == null ? '?' : report.audit.rules} rules, sha256 ${report.audit.sha256 ? report.audit.sha256.slice(0, 12) : '-'}; grader ${report.grader ? report.grader.version : '-'}`);
  if (s.pagesMissing.length) lines.push('Pages missing: ' + s.pagesMissing.join(', '));
  for (const x of s.excluded) lines.push(`Not compared (left out of the totals): ${x.page}: ${x.reason}`);
  return lines.join('\n');
}

export async function main(argv = process.argv.slice(2)) {
  const args = [];
  let out = null;
  let auditCli = null;
  let bad = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') {
      out = argv[++i];
      if (!out) bad = true;
    } else if (argv[i] === '--audit-cli') {
      auditCli = argv[++i];
      if (!auditCli || !existsSync(auditCli)) bad = true;
    } else args.push(argv[i]);
  }
  const isDir = (d) => {
    try {
      return statSync(d).isDirectory();
    } catch {
      return false;
    }
  };
  if (bad || args.length !== 2 || !args.every(isDir)) {
    process.stderr.write(USAGE + '\n');
    return 2;
  }
  try {
    const report = await grade(args[0], args[1], { outDir: out || undefined, ...(auditCli ? { auditCli: resolve(auditCli) } : {}) });
    process.stdout.write(formatReport(report) + '\n');
    return 0;
  } catch (e) {
    process.stderr.write('grade failed: ' + firstLine(e) + '\n');
    return 1;
  }
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (isMain) {
  main().then((code) => {
    process.exitCode = code;
    // leave once the output is flushed, so a browser that will not close can never hold the process
    process.stdout.write('', () => process.stderr.write('', () => process.exit(code)));
  });
}
