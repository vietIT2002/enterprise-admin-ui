/*!
 * enterprise-admin-ui audit — MIT License
 * Measures the enterprise-admin-ui hard rules that a browser can measure.
 *
 * Browser console: paste this whole file, then run   enterpriseAdminAudit()
 * Playwright:      await page.addScriptTag({ path: 'skills/enterprise-admin-ui/scripts/audit.js' });
 *                  const result = await page.evaluate(() => enterpriseAdminAudit({ pageType: 'list' }));
 *
 * Options: { pageType: 'list' | 'detail' | 'form' | 'dashboard' | 'settings' | 'wizard'
 *                    | 'report' | 'document' | 'calendar' | 'board' | 'tree' | null }
 *          'list' requires the main table in the first viewport; 'form', 'settings' and 'wizard' check label position.
 * Returns: { tool, version, url, viewport, options, score, metrics, violations, summary }
 * Run it at 1440×900 with the page scrolled to the top.
 */
(function (root) {
  'use strict';

  const VERSION = '0.10.0';
  const WEIGHTS = { error: 10, warn: 4 };
  // At the sidebar-collapse breakpoint, a reflowed header can take more vertical space.
  // Keep cell readability, numeric and accessibility checks at every width.
  const DESKTOP_DENSITY_RULES = ['table-above-fold'];
  const MAX_EXAMPLES = 5;

  // Every rule the audit measures, in report order. metrics.applicable has one entry per rule.
  const RULES = Object.freeze([
    'font-size-base',
    'type-scale',
    'radius-scale',
    'table-row-height',
    'table-row-two-line',
    'numeric-align',
    'tabular-nums',
    'table-above-fold',
    'row-header',
    'pagination',
    'icon-button-name',
    'slot-name',
    'target-size',
    'text-contrast',
    'no-gradient',
    'no-backdrop-blur',
    'surface-shadow',
    'uppercase-text',
    'emoji-icon',
    'single-primary-action',
    'hidden-overridden',
    'sticky-inert',
    'label-beside-field',
    'field-name',
    'placeholder-label',
    'input-type',
    'contact-link',
  ]);

  // ------------------------------------------------------------------ pure helpers (no DOM; exported as audit._internals)

  // The pager words below are in the languages of references/data-formatting.md: English, Vietnamese, German, French,
  // Portuguese, Turkish, Chinese, Japanese and Korean.

  // Words around "1 of 12" that make it a position in the pages, not a number of records.
  const PAGE_WORD = /^(?:pages?|steps?|next|prev(?:ious)?|first|last|go|trang|bước|sau|trước|tiếp|kế|đầu|cuối|seiten?|suivante?|páginas?|próxim[ao]|sayfa|[页頁]|ページ|페이지)$/iu;
  // Two numbers with "of" between them, the word before and the word after, on the same line. The parts of a date
  // ("04/11/2026") are not a pair.
  const PAIR_RE = /(?:(\p{L}{1,20})[^\p{L}\d/]*|^|[^\p{L}\d/.,])\d[\d.,\s]{0,20}(?:of|của|trong|trên|von|sur|de|\/)\s*\d[\d.,\u00a0\u202f ]*\+?[^\S\n]*(?!rows per)(\p{L}+)/giu;
  const RANGE_RE = /\d\s*(?:[–—~〜-]|\s(?:to|đến|bis|à|a|até)\s)\s*\d[\d.,\u00a0\u202f ]*?\s*(?:件|条|건|개)?\s*(?:of|của|trong|trên|von|sur|de|\/)\s*\d/iu;
  const TOTAL_RE = /(?:^|[^\p{L}])(?:total|tổng|insgesamt|gesamt|toplam)(?:\s+(?:số|cộng|of|de))?[^\p{L}\d]*\d/iu;
  const COUNT_RE = /\d\s*(?:results?|items?|entries|records?|kết quả|bản ghi|mục|einträgen?|ergebnissen?|résultats?|éléments?|enregistrements?|resultados?|registros?|itens|kayıt(?:tan)?|sonuç(?:tan)?)(?!\p{L})/iu;
  // "共 128 条", "全128件", "총 128건" and "128件中 1–25件", but not "共 12 页".
  const TOTAL_CJK_RE = /(?:共|全|合计|合計|총|전체)\s*[:：]?\s*\d[\d.,]*(?![\d.,]|\s*(?:页|頁|ページ|페이지))|\d\s*(?:件中|건\s*중|개\s*중)/u;

  // "1–25 of 1,284", "1-10 trên 57", "Showing 1 to 10 of 57 entries", "25 of 128 orders", "Total 128 items", "Tổng: 1 284".
  // A bare number, "Page 2", "Page 1 of 12" or "1 of 12 pages" is not a range or a total.
  function hasRangeOrTotal(text) {
    const s = String(text || '');
    for (const [, before, after] of s.matchAll(PAIR_RE)) if (!PAGE_WORD.test(before || '') && !PAGE_WORD.test(after)) return true;
    return [RANGE_RE, TOTAL_RE, COUNT_RE, TOTAL_CJK_RE].some((re) => re.test(s));
  }

  // A control that goes to the next page: "Next", "Next ›", "Go to next page", "Trang sau", "Kế tiếp", "›". Arrow glyphs
  // around the words are ignored. "Next step" is not one.
  const NEXT_RE = /^(?:(?:go to )?next(?: page)?|(?:(?:tới|đến) )?(?:trang )?(?:sau|(?:kế )?tiếp(?: theo)?)|nächste(?: seite)?|weiter|(?:page )?suivante?|aller à la page suivante|(?:página )?seguinte|próxim[ao](?: página)?|sonraki(?: sayfa)?|下一[页頁]|次(?:へ|のページ(?:へ)?)|다음(?: 페이지)?)$/iu;
  function isNextPageName(name) {
    const s = String(name || '').trim();
    if (/^[›»→>]$/.test(s)) return true;
    return NEXT_RE.test(s.replace(/^[\s‹›«»←→<>]+|[\s‹›«»←→<>]+$/g, ''));
  }

  // "Load more", "Load 20 more", "Show more (10)", "Xem thêm 10". "Show more filters" is a different control.
  const LOAD_MORE_RE = /^(?:(?:load|show|view|see)\s+(?:\d+\s+)?more|xem thêm|tải thêm|mehr (?:laden|anzeigen)|(?:charger|afficher|voir) plus|(?:carregar|mostrar|ver) mais|daha fazla(?: göster| yükle)?|(?:加载|查看|显示)更多|(?:もっと|さらに)(?:見る|表示|読み込む)|더\s?보기)(?:\s+\d+)?(?:\s*\([^)]*\))?[\s….]*$/iu;
  function isLoadMoreName(name) {
    return LOAD_MORE_RE.test(String(name || '').trim());
  }

  // Text that states a page size outright: "Rows per page:", "10 / page", "Số dòng mỗi trang". Bare "Hiển thị" is not enough here
  // (it also opens range text such as "Hiển thị 1–10 trên 48"); a control labelled "Hiển thị" is judged by isPageSizeLabel.
  const PAGE_SIZE_RE = /per page|page size|\/\s*(?:page|trang|seite|página|sayfa|页|頁|ページ|페이지)|số dòng|mỗi trang|pro seite|par page|por página|sayfa (?:başına|boyutu)|每[页頁]|表示件数|ページ(?:あたり|当たり)|페이지당/iu;
  function isPageSizeText(text) {
    return PAGE_SIZE_RE.test(String(text || ''));
  }

  // "Rows per page", "25 per page", "10 / trang", "Số dòng mỗi trang", "Hiển thị".
  function isPageSizeLabel(text) {
    return isPageSizeText(text) || /hiển thị/iu.test(String(text || ''));
  }

  // Amounts, percents and counts. Rejects ids, phone numbers (leading 0) and dates.
  // Currency: symbol or code before (USD 1,250.00, $151,000, R$ 1.250,40, ₩1,250, ￥1,250, ₺1.250,40)
  // or after (1.250.000 VNĐ, 1.250,00 €, 1,250원, 1,250円, 1.250,40 BRL), any case.
  // Percent sign: after (12.5%, 12,5 %) or before, as Turkish writes it (%12,5, +%3,6).
  const CURRENCY_CODE = 'VN\\u0110|VND|USD|EUR|GBP|CNY|BRL|KRW|JPY|TRY|INR';
  const CURRENCY_PREFIX = 'R\\$|US\\$|[$\\u20ac\\u00a3\\u00a5\\uffe5\\u20ab\\u20a9\\u20ba\\u20b9]';
  const CURRENCY_SUFFIX = 'R\\$|US\\$|[$\\u20ac\\u00a3\\u00a5\\uffe5\\u20ab\\u0111\\u0110\\u20a9\\u20ba\\u20b9\\uc6d0\\u5186]';
  const NUMERIC_RE = new RegExp(
    `^[+\\-\\u2212(]?\\s*(?:(?:${CURRENCY_CODE})\\s?|(?:${CURRENCY_PREFIX})\\s?|%\\s?)?` +
      '(?:\\d{1,3}([., ])\\d{3}(?:\\1\\d{3})*(?:[.,]\\d+)?|[1-9]\\d?(?:,\\d{2})*,\\d{3}(?:\\.\\d+)?|[1-9]\\d*(?:[.,]\\d+)?|0(?:[.,]\\d+)?)' +
      `(?:\\s*(?:%|${CURRENCY_SUFFIX}|${CURRENCY_CODE}|tr|tri\\u1ec7u|t\\u1ef7|k|M|B))*\\)?$`,
    'i'
  );

  // Whether the locale writes 1000 with a group separator. es-ES and pl-PL write "1500", so there a bare four-digit
  // integer can still be a quantity. A missing or invalid locale counts as grouping, like en, vi, de and fr.
  const groupingCache = new Map();
  function groupsFourDigits(locale) {
    const key = String(locale || '').trim();
    if (!key) return true;
    if (!groupingCache.has(key)) {
      let groups = true;
      try {
        groups = /\D/.test(new Intl.NumberFormat(key).format(1000));
      } catch (e) {
        // An invalid lang attribute keeps the default.
      }
      groupingCache.set(key, groups);
    }
    return groupingCache.get(key);
  }

  // A phone number as it is stored: "+84903123456".
  const STORED_PHONE_RE = /^\+\d{8,15}$/;

  // A bare integer of four or more digits ("2026", "1043") is a year or an ID, which stays left-aligned (tables.md):
  // Intl writes a quantity that size with a separator ("1.500"). Five digits where the locale leaves 1000 ungrouped.
  function isNumericText(text, locale) {
    const t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (t.length === 0 || t.length > 32 || !NUMERIC_RE.test(t) || STORED_PHONE_RE.test(t)) return false;
    return !/^[1-9]\d*$/.test(t) || t.length < (groupsFourDigits(locale) ? 4 : 5);
  }

  // A phone number, as it is stored or as people write it: starts with +, 0 or (0, uses separators, and has 9–13 digits.
  // Amounts (125.000.000), dates (05-11-2026), tax codes and ID numbers without separators do not match.
  const PHONE_RE = /^(?:\+\d{1,3}[\s.-]?\(?\d{1,4}\)?|\(?0\d{1,4}\)?)(?:[\s.-]\d{2,4}){2,4}$/;
  function looksLikePhone(text) {
    const t = String(text == null ? '' : text).trim();
    if (STORED_PHONE_RE.test(t)) return true;
    if (!PHONE_RE.test(t)) return false;
    const digits = t.replace(/\D/g, '').length;
    return digits >= 9 && digits <= 13;
  }

  // What a label or field name says the field holds: 'email', 'tel' or null. The word alone does not say it: "Email subject"
  // and "Phone model" hold something else, and "Email or phone" takes either.
  const CONTACT_WORDS = [
    ['email', /^(.*?[^\p{L}])(?:thư điện tử|\p{L}*email(?:address|id)?)([^\p{L}].*)$/u],
    ['tel', /^(.*?[^\p{L}])(?:điện thoại|dien ?thoai|sđt|sdt|(?!(?:micro|head|ear|smart)phone)\p{L}*phone(?:number|no)?|mobile(?:number|no)?|tel|hotline)([^\p{L}].*)$/u],
  ];
  function contactKind(text, locale) {
    const words = String(text || '').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').toLowerCase().replace(/[\s_\-.[\]]+/g, ' ').replace(/(^| )e mail/g, '$1email');
    if (/(?:^| )(?:or|hoặc) /.test(words)) return null;
    for (const [kind, re] of CONTACT_WORDS) {
      const m = re.exec(' ' + words + ' ');
      if (!m) continue;
      const before = m[1].trim();
      const after = m[2].trim();
      if (/[/,&]$/.test(before) || /^[/,&]/.test(after)) return null;
      // Vietnamese names the thing first: "Email khách hàng" is an address, "Tiêu đề email" is not.
      if (/[ăđĩũơư\u1ea0-\u1ef9]/.test(words) || (/^vi\b/i.test(locale || '') && /[^\x00-\x7f]/.test(words))) return !before || /(?:[^\p{L}]|số|chỉ|nhập)$/u.test(before) ? kind : null;
      // Elsewhere it comes last: "Work email". Only a word such as "address" or "for" may follow, and "of the" may not come before.
      if (/(?:^| )(?:of|the|for|in|per|by|via|d(?:e[lrs]?|[aou]))$/.test(before) && !/num[eé]ro de$/.test(before)) return null;
      return !after || /^(?:[^\p{L}]|(?:address|adresse|number|no|id|phone|mobile|national|input|field|for|of|to|d(?:e[lrs]?|[aou])|optional|required)(?!\p{L}))/u.test(after) ? kind : null;
    }
    return null;
  }

  function looksLikeEmail(text) {
    return /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(String(text == null ? '' : text).trim());
  }

  // Fast path for rgb()/rgba()/hex/transparent. Returns null for other syntaxes (oklch, lab…).
  function parseCssColor(str) {
    const s = String(str || '').trim().toLowerCase();
    if (!s) return null;
    if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    let m = s.match(/^#([0-9a-f]{3,8})$/);
    if (m) {
      let hex = m[1];
      if (hex.length === 3 || hex.length === 4) hex = hex.split('').map((c) => c + c).join('');
      if (hex.length !== 6 && hex.length !== 8) return null;
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
      };
    }
    m = s.match(/^rgba?\(([^)]+)\)$/);
    if (!m) return null;
    const parts = m[1].replace(/[,/]/g, ' ').trim().split(/\s+/);
    if (parts.length < 3) return null;
    const channel = (p) => (p.endsWith('%') ? parseFloat(p) * 2.55 : parseFloat(p));
    const alpha = parts.length > 3 ? (parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3])) : 1;
    return { r: channel(parts[0]), g: channel(parts[1]), b: channel(parts[2]), a: alpha };
  }

  function colorAlpha(str) {
    const c = parseCssColor(str);
    if (c) return c.a;
    const m = String(str).match(/\/\s*([\d.]+%?)\s*\)$/);
    if (m) return m[1].endsWith('%') ? parseFloat(m[1]) / 100 : parseFloat(m[1]);
    return 1;
  }

  function channelLinear(c) {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function luminance(c) {
    return 0.2126 * channelLinear(c.r) + 0.7152 * channelLinear(c.g) + 0.0722 * channelLinear(c.b);
  }

  function contrastRatio(a, b) {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  // Source-over compositing of `top` onto `bottom`.
  function blend(top, bottom) {
    const a = top.a + bottom.a * (1 - top.a);
    if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
    const mix = (t, b) => (t * top.a + b * bottom.a * (1 - top.a)) / a;
    return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a };
  }

  function splitTopLevel(str) {
    const out = [];
    let depth = 0;
    let cur = '';
    for (const ch of str) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) {
        out.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function shadowLayerStrings(value) {
    const v = String(value || '').trim();
    return !v || v === 'none' ? [] : splitTopLevel(v);
  }

  function parseShadowLayer(layer) {
    const colorMatch = layer.match(/(?:rgba?|hsla?|oklab|oklch|lab|lch|color)\([^)]*\)|#[0-9a-f]{3,8}\b/i);
    const color = colorMatch ? colorMatch[0] : 'rgba(0, 0, 0, 1)';
    const rest = colorMatch ? layer.replace(colorMatch[0], ' ') : layer;
    const lengths = (rest.match(/-?[\d.]+px|\b0\b/g) || []).map(parseFloat);
    return {
      inset: /\binset\b/.test(rest),
      x: lengths[0] || 0,
      y: lengths[1] || 0,
      blur: lengths[2] || 0,
      spread: lengths[3] || 0,
      alpha: colorAlpha(color),
    };
  }

  function parseShadowLayers(value) {
    return shadowLayerStrings(value).map(parseShadowLayer);
  }

  const isSoftLayer = (l) => !l.inset && l.blur > 0 && l.alpha > 0;

  // The first drop-shadow layer (blur > 0) as written, or null. Rings (blur 0) and inset shadows are not "soft".
  function firstSoftShadow(value) {
    return shadowLayerStrings(value).find((layer) => isSoftLayer(parseShadowLayer(layer))) || null;
  }

  function hasSoftShadow(value) {
    return firstSoftShadow(value) !== null;
  }

  const GRADIENT_RE = /^(?:repeating-)?(?:linear|radial|conic)-gradient\(([\s\S]*)\)$/i;
  const LEADING_COLOR_RE = /^(?:(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\((?:[^()]|\([^()]*\))*\)|#[0-9a-f]{3,8}\b|transparent\b|currentcolor\b)/i;

  // Colour stops of a computed gradient, one entry per position (Chrome writes "red 0 50%" as two stops).
  function gradientStops(layer) {
    const m = String(layer || '').trim().match(GRADIENT_RE);
    if (!m) return null;
    const stops = [];
    for (const arg of splitTopLevel(m[1])) {
      const c = arg.match(LEADING_COLOR_RE);
      if (!c) continue; // direction, shape or colour hint
      const color = c[0].replace(/\s+/g, ' ').toLowerCase();
      const positions = arg.slice(c[0].length).trim().split(/\s+/).filter(Boolean);
      if (!positions.length) stops.push({ color, pos: null });
      for (const pos of positions) stops.push({ color, pos });
    }
    return stops;
  }

  // A stop at or before the previous stop's position snaps to it, giving a hard edge.
  function samePosition(a, b) {
    if (a === null || b === null) return false;
    if (a === b) return true;
    const pa = a.match(/^(-?[\d.]+)([a-z%]*)$/i);
    const pb = b.match(/^(-?[\d.]+)([a-z%]*)$/i);
    if (!pa || !pb) return false;
    const va = parseFloat(pa[1]);
    const vb = parseFloat(pb[1]);
    if (vb <= 0 && va >= 0) return true;
    return pa[2].toLowerCase() === pb[2].toLowerCase() && vb <= va;
  }

  // True when every colour change happens at a repeated position: segmented bars and pie slices, not blends.
  function isHardStopGradient(layer) {
    const stops = gradientStops(layer);
    if (!stops || stops.length < 2) return false;
    for (let i = 1; i < stops.length; i++) {
      if (stops[i].color !== stops[i - 1].color && !samePosition(stops[i - 1].pos, stops[i].pos)) return false;
    }
    return true;
  }

  function median(nums) {
    if (!nums.length) return null;
    const s = nums.slice().sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function px(v) {
    const n = parseFloat(v);
    return Number.isNaN(n) ? 0 : n;
  }

  function round(n) {
    return Math.round(n * 2) / 2;
  }

  // ------------------------------------------------------------------ DOM helpers

  // What an element holds as it is rendered: the content of its open shadow root, or for a slot what is assigned to it.
  function renderedNodes(el) {
    if (el.shadowRoot) return el.shadowRoot.childNodes;
    const assigned = el.localName === 'slot' ? el.assignedNodes() : [];
    return assigned.length ? assigned : el.childNodes;
  }

  // Text of the element's own text nodes; `keep(node)` optionally filters them.
  function ownText(el, keep) {
    let t = '';
    for (const n of renderedNodes(el)) if (n.nodeType === 3 && (!keep || keep(n))) t += n.nodeValue;
    return t.replace(/\s+/g, ' ').trim();
  }

  function cssEscape(s) {
    return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(s) : String(s).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
  }

  // An element in a shadow root follows its host: `sl-button#save >>> button.button`.
  function selectorFor(el) {
    const { host } = el.getRootNode();
    const parts = [];
    for (let n = el, depth = 0; n && n.nodeType === 1 && depth < 4; n = n.parentElement, depth++) {
      const tag = n.tagName.toLowerCase();
      if (n.id) {
        parts.unshift(tag + '#' + cssEscape(n.id));
        break;
      }
      let part = tag + Array.from(n.classList).slice(0, 2).map((c) => '.' + cssEscape(c)).join('');
      const parent = n.parentElement || n.parentNode;
      if (parent && parent.children) {
        const same = Array.from(parent.children).filter((c) => c.tagName === n.tagName);
        if (same.length > 1) part += ':nth-of-type(' + (same.indexOf(n) + 1) + ')';
      }
      parts.unshift(part);
      if (tag === 'body') break;
    }
    return (host ? selectorFor(host) + ' >>> ' : '') + parts.join(' > ');
  }

  // How the checks walk the page. Without an open shadow root they use the DOM as it is. With one they use the page as it
  // is rendered: a root stands in its host, and what is assigned to a slot stands in that slot, where it takes its style from.
  function makeTree(doc) {
    const light = doc.body ? Array.from(doc.body.querySelectorAll('*')) : [];
    if (!light.some((el) => el.shadowRoot)) {
      return {
        elements: light,
        query: (sel) => Array.from(doc.querySelectorAll(sel)),
        find: (el, sel) => Array.from(el.querySelectorAll(sel)),
        parent: (n) => n.parentElement,
        closest: (el, sel) => el.closest(sel),
        contains: (a, b) => a.contains(b),
        before: (a, b) => !!(a.compareDocumentPosition(b) & 4), // DOCUMENT_POSITION_FOLLOWING
        box: (el) => el,
        text: (el) => el.innerText || '',
        textNodes: (el) => {
          const nodes = [];
          const walker = doc.createTreeWalker(el, 4);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
          return nodes;
        },
      };
    }
    const elements = [doc.body];
    const place = new Map(); // element: its index in `elements`, and the index after its last descendant
    const visit = (el) => {
      const at = { from: elements.length, to: 0 };
      place.set(el, at);
      for (const n of renderedNodes(el)) {
        if (n.nodeType !== 1) continue;
        elements.push(n);
        visit(n);
      }
      at.to = elements.length;
    };
    visit(doc.body);
    const parent = (n) => n.assignedSlot || n.parentElement || (n.parentNode && n.parentNode.host) || null;
    const contains = (a, b) => {
      const outer = place.get(a);
      const inner = place.get(b);
      if (outer && inner) return inner.from >= outer.from && inner.from <= outer.to;
      let n = b; // one of them is not rendered
      while (n && n !== a) n = parent(n);
      return !!n;
    };
    const textNodes = (el) => Array.from(renderedNodes(el)).flatMap((n) => (n.nodeType === 3 ? [n] : n.nodeType === 1 ? textNodes(n) : []));
    const inside = (el) => (place.has(el) ? elements.slice(place.get(el).from, place.get(el).to) : []);
    return {
      shadow: true,
      elements: elements.slice(1),
      query: (sel) => elements.filter((el) => el.matches(sel)),
      find: (el, sel) => inside(el).filter((n) => n.matches(sel)),
      parent,
      closest: (el, sel) => {
        let n = el;
        while (n && !n.matches(sel)) n = parent(n);
        return n;
      },
      contains,
      before: (a, b) => (place.has(a) ? place.get(a).from : -1) < (place.has(b) ? place.get(b).from : -1),
      // A slot has no box of its own: what is in it stands in the box around the slot.
      box: (el) => {
        let n = el;
        while (n.localName === 'slot' && n.ownerDocument.defaultView.getComputedStyle(n).display === 'contents') n = parent(n);
        return n;
      },
      text: null, // set by makeCtx: `innerText` knows neither shadow roots nor slots
      textNodes,
    };
  }

  // Resolves any CSS color (oklch, lab, color-mix…) through a 1×1 canvas when the fast path fails.
  function makeColorParser(doc) {
    const canvas = doc.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    const cache = new Map();
    return (str) => {
      if (cache.has(str)) return cache.get(str);
      let c = parseCssColor(str);
      if (!c && g) {
        g.clearRect(0, 0, 1, 1);
        g.fillStyle = 'rgba(0, 0, 0, 0)';
        g.fillStyle = str;
        g.fillRect(0, 0, 1, 1);
        const d = g.getImageData(0, 0, 1, 1).data;
        c = { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
      }
      c = c || { r: 0, g: 0, b: 0, a: 1 };
      cache.set(str, c);
      return c;
    };
  }

  function makeCtx(win, opts) {
    const doc = win.document;
    const styles = new Map();
    const skippedRules = win.innerWidth < 1024 ? DESKTOP_DENSITY_RULES.slice() : [];
    const ctx = { win, doc, opts, metrics: {}, byRule: {}, applicable: {}, skippedRules };
    ctx.style = (el) => {
      let s = styles.get(el);
      if (!s) {
        s = win.getComputedStyle(el);
        styles.set(el, s);
      }
      return s;
    };
    ctx.visible = (el) => {
      if (!el || el.nodeType !== 1) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      if (typeof el.checkVisibility === 'function') {
        return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true });
      }
      const s = ctx.style(el);
      return s.visibility !== 'hidden' && s.display !== 'none' && parseFloat(s.opacity) > 0;
    };
    ctx.toRgba = makeColorParser(doc);
    ctx.lineCache = new Map();
    Object.assign(ctx, makeTree(doc));
    ctx.text = ctx.text || ((el) => cellLines(ctx, el).map(lineText).join('\n'));
    ctx.all = ctx.elements.filter((el) => ctx.visible(el));
    ctx.textEls = (ctx.shadow ? ctx.elements.filter((el) => ctx.visible(ctx.box(el))) : ctx.all).filter((el) => ownText(el).length > 0);
    // The colour the browser paints behind a page that sets no background: white, or dark with `color-scheme: dark`.
    let canvas = null;
    ctx.canvas = () => {
      if (canvas) return canvas;
      const probe = doc.createElement('div');
      probe.style.cssText = 'display: none !important; background-color: Canvas !important';
      doc.documentElement.appendChild(probe);
      canvas = ctx.toRgba(win.getComputedStyle(probe).backgroundColor);
      probe.remove();
      return canvas;
    };
    let rows = null;
    ctx.rows = () => rows || (rows = bodyRows(ctx));
    return ctx;
  }

  // Properties that make an element paint as one layer, with everything in it.
  const LAYER_PROPS = ['transform', 'translate', 'scale', 'rotate', 'perspective', 'filter', 'backdropFilter', 'clipPath', 'maskImage'];

  // The layers `el` is painted in, from the page inwards: positioned elements and stacking contexts, each with its z-index.
  function paintLayers(ctx, el) {
    const layers = [];
    for (let n = el; n && n !== ctx.doc.documentElement; n = ctx.parent(n)) {
      const s = ctx.style(n);
      const positioned = s.position !== 'static';
      const ordered = s.zIndex !== 'auto' && (positioned || (ctx.parent(n) && /flex|grid/.test(ctx.style(ctx.box(ctx.parent(n))).display)));
      const context =
        ordered || /^(fixed|sticky)$/.test(s.position) || parseFloat(s.opacity) < 1 || s.isolation === 'isolate' || s.mixBlendMode !== 'normal' ||
        /transform|opacity|filter/.test(s.willChange) || /paint|layout|strict|content/.test(s.contain) || LAYER_PROPS.some((p) => (s[p] || 'none') !== 'none');
      // Above the innermost layer only stacking contexts count: z-index reaches out of a merely positioned element.
      if (context || (positioned && !layers.length)) layers.unshift({ el: n, z: ordered ? parseInt(s.zIndex, 10) : 0 });
    }
    return layers;
  }

  // Whether the box of `a` is painted before `b`. Boxes of one layer come in the order of the document.
  function paintedBefore(ctx, a, b) {
    const first = paintLayers(ctx, a);
    const second = paintLayers(ctx, b);
    let i = 0;
    while (i < first.length && i < second.length && first[i].el === second[i].el) i++;
    if (i === first.length && first.length && first[i - 1].el === a) return true;
    if (i < first.length && i < second.length) return first[i].z === second[i].z ? ctx.before(first[i].el, second[i].el) : first[i].z < second[i].z;
    if (i < second.length) return second[i].z >= 0;
    if (i < first.length) return first[i].z < 0;
    return ctx.before(a, b);
  }

  // The part of `rect` that is left visible by `from` and its ancestors. `position` is that of the box in it.
  function clippedRect(ctx, from, position, rect) {
    let { left, top, right, bottom } = rect;
    for (let n = from; n && n !== ctx.doc.body && position !== 'fixed'; n = ctx.parent(n)) {
      const s = ctx.style(n);
      if (position === 'absolute' && s.position === 'static') continue; // its overflow does not clip what is placed outside it
      position = s.position;
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const r = n.getBoundingClientRect();
      if (s.overflowX !== 'visible') [left, right] = [Math.max(left, r.left), Math.min(right, r.right)];
      if (s.overflowY !== 'visible') [top, bottom] = [Math.max(top, r.top), Math.min(bottom, r.bottom)];
    }
    return { left, top, right, bottom };
  }

  // What `el` paints behind its content: a colour, `null` for something whose colour cannot be read, or nothing.
  function fillOf(ctx, el) {
    const s = ctx.style(el);
    if ((s.backgroundImage && s.backgroundImage !== 'none') || el.matches('img, video, progress, meter')) return { el, color: null };
    const color = ctx.toRgba(s.backgroundColor);
    return color.a > 0 ? { el, color } : null;
  }

  // Bands of 64px down the page, so that a text on a long page is compared with the boxes near it only.
  function bandsOf({ top, bottom }) {
    const bands = [];
    for (let i = Math.floor(top / 64); i <= Math.floor(bottom / 64); i++) bands.push(i);
    return bands;
  }

  function fillsByBand(ctx) {
    if (ctx.fills) return ctx.fills;
    ctx.fills = new Map();
    for (const el of ctx.all) {
      const fill = fillOf(ctx, el);
      if (!fill) continue;
      fill.rect = clippedRect(ctx, ctx.parent(el), ctx.style(el).position, el.getBoundingClientRect());
      for (const band of bandsOf(fill.rect)) {
        if (!ctx.fills.has(band)) ctx.fills.set(band, []);
        ctx.fills.get(band).push(fill);
      }
    }
    return ctx.fills;
  }

  // The boxes painted between the text of `el` and its ancestors, topmost first: the fill of a progress bar, the thumb behind
  // the chosen tab. One that covers a part of the text only has no colour to compare with. The middle half of each line
  // counts, since the box of a line is taller than its letters and can reach into its neighbours.
  function fillsBehindText(ctx, el) {
    const lines = [];
    const range = ctx.doc.createRange();
    for (const n of renderedNodes(el)) {
      if (n.nodeType !== 3 || !n.nodeValue.trim()) continue;
      range.selectNodeContents(n);
      for (const { left, right, top, bottom, height } of range.getClientRects()) {
        lines.push(clippedRect(ctx, el, 'static', { left, right, top: top + height / 4, bottom: bottom - height / 4 }));
      }
    }
    const texts = lines.filter((r) => r.right - r.left > 1 && r.bottom - r.top > 1);
    const covers = (f, r) => f.left <= r.left + 1 && f.right >= r.right - 1 && f.top <= r.top + 1 && f.bottom >= r.bottom - 1;
    const meets = (f, r) => f.left < r.right - 1 && f.right > r.left + 1 && f.top < r.bottom - 1 && f.bottom > r.top + 1;
    const near = new Set(texts.flatMap((r) => bandsOf(r)).flatMap((band) => fillsByBand(ctx).get(band) || []));
    return Array.from(near)
      .filter((f) => texts.some((r) => meets(f.rect, r)) && !ctx.contains(f.el, el) && paintedBefore(ctx, f.el, el))
      .map((f) => {
        if (!f.color || !texts.every((r) => covers(f.rect, r))) return { el: f.el, color: null };
        let a = f.color.a;
        for (let n = f.el; n && !ctx.contains(n, el); n = ctx.parent(n)) a *= parseFloat(ctx.style(n).opacity);
        return { el: f.el, color: { ...f.color, a } };
      })
      .sort((a, b) => (paintedBefore(ctx, a.el, b.el) ? 1 : -1));
  }

  // Composited background behind `el`. Walks up to the first opaque background; returns null only when a
  // background image or gradient is met before that, because then the colour behind the text is unknowable.
  // `between` are boxes that are no ancestors of `el` and lie behind it, topmost first.
  function effectiveBackground(ctx, el, between = []) {
    const behind = [];
    for (let n = el; n; n = ctx.parent(n)) {
      const fill = fillOf(ctx, n);
      if (fill) behind.push(fill);
    }
    for (const box of between) {
      const i = behind.findIndex((b) => paintedBefore(ctx, b.el, box.el));
      behind.splice(i < 0 ? behind.length : i, 0, box);
    }
    const layers = [];
    let color = null;
    for (const { color: bg } of behind) {
      if (!bg) return null;
      if (bg.a >= 0.999) {
        color = { r: bg.r, g: bg.g, b: bg.b, a: 1 };
        break;
      }
      layers.push(bg);
    }
    color = color || ctx.canvas();
    for (let i = layers.length - 1; i >= 0; i--) color = blend(layers[i], color);
    return color;
  }

  function insetBox(value, w, h) {
    const m = String(value || '').match(/^inset\(([^)]*)\)/);
    if (!m) return null;
    const parts = m[1].split(/\s+round\s+/)[0].trim().split(/\s+/);
    const len = (p, ref) => (p.endsWith('%') ? (parseFloat(p) / 100) * ref : px(p));
    const [t, r = t, b = t, l = r] = parts;
    return { width: w - len(l, w) - len(r, w), height: h - len(t, h) - len(b, h) };
  }

  // Visually hidden: 1×1px or smaller, or clipped to ≤1px by `clip` or `clip-path: inset()` (sr-only patterns).
  function isClippedAway(ctx, el) {
    for (let n = el; n && n !== ctx.doc.body; n = ctx.parent(n)) {
      const r = n.getBoundingClientRect();
      const s = ctx.style(n);
      if (r.width <= 1 && r.height <= 1 && (n === el || s.overflow !== 'visible')) return true;
      const clip = String(s.clip || '').match(/^rect\(([^)]*)\)/);
      if (clip && /^(absolute|fixed)$/.test(s.position)) {
        const [t, right, b, l] = clip[1].split(/[\s,]+/).map((v) => (v === 'auto' ? null : px(v)));
        const cw = (right === null ? r.width : right) - (l === null ? 0 : l);
        const ch = (b === null ? r.height : b) - (t === null ? 0 : t);
        if (cw <= 1 || ch <= 1) return true;
      }
      const inset = insetBox(s.clipPath, r.width, r.height);
      if (inset && (inset.width <= 1 || inset.height <= 1)) return true;
    }
    return false;
  }

  // Records how many items a rule measured (rows, cells, controls…); page-level rules record 1.
  function measured(ctx, rule, n) {
    ctx.applicable[rule] = (ctx.applicable[rule] || 0) + n;
  }

  function report(ctx, rule, severity, message, el, actual, expected) {
    let v = ctx.byRule[rule];
    if (!v) v = ctx.byRule[rule] = { rule, severity, count: 0, message, examples: [] };
    if (severity === 'error') v.severity = 'error';
    v.count++;
    if (v.examples.length < MAX_EXAMPLES) v.examples.push({ selector: el ? selectorFor(el) : null, actual, expected });
  }

  // ------------------------------------------------------------------ checks

  function familyOf(s) {
    return s.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase();
  }

  function isMono(family) {
    return family === 'monospace' || /mono|courier|consolas|menlo/.test(family);
  }

  function topKey(map) {
    let best = null;
    let most = -1;
    for (const [k, v] of map) if (v > most) { best = k; most = v; }
    return best;
  }

  const add = (map, key, n) => map.set(key, (map.get(key) || 0) + n);

  // An element with its own fill or outline.
  function paintsBox(ctx, el) {
    const s = ctx.style(el);
    return (
      ctx.toRgba(s.backgroundColor).a > 0 || (!!s.backgroundImage && s.backgroundImage !== 'none') ||
      ['Top', 'Right', 'Bottom', 'Left'].some((side) => px(s['border' + side + 'Width']) > 0 && s['border' + side + 'Style'] !== 'none') ||
      parseShadowLayers(s.boxShadow).some((l) => l.blur === 0 && l.spread > 0 && l.alpha > 0)
    );
  }

  // A pill badge or avatar: a painted box with corners at least half its height.
  function isPillBox(ctx, el) {
    const r = el.getBoundingClientRect();
    if (r.height <= 0 || !paintsBox(ctx, el)) return false;
    const s = ctx.style(el);
    const radius = String(s.borderTopLeftRadius).trim().split(/\s+/).pop();
    if (radius.endsWith('%')) return parseFloat(radius) >= 50;
    return px(radius) >= r.height / 2 - 0.5;
  }

  // True when the element or one of its two nearest ancestors (below a table cell) is a pill.
  function inPill(ctx, el) {
    for (let n = ctx.box(el), d = 0; n && d < 3; n = ctx.parent(n), d++) {
      if (/^(TD|TH|TR|TABLE|BODY|HTML)$/.test(n.tagName) || /^(cell|gridcell|rowheader|columnheader|row)$/.test(n.getAttribute('role') || '')) return false;
      if (isPillBox(ctx, n)) return true;
    }
    return false;
  }

  const CELL_SEL = 'td, th, [role="cell"], [role="gridcell"], [role="rowheader"]';

  // Sizes are weighted by characters, so a 20px title does not outvote a page of 14px text.
  // Body size ignores pill badges and the secondary lines of table cells; table size is the size of
  // the first visual line of each body cell.
  function checkTypography(ctx) {
    const sizes = new Map();
    const families = new Map();
    const bodySizes = new Map();
    const tableSizes = new Map();
    const sample = new Map();
    const tableSample = new Map();
    const cells = new Set();
    const firstNodes = new Set();
    for (const { cells: rowCells } of ctx.rows()) {
      for (const cell of rowCells) {
        cells.add(cell);
        const line = cellLines(ctx, cell)[0];
        if (!line) continue;
        for (const node of lineNodes(line)) {
          firstNodes.add(node);
          const el = ctx.parent(node);
          if (inPill(ctx, el)) continue;
          const size = round(px(ctx.style(el).fontSize));
          add(tableSizes, size, node.nodeValue.replace(/\s+/g, ' ').trim().length);
          if (!tableSample.has(size)) tableSample.set(size, el);
        }
      }
    }
    let total = 0;
    let counted = 0;
    for (const el of ctx.textEls) {
      const s = ctx.style(el);
      const n = ownText(el).length;
      const size = round(px(s.fontSize));
      total += n;
      add(sizes, size, n);
      const fam = familyOf(s);
      if (!isMono(fam)) add(families, fam, n);
      const cell = ctx.closest(el, CELL_SEL);
      const m = cell && cells.has(cell) ? ownText(el, (node) => firstNodes.has(node)).length : n;
      if (!m || inPill(ctx, el)) continue;
      counted += m;
      add(bodySizes, size, m);
      if (!sample.has(size)) sample.set(size, el);
    }
    if (!total) return;
    measured(ctx, 'font-size-base', 1);
    measured(ctx, 'type-scale', 1);
    const used = (map) => Array.from(map).filter(([, n]) => n >= total * 0.005).map(([k]) => k);
    const dominant = counted ? topKey(bodySizes) : topKey(sizes);
    const tableSize = topKey(tableSizes);
    ctx.metrics.dominantFontSize = dominant;
    ctx.metrics.tableFontSize = tableSize;
    ctx.metrics.fontSizeShare = Object.fromEntries(
      Array.from(bodySizes).sort((a, b) => a[0] - b[0]).map(([k, n]) => [k, Math.round((n / counted) * 100) / 100])
    );
    ctx.metrics.fontSizes = used(sizes).sort((a, b) => a - b);
    ctx.metrics.fontFamilies = used(families).sort();
    const baseMsg = 'Body and table text is 13–14px (14px default); 12px only for labels and captions';
    if (dominant < 13 || dominant > 14) report(ctx, 'font-size-base', 'error', baseMsg, sample.get(dominant) || null, dominant + 'px body text', '13–14px');
    if (tableSize !== null && (tableSize < 13 || tableSize > 14)) {
      report(ctx, 'font-size-base', 'error', baseMsg, tableSample.get(tableSize), tableSize + 'px table text', '13–14px');
    }
    const scaleMsg = 'Keep the type scale small: at most 6 sizes and 2 font families (monospace excluded)';
    if (ctx.metrics.fontSizes.length > 6) report(ctx, 'type-scale', 'warn', scaleMsg, null, ctx.metrics.fontSizes.join('/') + 'px', '≤6 sizes');
    if (ctx.metrics.fontFamilies.length > 2) report(ctx, 'type-scale', 'warn', scaleMsg, null, ctx.metrics.fontFamilies.join(', '), '≤2 families');
  }

  function cornerRadii(s) {
    return [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map((v) => String(v).split(' ')[0]);
  }

  // A corner at least half the element's short side renders as a pill or circle and is not counted.
  function checkRadius(ctx) {
    const values = new Map();
    for (const el of ctx.all) {
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      const half = Math.min(r.width, r.height) / 2;
      for (const raw of cornerRadii(ctx.style(el))) {
        if (raw.endsWith('%')) continue;
        const v = px(raw);
        if (v <= 0 || v >= half - 0.5) continue;
        const key = round(v);
        if (!values.has(key)) values.set(key, el);
      }
    }
    const radii = Array.from(values.keys()).sort((a, b) => a - b);
    ctx.metrics.radii = radii;
    measured(ctx, 'radius-scale', ctx.all.length ? 1 : 0);
    const msg = 'Use at most 3 corner radii (4px controls, 6px cards, 8px dialogs) and never more than 8px; pills only for badges and chips';
    for (const v of radii) if (v > 8.5) report(ctx, 'radius-scale', 'error', msg, values.get(v), v + 'px', '≤8px');
    if (radii.length > 3) report(ctx, 'radius-scale', 'warn', msg, null, radii.length + ' radii: ' + radii.join('/') + 'px', '≤3');
  }

  // Visual text lines of a cell, top to bottom. Text boxes are sorted by their bottom edge; a box joins
  // the first line it overlaps by more than a third of the smaller height, otherwise it starts a line.
  // So an initials avatar centred beside two lines, or a badge beside a name, adds no line.
  function cellLines(ctx, el) {
    const cached = ctx.lineCache.get(el);
    if (cached) return cached;
    const range = ctx.doc.createRange();
    const boxes = [];
    for (const [order, n] of ctx.textNodes(el).entries()) {
      if (!n.nodeValue.trim()) continue;
      const box = ctx.box(ctx.parent(n));
      if (!ctx.visible(box) || isClippedAway(ctx, box)) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (r.width > 1 && r.height > 1) boxes.push({ node: n, order, top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height });
      }
    }
    boxes.sort((a, b) => a.bottom - b.bottom || a.top - b.top);
    const lines = [];
    for (const b of boxes) {
      const line = lines.find((l) => Math.min(l.bottom, b.bottom) - Math.max(l.top, b.top) > Math.min(l.h, b.h) / 3);
      if (line) line.boxes.push(b);
      else lines.push({ top: b.top, bottom: b.bottom, h: b.h, boxes: [b] });
    }
    for (const l of lines) l.boxes.sort((a, b) => a.order - b.order || a.left - b.left);
    ctx.lineCache.set(el, lines);
    return lines;
  }

  function lineNodes(line) {
    return Array.from(new Set(line.boxes.map((b) => b.node)));
  }

  function lineText(line) {
    return lineNodes(line).map((n) => n.nodeValue).join(' ').replace(/\s+/g, ' ').trim();
  }

  // A select writes its value as text: inside the combobox, or under a transparent input that covers it (Ant Design,
  // Element Plus, Vuetify). That text is the value of a field, not a number of the table.
  function isSelectValue(ctx, cell, box) {
    const x = (box.left + box.right) / 2;
    const y = (box.top + box.bottom) / 2;
    return ctx.find(cell, '[role="combobox"], [aria-haspopup="listbox"]').some((el) => {
      const r = el.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
  }

  function cellInnerRight(ctx, cell) {
    const r = cell.getBoundingClientRect();
    const s = ctx.style(cell);
    return r.right - px(s.paddingRight) - px(s.borderRightWidth);
  }

  function contentExtent(ctx, el, withGraphics) {
    const range = ctx.doc.createRange();
    let left = Infinity;
    let right = -Infinity;
    let carrier = null;
    for (const n of ctx.textNodes(el)) {
      if (!n.nodeValue.trim() || !ctx.visible(ctx.box(ctx.parent(n)))) continue;
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width <= 0) continue;
      left = Math.min(left, r.left);
      right = Math.max(right, r.right);
      carrier = carrier || ctx.parent(n);
    }
    if (withGraphics) {
      for (const g of ctx.find(el, 'svg, img')) {
        if (!ctx.visible(g)) continue;
        const r = g.getBoundingClientRect();
        left = Math.min(left, r.left);
        right = Math.max(right, r.right);
      }
    }
    return right > left ? { left, right, carrier } : null;
  }

  function isRightAligned(ctx, cell, withGraphics) {
    const t = contentExtent(ctx, cell, withGraphics);
    if (!t) return true;
    return t.right >= cellInnerRight(ctx, cell) - 2;
  }

  // Where text inside `el` ends when it is right-aligned: the inner right edge of the cell, or of the padded box (a block
  // link that fills the cell) that holds it. A box that stops short of that edge does not move it.
  function innerRightAt(ctx, cell, el) {
    if (el === cell) return cellInnerRight(ctx, cell);
    const edge = innerRightAt(ctx, cell, ctx.parent(el));
    const s = ctx.style(el);
    const right = el.getBoundingClientRect().right;
    return s.display === 'contents' || right + px(s.marginRight) < edge - 2 ? edge : right - px(s.borderRightWidth) - px(s.paddingRight);
  }

  // The edge most numbers of a column end at, when it is not the inner edge of their cells but still shows they are
  // right-aligned: their padded boxes end there, or numbers of different widths do. Null when each cell's own edge counts.
  function sharedRightEdge(numbers) {
    const sorted = numbers.slice().sort((a, b) => b.right - a.right);
    let from = 0;
    let to = 0;
    for (let i = 0, j = 0; i < sorted.length; i++) {
      while (j < sorted.length && sorted[i].right - sorted[j].right <= 2) j++;
      if (j - i > to - from) [from, to] = [i, j];
    }
    const most = sorted.slice(from, to);
    if (!most.length || most.some((n) => n.atCellEdge)) return null;
    const lefts = most.map((n) => n.left).sort((a, b) => a - b);
    return most.every((n) => n.atBoxEdge) || lefts[lefts.length - 1] - lefts[0] > 6 ? most[0].right : null;
  }

  // Where a number ends with the icon right after it ("+12.4% ▲").
  function endWithIcon(ctx, cell, right) {
    const icons = ctx.find(cell, 'svg, img').filter((g) => ctx.visible(g)).map((g) => g.getBoundingClientRect());
    const next = icons.find((r) => r.left >= right - 2 && r.left <= right + 12);
    return next ? next.right : right;
  }

  // Whether a badge around the number, or an icon after it, reaches the inner right edge of the cell.
  function paintsToEdge(ctx, cell) {
    const edge = cellInnerRight(ctx, cell) - 2;
    return ctx.find(cell, '*').some((n) => ctx.visible(n) && n.getBoundingClientRect().right >= edge && (n.matches('svg, img') || paintsBox(ctx, n)));
  }

  // A month grid is a calendar, not a data table: each row is a week of 7 cells, and each cell
  // starts with its day of the month, one more than the cell before (or 1 where a month starts).
  function isCalendarGrid(ctx, rows) {
    if (rows.length < 2) return false;
    let pairs = 0;
    let steps = 0;
    for (const { cells } of rows) {
      const week = cells.length === 8 ? cells.slice(1) : cells; // a leading week-number column
      if (week.length !== 7) return false;
      const days = week.map((c) => {
        const m = /^(\d{1,2})(?!\d)/.exec((ctx.text(c) || c.textContent || '').trim());
        return m && +m[1] >= 1 && +m[1] <= 31 ? +m[1] : null;
      });
      for (let i = 1; i < 7; i++) {
        if (days[i - 1] === null || days[i] === null) continue;
        pairs++;
        if (days[i] === days[i - 1] + 1 || days[i] === 1) steps++;
      }
    }
    return pairs >= 6 && steps >= pairs * 0.8;
  }

  function bodyRows(ctx) {
    const groups = [];
    for (const table of ctx.query('table')) {
      if (!ctx.visible(table)) continue;
      const rows = [];
      for (const tr of table.querySelectorAll(':scope > tbody > tr')) {
        if (ctx.visible(tr)) rows.push({ row: tr, cells: Array.from(tr.cells), table });
      }
      groups.push(rows);
    }
    for (const grid of ctx.query('[role="grid"], [role="table"], [role="treegrid"]')) {
      if (grid.tagName === 'TABLE' || !ctx.visible(grid)) continue;
      const rows = [];
      for (const r of ctx.find(grid, '[role="row"]')) {
        if (!ctx.visible(r) || ctx.find(r, '[role="columnheader"]').length) continue;
        rows.push({ row: r, cells: ctx.find(r, '[role="cell"], [role="gridcell"], [role="rowheader"]'), table: grid });
      }
      groups.push(rows);
    }
    // Row height, stacking and numeric rules are for data tables; a month grid is checked as body text.
    const calendars = groups.filter((g) => isCalendarGrid(ctx, g));
    if (calendars.length) ctx.metrics.calendarGrids = calendars.length;
    return groups.filter((g) => !calendars.includes(g)).flat();
  }

  function headerCellsOf(ctx, table) {
    if (table.tagName === 'TABLE') {
      const rows = table.tHead ? table.tHead.rows : [];
      return rows.length ? Array.from(rows[rows.length - 1].cells) : [];
    }
    const hr = ctx.find(table, '[role="row"]').find((r) => ctx.find(r, '[role="columnheader"]').length);
    return hr ? ctx.find(hr, '[role="columnheader"]') : [];
  }

  // Adds the first column of each cell in the rows of a <thead>, <tbody> or <tfoot> to `starts`. A cell with a rowspan
  // keeps its columns in the rows below; a row or cell that is not displayed takes no place.
  function placeCells(ctx, rows, starts) {
    const rowsLeft = []; // per column: how many more rows the cell above it covers
    for (const row of rows) {
      if (ctx.style(row).display === 'none') continue;
      let column = 0;
      for (const cell of row.cells) {
        if (ctx.style(cell).display === 'none') continue;
        while (rowsLeft[column] > 0) column++;
        starts.set(cell, column);
        for (const end = column + cell.colSpan; column < end; column++) rowsLeft[column] = cell.rowSpan || Infinity; // 0: to the last row
      }
      for (let i = 0; i < rowsLeft.length; i++) if (rowsLeft[i] > 0) rowsLeft[i]--;
    }
  }

  // The header of each column: the lowest header cell above it, or null where that one stands above several columns.
  function columnHeaders(ctx, table, starts) {
    if (table.tagName !== 'TABLE') return headerCellsOf(ctx, table);
    const headers = [];
    for (const row of table.tHead ? table.tHead.rows : []) {
      for (const cell of row.cells) {
        if (starts.has(cell)) for (let i = 0; i < cell.colSpan; i++) headers[starts.get(cell) + i] = cell.colSpan > 1 ? null : cell;
      }
    }
    return headers;
  }

  function checkNumericColumns(ctx, rows) {
    const msg = 'Right-align numeric cells and their column headers';
    const tabMsg = 'Numeric cells use tabular figures (font-variant-numeric: tabular-nums)';
    let total = 0;
    let misaligned = 0;
    let nonTabular = 0;
    const columns = new Map();
    let numbers = [];
    const starts = new Map();
    const measuredRows = rows.slice();
    for (const table of new Set(rows.map((r) => r.table))) {
      columns.set(table, new Map());
      if (table.tagName !== 'TABLE') continue;
      for (const group of table.querySelectorAll(':scope > thead, :scope > tbody, :scope > tfoot')) placeCells(ctx, group.rows, starts);
      for (const row of table.querySelectorAll(':scope > tfoot > tr')) if (ctx.visible(row)) measuredRows.push({ cells: Array.from(row.cells), table, foot: true });
    }
    for (const { cells, table, foot } of measuredRows) {
      const stats = columns.get(table);
      // A totals row (in <tfoot>, or with a cell across columns) is measured, but only the other rows say which columns
      // hold numbers.
      const totals = foot || cells.some((c) => c.colSpan > 1);
      // A cell is numeric when its first visual line is a number; sub-lines (payment method, unit) do not count.
      cells.forEach((cell, i) => {
        // A cell across columns is a label when it starts the row. Later ones can hold a pager, a form or the details
        // of the row above.
        if (totals && ((i === 0 && cell.colSpan > 1) || ctx.find(cell, 'table, nav, button, input, select').length)) return;
        const start = table.tagName === 'TABLE' ? starts.get(cell) : i;
        if (start === undefined) return;
        const column = start + (cell.colSpan || 1) - 1; // a number across columns ends in the last of them
        const text = ctx.text(cell).trim();
        if (!stats.has(column)) stats.set(column, { numbers: [], totals: [], nonEmpty: 0 });
        const st = stats.get(column);
        if (!totals && text && text !== '—' && text !== '-') st.nonEmpty++;
        const line = cellLines(ctx, cell)[0];
        const first = line ? lineText(line) : '';
        const langEl = ctx.closest(cell, '[lang]');
        if (!isNumericText(first, langEl ? langEl.getAttribute('lang') : null)) return;
        const digits = line.boxes.find((b) => /\d/.test(b.node.nodeValue)) || line.boxes[0];
        if (isSelectValue(ctx, cell, digits)) return;
        const last = line.boxes.reduce((a, b) => (b.right > a.right ? b : a));
        const number = { cell, first, digits, totals, column: st, left: Math.min(...line.boxes.map((b) => b.left)), right: last.right };
        number.atCellEdge = last.right >= cellInnerRight(ctx, cell) - 2;
        number.atBoxEdge = endWithIcon(ctx, cell, last.right) >= innerRightAt(ctx, cell, ctx.parent(last.node)) - 2;
        (totals ? st.totals : st.numbers).push(number);
        numbers.push(number);
      });
    }
    for (const [table, stats] of columns) {
      const headers = columnHeaders(ctx, table, starts);
      for (const [i, st] of stats) {
        const th = headers[i];
        // A number below a column of text counts its cells, as the people on a day in a shift roster. A right-aligned
        // header says that the column holds numbers, also when they stand in inputs.
        st.counts = !st.numbers.length && !(th && ctx.text(th).trim() && isRightAligned(ctx, th, true));
        st.edge = sharedRightEdge(st.numbers.length ? st.numbers : st.totals);
      }
    }
    numbers = numbers.filter((n) => !(n.totals && n.column.counts));
    for (const { cell, digits } of numbers) {
      total++;
      const s = ctx.style(ctx.parent(digits.node));
      if (/tabular-nums/.test(s.fontVariantNumeric) || /tnum/.test(s.fontFeatureSettings) || isMono(familyOf(s))) continue;
      nonTabular++;
      report(ctx, 'tabular-nums', 'error', tabMsg, cell, s.fontVariantNumeric, 'tabular-nums');
    }
    for (const { cell, first, totals, column, right, atCellEdge } of numbers) {
      // A plain total below numbers in badges may end at the edge of its own cell.
      if ((column.edge === null || totals) && atCellEdge) continue;
      if (column.edge !== null && Math.abs(right - column.edge) <= 2) continue;
      misaligned++;
      report(ctx, 'numeric-align', 'error', msg, cell, 'not right-aligned: ' + first, 'right-aligned');
    }
    for (const [table, stats] of columns) {
      const headers = columnHeaders(ctx, table, starts);
      for (const [i, st] of stats) {
        if (st.nonEmpty < 2 || st.numbers.length / st.nonEmpty < 0.6) continue;
        const th = headers[i];
        if (!th || !ctx.text(th).trim()) continue;
        // Over a shared edge the header ends there too, or at the cell edge that the badges or icons reach.
        const ends = (withGraphics) => (contentExtent(ctx, th, withGraphics) || { right: st.edge }).right;
        if (st.edge !== null && [true, false].some((g) => Math.abs(ends(g) - st.edge) <= 2)) continue;
        if (isRightAligned(ctx, th, true) && (st.edge === null || st.numbers.some((n) => !n.atCellEdge && paintsToEdge(ctx, n.cell)))) continue;
        report(ctx, 'numeric-align', 'error', msg, th, 'header not right-aligned', 'right-aligned like its numbers');
      }
    }
    ctx.metrics.numericCells = { total, misaligned, nonTabular };
    measured(ctx, 'numeric-align', total);
    measured(ctx, 'tabular-nums', total);
  }

  function checkTablePlacement(ctx) {
    const first = ctx.query('table, [role="grid"], [role="table"], [role="treegrid"]').find((t) => ctx.visible(t));
    if (!first) return;
    const top = first.getBoundingClientRect().top + ctx.win.scrollY;
    ctx.metrics.firstTableTop = Math.round(top);
    // Forms, record pages, dashboards and settings put tables below the fold on purpose.
    if (ctx.opts.pageType && ctx.opts.pageType !== 'list') return;
    if (ctx.skippedRules.includes('table-above-fold')) return;
    measured(ctx, 'table-above-fold', 1);
    if (top > ctx.win.innerHeight) {
      report(
        ctx,
        'table-above-fold',
        ctx.opts.pageType === 'list' ? 'error' : 'warn',
        'On list pages the main table starts in the first viewport — no KPI cards, hero or greeting above it',
        first,
        Math.round(top) + 'px from top',
        '≤' + ctx.win.innerHeight + 'px'
      );
    }
  }

  // A list pager shows the range and total, a page-size select and Previous / Next; "Load more" is for feeds, not records.
  // A list with no pager (everything fits on one page, or rows are still loading) is not measured.
  function checkPagination(ctx) {
    if (ctx.opts.pageType !== 'list') return;
    // The first table with rows: Element Plus, and Ant Design with a fixed header, draw the header as a table of its own.
    const withRows = new Set(ctx.rows().map((r) => r.table));
    const table = ctx.query('table, [role="grid"], [role="table"], [role="treegrid"]').find((t) => ctx.visible(t) && withRows.has(t));
    if (!table) return;
    // Only the table's own page area counts (not a site footer), and a pager in the table's <tfoot> counts (MUI's TableFooter).
    const scope = ctx.closest(table, 'main, [role="main"]') || ctx.doc.body;
    const tfoot = table.querySelector(':scope > tfoot');
    const after = (el) => (!ctx.contains(table, el) || (tfoot && ctx.contains(tfoot, el))) && !ctx.contains(el, table) && ctx.before(table, el);
    const controls = ctx.find(scope, 'button, a, [role="button"]').filter((el) => ctx.visible(el) && after(el));
    const nameOf = (el) => accessibleName(ctx, el) || ctx.text(el);

    const loadMore = controls.find((el) => isLoadMoreName(nameOf(el)));
    // Ant Design puts title="Next Page" on the <li> around the Next button; a list item inside the table's rows is not a pager.
    const itemTitle = (el) => {
      const li = ctx.closest(el, 'li');
      return li && ctx.contains(scope, li) && !ctx.closest(li, 'thead, tbody') ? li.getAttribute('title') : null;
    };
    let pager = controls.find((el) => isNextPageName(nameOf(el)) || isNextPageName(el.getAttribute('title')) || isNextPageName(itemTitle(el)) || (el.getAttribute('rel') || '').split(/\s+/).includes('next'));
    if (!pager) {
      const numbered = controls.filter((el) => /^\d{1,4}$/.test(ctx.text(el).trim()));
      pager = numbered.find((el) => numbered.some((o) => o !== el && ctx.parent(o) === ctx.parent(el)));
    }
    if (!pager) {
      pager = ctx.find(scope, '[aria-label], [class]').find(
        (el) => ctx.visible(el) && after(el) && /pagination|pager|phân trang/i.test((el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('class') || ''))
      );
    }
    if (!pager && !loadMore) return;
    measured(ctx, 'pagination', 1);

    const missing = [];
    if (loadMore) missing.push('Load more');
    if (pager) {
      // The pager's region: its highest ancestor that does not hold the table, plus what follows the table beside it.
      let parts;
      if (tfoot && ctx.contains(tfoot, pager)) parts = [tfoot];
      else {
        let top = pager;
        while (ctx.parent(top) && !ctx.contains(ctx.parent(top), table)) top = ctx.parent(top);
        const beside = ctx.parent(top) ? Array.from(renderedNodes(ctx.parent(top))).filter((n) => n.nodeType === 1) : [top];
        parts = beside.filter((el) => el === top || (!ctx.contains(el, table) && after(el)));
      }
      // Only what is rendered counts: not hidden parts, and not script, style or template text.
      parts = parts.filter((el) => ctx.visible(el) && !/^(?:script|style|template)$/i.test(el.tagName));
      const regionText = parts.map((el) => ctx.text(el)).join('\n');
      if (!hasRangeOrTotal(regionText)) missing.push('no range or total');
      const sizeOptions = /^\d+(?:\s*\/\s*(?:page|trang))?$/i;
      const isSize = (el) => {
        if (isPageSizeLabel(accessibleName(ctx, el)) || (ctx.parent(el) && isPageSizeLabel(ctx.text(ctx.parent(el))))) return true;
        const options = Array.from(el.querySelectorAll('option'));
        if (options.some((o) => isPageSizeLabel(o.textContent))) return true;
        return el.tagName === 'SELECT' && options.length > 0 && options.every((o) => sizeOptions.test(o.textContent.trim()));
      };
      // A transparent size control (Ant's combobox input) still shows its label in the region text.
      const sizeSel = 'select, [role="combobox"], [aria-haspopup="listbox"]';
      const hasSize = isPageSizeText(regionText) || parts.some((part) => ctx.find(part, sizeSel).concat(part.matches(sizeSel) ? [part] : []).some((el) => ctx.visible(el) && isSize(el)));
      if (!hasSize) missing.push('no page size next to the pager');
    }
    if (!missing.length) return;
    report(
      ctx,
      'pagination',
      'warn',
      'List pagination shows the range and total ("1–25 of 128"), a Rows-per-page select and Previous / Next; record lists do not use Load more. A list that keeps another pager for a product reason (an API that pages by cursor only) writes the reason in DESIGN.md',
      pager || loadMore,
      missing.join('; '),
      'range and total, Rows per page, Previous / Next'
    );
  }

  // A row that holds a record. The empty row that keeps a virtualised list's scroll height does not, and neither does one
  // cell across the whole table: "No orders match these filters", a group heading, the details of the row above.
  function holdsRecord(ctx, { row, cells, table }) {
    const lone = cells.length === 1 && (cells[0].colSpan > 1 || headerCellsOf(ctx, table).length > 1);
    if (lone && cells[0].getBoundingClientRect().width >= row.getBoundingClientRect().width * 0.9) return false;
    return cells.some((c) => cellLines(ctx, c).length > 0 || ctx.find(c, 'input, select, textarea, button, img, svg').some((el) => ctx.visible(el)));
  }

  // A narrow layout can turn a record into a card with its cells one below another.
  // Use rendered cell geometry, not the tag or display value: table, flex and grid
  // rows that still have side-by-side cells must keep the normal row-height check.
  function hasStackedCells(ctx, cells) {
    if (ctx.win.innerWidth >= 1024) return false;
    const boxes = cells.filter((cell) => ctx.visible(cell)).map((cell) => cell.getBoundingClientRect());
    return boxes.some((a, i) => boxes.slice(i + 1).some((b) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      (a.bottom <= b.top + 1 || b.bottom <= a.top + 1)));
  }

  function checkTables(ctx) {
    const rows = ctx.rows().filter((r) => holdsRecord(ctx, r));
    const rowMsg = 'Table rows: single-line 32–48px (40px default, 32px compact); two-line rows at most 64px';
    const heights = [];
    let single = 0;
    let double = 0;
    let multi = 0;
    let firstStacked = null;
    for (const { row, cells } of rows) {
      const h = row.getBoundingClientRect().height;
      const lines = cells.reduce((m, c) => Math.max(m, cellLines(ctx, c).length), 0);
      if (lines >= 2) firstStacked = firstStacked || row;
      if (lines <= 1) single++;
      else if (lines === 2) double++;
      else multi++;
      if (lines <= 2 && !hasStackedCells(ctx, cells)) {
        heights.push(h);
        if (lines <= 1 && (h < 31.5 || h > 48.5)) report(ctx, 'table-row-height', 'error', rowMsg, row, round(h) + 'px single-line', '32–48px');
        if (lines === 2 && h > 64.5) report(ctx, 'table-row-height', 'error', rowMsg, row, round(h) + 'px two-line', '≤64px');
      }
    }
    ctx.metrics.rows = {
      single,
      double,
      multi,
      medianHeight: heights.length ? round(median(heights)) : null,
      minHeight: heights.length ? round(Math.min(...heights)) : null,
      maxHeight: heights.length ? round(Math.max(...heights)) : null,
    };
    const stacked = double + multi;
    measured(ctx, 'table-row-height', heights.length);
    measured(ctx, 'table-row-two-line', single + stacked);
    if (stacked > 0 && stacked * 2 >= single + stacked) {
      report(
        ctx,
        'table-row-two-line',
        'warn',
        'Most rows stack two or more lines per cell; keep rows single-line and move secondary data into its own column or the detail page',
        firstStacked,
        stacked + ' of ' + (single + stacked) + ' rows',
        'single-line rows'
      );
    }
    checkNumericColumns(ctx, ctx.rows());
    checkTablePlacement(ctx);
  }

  // The text a screen reader reads inside `root`: not aria-hidden or hidden parts, but the names of images and labelled
  // parts. `self` is the control being named, which its label may wrap.
  function spokenText(ctx, root, self) {
    let text = '';
    for (const n of renderedNodes(root)) {
      if (n.nodeType === 3 && ctx.style(root).visibility === 'visible') text += n.nodeValue;
      if (n.nodeType !== 1 || n === self || n.matches('[aria-hidden="true"], input, select, textarea, style, script, noscript, template, desc')) continue;
      const display = ctx.style(n).display;
      if (display === 'none') continue;
      const image = n.matches('img, svg, [role="img"]') ? (n.getAttribute('alt') ?? n.getAttribute('title')) : '';
      const part = (n.getAttribute('aria-label') || '').trim() || image || spokenText(ctx, n, self);
      text += (display === 'inline' && n.tagName !== 'BR') || ctx.box(n) !== n ? part : ' ' + part + ' ';
    }
    return text;
  }

  function isRendered(ctx, el) {
    for (let n = el; n; n = ctx.parent(n)) if (ctx.style(n).display === 'none') return false;
    return ctx.style(el).visibility === 'visible';
  }

  // Private-use characters are icon-font glyphs, which say nothing.
  const cleanName = (s) => String(s || '').replace(/\p{Co}/gu, '').replace(/\s+/g, ' ').trim();

  // The name an author gives a control: aria-labelledby, then aria-label, then its <label>. As in browsers, an element that
  // aria-labelledby points at may be hidden, and a <label> may not.
  function labelName(ctx, el) {
    const text = (n) => (n.getAttribute('aria-label') || '').trim() || (isRendered(ctx, n) ? spokenText(ctx, n, el) : n.textContent);
    const ids = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    return (
      cleanName(ids.map((id) => el.getRootNode().getElementById(id)).filter(Boolean).map(text).join(' ')) ||
      cleanName(el.getAttribute('aria-label')) ||
      cleanName(Array.from(el.labels || []).filter((l) => isRendered(ctx, l)).map(text).join(' '))
    );
  }

  // Controls that hold a value. The text inside a combobox, spin button or slider is its value, not its name.
  const VALUE_ROLES = '[role="combobox"], [role="spinbutton"], [role="slider"]';
  const FIELD_ROLES = '[role="checkbox"], [role="radio"], [role="switch"], ' + VALUE_ROLES;
  const FIELDS = 'input:not([type="hidden"], [type="submit"], [type="button"], [type="reset"], [type="image"]), select, textarea, ' + FIELD_ROLES;

  function accessibleName(ctx, el) {
    const label = labelName(ctx, el);
    if (label) return label;
    let own = '';
    if (el.tagName === 'INPUT') {
      if (/^(?:button|submit|reset)$/.test(el.type)) own = el.getAttribute('value') ?? el.type.replace('button', '');
      if (el.type === 'image') own = el.alt;
    } else if (!el.matches('select, textarea, ' + VALUE_ROLES)) own = spokenText(ctx, el);
    return cleanName(own) || cleanName(el.getAttribute('title'));
  }

  function checkControlNames(ctx) {
    const sel = 'button, a[href], [role="button"], [role="menuitem"], [role="tab"], summary, input[type="button"], input[type="submit"]';
    for (const el of ctx.query(sel)) {
      if (!ctx.visible(el) || el.matches(FIELDS)) continue; // a switch or combobox built on a button: field-name
      measured(ctx, 'icon-button-name', 1);
      if (accessibleName(ctx, el)) continue;
      report(ctx, 'icon-button-name', 'error', 'Icon-only controls need an accessible name that names the object (aria-label="Edit invoice 1043")', el, 'no accessible name', 'aria-label');
    }
  }

  const TARGETS =
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="checkbox"], [role="radio"], ' +
    '[role="switch"], [role="tab"], [role="menuitem"], [role="option"], [tabindex]:not([tabindex="-1"])';

  function targetRect(el) {
    const r = el.getBoundingClientRect();
    const box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    if (el.labels) {
      for (const l of el.labels) {
        const lr = l.getBoundingClientRect();
        if (!lr.width || !lr.height) continue;
        box.left = Math.min(box.left, lr.left);
        box.top = Math.min(box.top, lr.top);
        box.right = Math.max(box.right, lr.right);
        box.bottom = Math.max(box.bottom, lr.bottom);
      }
    }
    return box;
  }

  // Links inside running text are exempt from WCAG 2.5.8.
  function isInlineLink(ctx, el) {
    if (el.tagName !== 'A' || ctx.style(el).display !== 'inline') return false;
    let around = ctx.parent(el);
    // A link component stands in the text like the link in it.
    while (around && ctx.shadow && !ownText(around) && (ctx.box(around) !== around || (around.shadowRoot && ctx.style(around).display === 'inline'))) around = ctx.parent(around);
    return !!around && ownText(around).length > 0;
  }

  // As WCAG 2.5.8 says it: a 24px circle on the centre of a small target meets no other target, nor the circle of another
  // small one. Both sizes give half a pixel for rounding.
  const MIN_TARGET = 23.5;

  function meetsCircle(t, o) {
    const gap = (centre, low, high) => Math.max(low - centre, centre - high, 0);
    if (Math.hypot(gap(t.cx, o.box.left, o.box.right), gap(t.cy, o.box.top, o.box.bottom)) < MIN_TARGET / 2) return true;
    return o.small && Math.hypot(t.cx - o.cx, t.cy - o.cy) < MIN_TARGET;
  }

  function checkTargetSize(ctx) {
    const targets = ctx.query(TARGETS)
      .filter((el) => ctx.visible(el) && !el.disabled && !isInlineLink(ctx, el) && !isClippedAway(ctx, el))
      .map((el) => {
        const box = targetRect(el);
        const w = box.right - box.left;
        const h = box.bottom - box.top;
        return { el, box, w, h, cx: box.left + w / 2, cy: box.top + h / 2, small: w < MIN_TARGET || h < MIN_TARGET };
      });
    let small = 0;
    for (const t of targets) {
      if (!t.small) continue;
      const crowded = targets.some((o) => o !== t && !ctx.contains(o.el, t.el) && !ctx.contains(t.el, o.el) && meetsCircle(t, o));
      if (!crowded) continue;
      small++;
      report(ctx, 'target-size', 'error', 'Pointer targets are at least 24×24px, or have 24px of clear space (WCAG 2.5.8)', t.el, Math.round(t.w) + '×' + Math.round(t.h) + 'px', '≥24×24px');
    }
    ctx.metrics.smallTargets = small;
    measured(ctx, 'target-size', targets.length);
  }

  function isDisabled(ctx, el) {
    return !!ctx.closest(el, '[disabled], [aria-disabled="true"], fieldset[disabled]');
  }

  function checkContrast(ctx) {
    let checked = 0;
    let unknown = 0;
    for (const el of ctx.textEls) {
      if (isDisabled(ctx, el) || ctx.closest(el, '[aria-hidden="true"]')) continue;
      const s = ctx.style(el);
      let opacity = 1;
      for (let n = el; n; n = ctx.parent(n)) opacity *= parseFloat(ctx.style(n).opacity);
      const base = ctx.toRgba(s.color);
      const fg = { r: base.r, g: base.g, b: base.b, a: base.a * opacity };
      const bg = effectiveBackground(ctx, el, fillsBehindText(ctx, el));
      if (!bg) {
        unknown++;
        continue;
      }
      checked++;
      const ratio = contrastRatio(blend(fg, bg), bg);
      const size = px(s.fontSize);
      const weight = parseInt(s.fontWeight, 10) || 400;
      const min = size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5;
      if (ratio + 0.005 < min) report(ctx, 'text-contrast', 'error', 'Text contrast is at least 4.5:1 (3:1 for large text)', el, ratio.toFixed(2) + ':1', min + ':1');
    }
    ctx.metrics.contrast = { checked, unknown };
    measured(ctx, 'text-contrast', checked);
  }

  const OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tooltip"], [popover], dialog, [data-radix-popper-content-wrapper]';

  // The element floats above the page, or is the first painted box inside a container that does: most toasts are a box in
  // a fixed corner. A container over most of the window is the page's own layout, unless clicks pass through it.
  function isOverlay(ctx, el) {
    if (ctx.closest(el, OVERLAY)) return true;
    for (let n = el; n && n !== ctx.doc.body; n = ctx.parent(n)) {
      if (n !== el && paintsBox(ctx, n)) return false;
      const s = ctx.style(n);
      if (s.position !== 'fixed' && !(s.position === 'absolute' && (parseInt(s.zIndex, 10) || 0) > 0)) continue;
      const r = n.getBoundingClientRect();
      return n === el || s.pointerEvents === 'none' || r.width * r.height < (ctx.win.innerWidth * ctx.win.innerHeight) / 2;
    }
    return false;
  }

  const EMOJI_RE = /\p{Extended_Pictographic}/u;

  // Pie and donut charts: a graphic with role="img", or a circle.
  function isChartShape(ctx, el, r) {
    if (ctx.closest(el, '[role="img"]')) return true;
    const radius = String(ctx.style(el).borderTopLeftRadius).trim().split(/\s+/)[0];
    return radius.endsWith('%') ? parseFloat(radius) >= 50 : px(radius) >= Math.min(r.width, r.height) / 2 - 0.5;
  }

  // Form controls never count as surfaces; buttons only up to control height (a 140px card marked up as a button is a card).
  function isControl(el, r) {
    if (el.matches('input, select, textarea')) return true;
    return el.matches('button, [role="button"]') && r.height <= 56;
  }

  function checkDecoration(ctx) {
    let hardStops = 0;
    for (const el of ctx.all) {
      const s = ctx.style(el);
      const r = el.getBoundingClientRect();
      const bgImage = s.backgroundImage || '';
      const clipText = s.webkitBackgroundClip === 'text' || s.backgroundClip === 'text';
      if (/gradient\(/.test(bgImage) && (clipText || (r.width >= 40 && r.height >= 40))) {
        // Segmented bars and pie/donut charts use gradient syntax for flat colour blocks.
        const flat = splitTopLevel(bgImage)
          .filter((layer) => /gradient\(/.test(layer))
          .every((layer) => isHardStopGradient(layer) || (/^(?:repeating-)?conic-gradient\(/i.test(layer) && isChartShape(ctx, el, r)));
        if (flat) hardStops++;
        else report(ctx, 'no-gradient', 'error', 'No gradients on surfaces or text — flat neutral surfaces and one accent color', el, bgImage.slice(0, 60), 'flat color');
      }
      const backdrop = s.backdropFilter || s.webkitBackdropFilter;
      if (backdrop && backdrop !== 'none') {
        report(ctx, 'no-backdrop-blur', 'error', 'No frosted glass — use an opaque surface with a 1px border', el, backdrop, 'none');
      }
      if (r.width >= 80 && r.height >= 40 && !isControl(el, r) && hasSoftShadow(s.boxShadow) && !isOverlay(ctx, el)) {
        report(ctx, 'surface-shadow', 'warn', 'Cards and panels use a 1px border, not a drop shadow; shadows are for overlays (menus, dialogs, toasts)', el, firstSoftShadow(s.boxShadow), 'border, no shadow');
      }
    }
    ctx.metrics.hardStopGradients = hardStops;
    for (const rule of ['no-gradient', 'no-backdrop-blur', 'surface-shadow']) measured(ctx, rule, ctx.all.length ? 1 : 0);
    measured(ctx, 'uppercase-text', ctx.textEls.length ? 1 : 0);
    for (const el of ctx.textEls) {
      const letters = (ownText(el).match(/\p{L}/gu) || []).length;
      if (ctx.style(el).textTransform === 'uppercase' && letters >= 4) {
        report(ctx, 'uppercase-text', 'warn', 'Use sentence case for labels, table headers and buttons — no ALL-CAPS text', el, ownText(el).slice(0, 30), 'sentence case');
      }
    }
    for (const el of ctx.query('nav a, nav button, button, a[href], [role="button"], [role="menuitem"], [role="tab"], h1, h2, h3')) {
      if (!ctx.visible(el)) continue;
      measured(ctx, 'emoji-icon', 1);
      const text = ctx.text(el).replace(/[©®™]/g, '');
      if (EMOJI_RE.test(text)) {
        report(ctx, 'emoji-icon', 'error', 'Use icons from one icon set, never emoji, in navigation, buttons and headings', el, text.trim().slice(0, 30), 'icon component');
      }
    }
  }

  // A button that shows a choice, such as the 7 days segment of a date range, is filled because it is selected.
  const CHOICE = '[aria-pressed], [aria-selected], [aria-checked], [aria-current], [role="tab"], [role="radio"]';

  // Header actions: visible controls outside the title and outside navigation (breadcrumbs, tabs) that does not hold the title.
  function headerActions(ctx, container, h1) {
    return ctx.find(container, 'button, a[href], [role="button"]').filter((b) => {
      if (!ctx.visible(b) || b.matches(CHOICE) || (h1 && ctx.contains(h1, b))) return false;
      const nav = ctx.closest(b, 'nav, [role="navigation"]');
      return !nav || (!!h1 && ctx.contains(nav, h1));
    });
  }

  // The page header is [data-page-header], or the nearest compact ancestor of the first h1 that holds actions.
  function pageHeader(ctx) {
    const [explicit] = ctx.query('[data-page-header]');
    if (explicit && ctx.visible(explicit)) return explicit;
    const h1 = ctx.query('h1').find((h) => ctx.visible(h));
    if (!h1) return null;
    let title = null;
    for (let n = ctx.parent(h1), depth = 0; n && n !== ctx.doc.body && depth < 4; n = ctx.parent(n), depth++) {
      if (n.getBoundingClientRect().height > 240) break;
      const actions = headerActions(ctx, n, h1);
      if (!actions.length) continue;
      if (!title) {
        // A lone link before the title can be a way back. Keep this block as a fallback.
        if (actions.length !== 1 || !actions[0].matches('a[href]:not([role="button"])')) return n;
        if (!ctx.before(actions[0], h1)) return n;
        title = n;
        continue;
      }
      // Look beside the title, without pulling in a toolbar below it.
      const row = title.getBoundingClientRect();
      if (actions.some((action) => {
        if (ctx.contains(title, action)) return false;
        const rect = action.getBoundingClientRect();
        return rect.top < row.bottom && rect.bottom > row.top;
      })) return n;
    }
    return title;
  }

  function checkPrimaryActions(ctx) {
    const header = pageHeader(ctx);
    ctx.metrics.pageHeader = header ? selectorFor(header) : null;
    measured(ctx, 'single-primary-action', header ? 1 : 0);
    if (!header) return;
    const h1 = ctx.find(header, 'h1').find((h) => ctx.visible(h)) || null;
    const surface = effectiveBackground(ctx, header) || { r: 255, g: 255, b: 255, a: 1 };
    const filled = headerActions(ctx, header, h1).filter((b) => {
      const s = ctx.style(b);
      if (/gradient\(/.test(s.backgroundImage)) return true;
      const bg = ctx.toRgba(s.backgroundColor);
      return bg.a >= 0.9 && contrastRatio(blend(bg, surface), surface) >= 3;
    });
    ctx.metrics.headerPrimaryActions = filled.length;
    for (const b of filled.slice(1)) {
      report(ctx, 'single-primary-action', 'error', 'A page header has exactly one primary (filled) action; others are secondary or in an overflow menu', b, filled.length + ' filled buttons', '1');
    }
  }

  // An element with the hidden attribute that still renders: a display utility (`flex`, `grid`, `block`) declared after
  // `[hidden] { display: none }` wins at equal specificity, so closed dialogs, bulk bars and empty states show on load.
  function checkHiddenOverridden(ctx) {
    const hidden = ctx.query('[hidden]').filter((el) => el.getAttribute('hidden') !== 'until-found');
    measured(ctx, 'hidden-overridden', hidden.length);
    for (const el of hidden) {
      const display = ctx.style(el).display;
      if (display === 'none') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      report(ctx, 'hidden-overridden', 'error', 'An element with the hidden attribute is still shown: toggle the `hidden` class, or add [hidden] { display: none !important }', el, 'display: ' + display, 'display: none');
    }
  }

  // `position: sticky` sticks inside the nearest ancestor whose overflow is not `visible` or `clip`. When that wrapper
  // grows with its content (`<main class="overflow-y-auto">` in a `min-h-screen` shell, a table in `overflow-x-auto`)
  // the page scrolls instead, and the element scrolls away with the content. Only vertical stickiness is checked.
  function scrollParent(ctx, el) {
    for (let n = ctx.parent(el); n && n !== ctx.doc.body && n !== ctx.doc.documentElement; n = ctx.parent(n)) {
      const s = ctx.style(n);
      if (/auto|scroll|hidden|overlay/.test(s.overflowX + ' ' + s.overflowY)) return n;
    }
    return null;
  }

  function scrollRange(el) {
    return el.scrollHeight - el.clientHeight;
  }

  function checkSticky(ctx) {
    const sticky = ctx.all.filter((el) => {
      const s = ctx.style(el);
      return s.position === 'sticky' && (s.top !== 'auto' || s.bottom !== 'auto');
    });
    measured(ctx, 'sticky-inert', sticky.length);
    const page = ctx.doc.scrollingElement || ctx.doc.documentElement;
    for (const el of sticky) {
      const box = scrollParent(ctx, el);
      if (!box || scrollRange(box) > 1) continue;
      // The first ancestor above the wrapper that does scroll, or the page.
      let outer = scrollParent(ctx, box);
      while (outer && scrollRange(outer) <= 1) outer = scrollParent(ctx, outer);
      const range = outer ? scrollRange(outer) : page.scrollHeight - ctx.win.innerHeight;
      const viewBottom = outer ? outer.getBoundingClientRect().bottom : ctx.win.innerHeight;
      const viewTop = outer ? outer.getBoundingClientRect().top : 0;
      const s = ctx.style(el);
      const r = el.getBoundingClientRect();
      const bottomBar = s.bottom !== 'auto';
      // A bottom bar matters when it starts below the visible area; a top header when the scroll can carry it away.
      const needed = bottomBar ? r.bottom > viewBottom + 1 : range > r.top - viewTop + 1;
      if (!needed) continue;
      const actions = bottomBar && ctx.find(el, 'button, [role="button"], a[href], input[type="submit"]').length;
      report(
        ctx,
        'sticky-inert',
        actions ? 'error' : 'warn',
        'A sticky element only sticks inside a container that scrolls. Its overflow wrapper grows with the content, so the page scrolls instead and the element scrolls away: let the page scroll (no overflow on the wrapper) or give the wrapper a fixed height',
        el,
        selectorFor(box) + ' does not scroll',
        'its scroll container scrolls'
      );
    }
  }

  const FIELD_SELECTOR = 'input:not([type]), input[type="text"], input[type="email"], input[type="tel"], input[type="number"], input[type="date"], input[type="password"], input[type="url"], input[type="time"], input[type="datetime-local"], select, textarea';
  const LABEL_PAGE_TYPES = ['form', 'settings', 'wizard'];

  // A form label sits above its field. `<label>` is inline, so without `block` it ends up beside short fields.
  // Checked on form, settings and wizard pages, or inside a <form> when no page type is given; tables, toolbars and
  // search boxes keep side labels.
  function checkLabelPosition(ctx) {
    const type = ctx.opts.pageType;
    let n = 0;
    for (const el of ctx.all) {
      if (!el.matches(FIELD_SELECTOR) || ctx.closest(el, 'table, [role="grid"], [role="toolbar"], [role="search"], nav')) continue;
      if (type ? !LABEL_PAGE_TYPES.includes(type) : !ctx.closest(el, 'form')) continue;
      const label = (el.labels ? Array.from(el.labels) : []).find((l) => !l.contains(el) && ctx.visible(l) && !isClippedAway(ctx, l));
      if (!label) continue;
      n++;
      const a = label.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      if (a.bottom > b.top + 4 && a.top < b.bottom - 4 && a.right <= b.left + 2) {
        report(ctx, 'label-beside-field', 'warn', 'Form labels sit above their field: an inline <label> ends up beside short fields. Give it `block`, or wrap label and field in `grid gap-1.5`', el, 'label to the left', 'label above');
      }
    }
    measured(ctx, 'label-beside-field', n);
  }

  // A text field with a placeholder is checked by placeholder-label, every other field by field-name.
  function hasPlaceholder(el) {
    if (el.tagName !== 'TEXTAREA' && (el.tagName !== 'INPUT' || !['text', 'search', 'email', 'tel', 'url', 'password', 'number'].includes(el.type))) return false;
    return !!(el.getAttribute('placeholder') || '').trim();
  }

  // Without a name, a screen reader says only "checkbox, not checked" on every row. Component libraries draw their own
  // box over a transparent or clipped native checkbox, which still counts, and keep copies under aria-hidden, which do not.
  function checkFieldNames(ctx) {
    let n = 0;
    for (const el of ctx.query(FIELDS)) {
      const parts = [el, ...ctx.find(el, FIELDS)]; // a role="combobox" wrapper and its <input> are one control
      if (ctx.closest(el, '[aria-hidden="true"]') || ctx.closest(ctx.parent(el), FIELD_ROLES) || parts.some(hasPlaceholder)) continue;
      const drawn = /^(?:checkbox|radio)$/.test(el.type) && isRendered(ctx, el) && ctx.visible(ctx.box(ctx.parent(el))) && !isClippedAway(ctx, ctx.box(ctx.parent(el)));
      if (!drawn && (!ctx.visible(el) || isClippedAway(ctx, el))) continue;
      n++;
      if (parts.some((part) => accessibleName(ctx, part))) continue;
      report(ctx, 'field-name', 'error', 'Checkboxes, switches, selects and fields need an accessible name: a <label>, or an aria-label that names the object (aria-label="Select order DH-1043")', el, 'no accessible name', '<label> or aria-label');
    }
    measured(ctx, 'field-name', n);
  }

  // Placeholders are hints, not lasting labels. Resolve the rendered field's actual HTML/ARIA label association.
  function checkPlaceholderLabels(ctx) {
    let n = 0;
    for (const el of ctx.all) {
      if (!hasPlaceholder(el) || isClippedAway(ctx, el)) continue;
      n++;
      if (labelName(ctx, el)) continue;
      report(ctx, 'placeholder-label', 'warn', 'A placeholder alone disappears when the field has a value. Give the field a label, or an accessible name for a search control', el, 'placeholder only', 'label or accessible name');
    }
    measured(ctx, 'placeholder-label', n);
  }

  const CONTACT_HINT = /e-?mail|thư điện tử|phone|mobile|\btel\b|điện thoại|dien.?thoai|sđt|sdt|hotline/i;

  // An email or phone field uses type="email" or type="tel", which give autofill and the right mobile keyboard.
  // The purpose is read from the first of these that mentions an email or a phone: the label, aria-label, autocomplete,
  // name, id. Dates are not checked: a text field with a date picker is a valid pattern.
  function checkInputTypes(ctx) {
    let n = 0;
    for (const el of ctx.all) {
      // Read-only and disabled fields are not typed into, so their type changes nothing.
      if (el.tagName !== 'INPUT' || el.readOnly || el.disabled || ctx.closest(el, '[role="search"]')) continue;
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (!['text', 'email', 'tel'].includes(type)) continue;
      const label = Array.from(el.labels || []).flatMap((l) => [l, ...ctx.find(l, '*')]).map((n) => ownText(n));
      const hints = [...label, el.getAttribute('aria-label'), el.getAttribute('autocomplete'), el.name, el.id];
      const lang = ctx.closest(el, '[lang]');
      const want = contactKind(hints.find((hint) => CONTACT_HINT.test(hint || '')), lang && lang.getAttribute('lang'));
      if (!want) continue;
      n++;
      if (type !== want) {
        report(ctx, 'input-type', 'warn', 'Email and phone fields use type="email" and type="tel": they give autofill and the right keyboard on phones', el, 'type="' + type + '"', 'type="' + want + '"');
      }
    }
    measured(ctx, 'input-type', n);
  }

  // Contact values in the content are links: an email address as mailto:, a phone number as tel:. Only text that is
  // entirely one address or number counts, and navigation, menus and the app header (the signed-in user) are skipped.
  function checkContactLinks(ctx) {
    const [main] = ctx.query('main, [role="main"]');
    let n = 0;
    for (const el of ctx.textEls) {
      if (main ? !ctx.contains(main, el) : ctx.closest(el, 'nav, aside, [role="banner"], [role="navigation"], [role="menu"]')) continue;
      if (ctx.closest(el, 'input, textarea, select, option, code, pre, [contenteditable="true"]')) continue;
      const text = ownText(el);
      const kind = looksLikeEmail(text) ? 'email' : looksLikePhone(text) ? 'phone' : null;
      if (!kind) continue;
      n++;
      if (ctx.closest(el, kind === 'email' ? 'a[href^="mailto:"]' : 'a[href^="tel:"]')) continue;
      report(ctx, 'contact-link', 'warn', 'Email addresses and phone numbers are links: `mailto:` and `tel:` (the tel: href in international form)', el, kind + ' as plain text', kind === 'email' ? 'a mailto: link' : 'a tel: link');
    }
    measured(ctx, 'contact-link', n);
  }

  // A label–value table (payslip lines, a summary) has no column headers, and most of its rows are a label and its
  // value. Each label is a row header (<th>, scope="row"), so a screen reader reads the value with its label. A table
  // with column headers or form controls is not a label–value table.
  function checkRowHeaders(ctx) {
    let n = 0;
    for (const table of ctx.query('table')) {
      if (!ctx.visible(table) || ctx.closest(table, '[role="presentation"], [role="none"], [role="grid"]')) continue;
      if (ctx.find(table, 'thead th, input, select, textarea, button').length) continue;
      const rows = Array.from(table.rows).filter((r) => r.closest('table') === table && ctx.visible(r));
      if (rows.length < 2) continue;
      const first = Array.from(rows[0].cells);
      if (first.length > 1 && first.every((c) => c.tagName === 'TH')) continue;
      const label = (c) => {
        const t = ctx.text(c).trim();
        return t.length > 0 && !isNumericText(t);
      };
      const pairs = rows.filter((r) => r.cells.length === 2 && label(r.cells[0]));
      if (pairs.length < 2 || pairs.length * 4 < rows.length * 3) continue;
      n += pairs.length;
      for (const r of pairs) {
        const cell = r.cells[0];
        if (cell.tagName === 'TH' || cell.getAttribute('role') === 'rowheader') continue;
        report(ctx, 'row-header', 'warn', 'In a label–value table, each label is a row header: <th scope="row">, so a screen reader reads the value with its label', cell, '<td> label', '<th scope="row">');
      }
    }
    measured(ctx, 'row-header', n);
  }

  // A free slot in a calendar or booking grid says which slot it is. Several controls that all read "Free" or
  // "Available" give a screen reader no way to tell them apart, so each name carries the date or time
  // ("Book Tue 11/11/2026, 09:00"). Only names shared by two or more controls are measured.
  const FREE_SLOT = /^(?:free|available|free slot|available slot|book|book now|reserve|trống|còn trống|rảnh|đặt|đặt lịch|空闲|可预约|预约)$/iu;
  const SLOT_WHEN = /\d|\b(?:mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|thứ|chủ nhật|tháng|周|星期|月/iu;

  function checkSlotNames(ctx) {
    const byText = new Map();
    for (const el of ctx.query('button, a[href], [role="button"], [role="gridcell"][tabindex]')) {
      if (!ctx.visible(el)) continue;
      const text = ctx.text(el).replace(/\s+/g, ' ').trim();
      if (!FREE_SLOT.test(text)) continue;
      const key = text.toLowerCase();
      if (!byText.has(key)) byText.set(key, []);
      byText.get(key).push(el);
    }
    let n = 0;
    for (const els of byText.values()) {
      if (els.length < 2) continue;
      n += els.length;
      for (const el of els) {
        const name = accessibleName(ctx, el);
        if (SLOT_WHEN.test(name)) continue;
        report(ctx, 'slot-name', 'warn', 'Free slots name their date and time ("Book Tue 11/11/2026, 09:00"), not only "Free": the same name on every slot cannot be told apart', el, '"' + name + '"', 'the date or time in the name');
      }
    }
    measured(ctx, 'slot-name', n);
  }

  // What the audit cannot look into: iframes, and elements that may keep their content in a closed shadow root. A page
  // cannot tell a closed root from none, so a custom element counts when it takes up space and nothing in it can be read.
  function findNotAudited(ctx) {
    const list = [];
    for (const el of ctx.elements) {
      const frame = el.matches('iframe, frame');
      if (!frame && !(el.localName.includes('-') && el.matches(':defined') && !el.shadowRoot)) continue;
      const { width, height } = el.getBoundingClientRect();
      if (width <= 200 || height <= 200 || !ctx.visible(el)) continue;
      if (!frame && (ownText(el) || ctx.find(el, '*').some((n) => ctx.visible(n)))) continue;
      const item = { selector: selectorFor(el), width: Math.round(width), height: Math.round(height), reason: frame ? 'iframe' : 'closed shadow root' };
      if (frame) item.url = frameUrl(el);
      item.message = notAuditedText(item);
      list.push(item);
    }
    ctx.metrics.notAudited = list;
  }

  // Why a part of the page is not in the score, and what to do about it.
  function notAuditedText({ selector, width, height, url }) {
    const place = selector + ' (' + width + '×' + height + 'px)';
    return url === undefined
      ? 'Nothing in ' + place + ' could be read, as in a closed shadow root, so the score leaves it out: check it by eye'
      : 'The iframe ' + place + ' shows ' + url + ', which the score leaves out: ' + (/^(?:https?|file):/.test(url) ? 'audit that address too' : 'check it by eye');
  }

  // The address an iframe shows now, or the one it was given when it belongs to another site.
  function frameUrl(el) {
    try {
      const { href } = el.contentWindow.location;
      if (href !== 'about:blank') return href;
    } catch (e) {
      // Another origin.
    }
    return el.src || 'about:blank';
  }

  const CHECKS = [checkTypography, checkRadius, checkTables, checkRowHeaders, checkPagination, checkControlNames, checkSlotNames, checkTargetSize, checkContrast, checkDecoration, checkPrimaryActions, checkHiddenOverridden, checkSticky, checkLabelPosition, checkFieldNames, checkPlaceholderLabels, checkInputTypes, checkContactLinks, findNotAudited];

  // ------------------------------------------------------------------ entry point

  function summarize(score, violations, skippedRules, notAudited) {
    const lines = [violations.length ? 'Score ' + score + '/100 — ' + violations.length + ' rule(s) violated:'
      : 'Score 100/100 — no measurable violations. Still walk the manual checklist in SKILL.md.'];
    for (const v of violations) {
      const ex = v.examples[0];
      const where = ex ? ' — e.g. ' + (ex.selector || 'page') + ': ' + ex.actual + ' (expected ' + ex.expected + ')' : '';
      lines.push((v.severity === 'error' ? '✗ ' : '! ') + v.rule + ' ×' + v.count + ': ' + v.message + where);
    }
    for (const part of notAudited) lines.push('! Not audited: ' + part.message);
    if (skippedRules.length) lines.push('Skipped desktop-density rules: ' + skippedRules.join(', '));
    return lines.join('\n');
  }

  function audit(options) {
    const opts = Object.assign({ pageType: null }, options || {});
    const ctx = makeCtx(root, opts);
    for (const check of CHECKS) check(ctx);
    ctx.metrics.applicable = Object.fromEntries(RULES.map((rule) => [rule, ctx.applicable[rule] || 0]));
    const rank = { error: 0, warn: 1 };
    const violations = Object.values(ctx.byRule).sort((a, b) => rank[a.severity] - rank[b.severity] || b.count - a.count);
    const score = Math.max(0, 100 - violations.reduce((sum, v) => sum + WEIGHTS[v.severity], 0));
    return {
      tool: 'enterprise-admin-ui-audit',
      version: VERSION,
      url: root.location ? root.location.href : null,
      viewport: { width: root.innerWidth, height: root.innerHeight },
      skippedRules: ctx.skippedRules,
      options: opts,
      score,
      metrics: ctx.metrics,
      violations,
      summary: summarize(score, violations, ctx.skippedRules, ctx.metrics.notAudited),
    };
  }

  audit.version = VERSION;
  audit.rules = RULES;
  audit._internals = {
    isNumericText,
    parseCssColor,
    colorAlpha,
    luminance,
    contrastRatio,
    blend,
    parseShadowLayers,
    hasSoftShadow,
    firstSoftShadow,
    gradientStops,
    isHardStopGradient,
    median,
    looksLikePhone,
    looksLikeEmail,
    contactKind,
    hasRangeOrTotal,
    isNextPageName,
    isLoadMoreName,
    isPageSizeLabel,
    isPageSizeText,
  };
  root.enterpriseAdminAudit = audit;
})(typeof window !== 'undefined' ? window : globalThis);
