// Unit tests for the DOM-free helpers that audit.js exposes as enterpriseAdminAudit._internals.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
require('../skills/enterprise-admin-ui/scripts/audit.js');
const audit = globalThis.enterpriseAdminAudit;
const t = audit._internals;

const close = (actual, expected, digits = 2) => assert.equal(Number(actual.toFixed(digits)), expected);

test('rules: 27 unique names, frozen, version is semver', () => {
  assert.equal(audit.rules.length, 27);
  // in the order the checks run: row-header and pagination follow the table checks, slot-name follows icon-button-name
  assert.deepEqual(['row-header', 'pagination'].map((r) => audit.rules.indexOf(r)), [1, 2].map((n) => audit.rules.indexOf('table-above-fold') + n));
  assert.equal(audit.rules.indexOf('slot-name'), audit.rules.indexOf('icon-button-name') + 1);
  assert.equal(new Set(audit.rules).size, audit.rules.length);
  assert.ok(Object.isFrozen(audit.rules));
  assert.match(audit.version, /^\d+\.\d+\.\d+$/);
});

test('isNumericText: amounts, percents, counts and signed values', () => {
  for (const text of ['1.250.000 ₫', '1.250.000 VNĐ', 'USD 1,250.00', '$151,000', '1.250,00 €', '+12%', '-4,20', '−3', '(3.400)', '0', '0,5', '980', '1.500', '1 500', '1,2 Tr', '12 tỷ', '3.6k', '+1043', '1043 ₫', '1500,5', '+1.250.000 ₫', '+1250000']) {
    assert.equal(t.isNumericText(text), true, text);
  }
});

test('isNumericText: locale currency symbols, suffixes and ISO codes before and after the amount', () => {
  for (const text of ['R$ 1.250,40', '-R$ 1.250,40', '₩1,250', '￥1,250', '1,250원', '1,250円', '₺1.234.567,50', '₹12,50,000.40', '1.250,00 US$', '฿1,250.40', '-฿1,250.40', '1,250.40 ฿']) {
    assert.equal(t.isNumericText(text), true, text);
  }
  for (const code of ['VND', 'USD', 'EUR', 'GBP', 'CNY', 'BRL', 'KRW', 'JPY', 'TRY', 'INR', 'THB']) {
    assert.equal(t.isNumericText(`${code} 1,250.40`), true, `${code} before`);
    assert.equal(t.isNumericText(`1,250.40 ${code}`), true, `${code} after`);
    assert.equal(t.isNumericText(`${code.toLowerCase()} 1.250,40`), true, `${code} lowercase before`);
    assert.equal(t.isNumericText(`1.250,40 ${code.toLowerCase()}`), true, `${code} lowercase after`);
  }
});

test('isNumericText: Intl.NumberFormat currency output for every locale profile in references/locales', () => {
  const dir = join(ROOT, 'skills/enterprise-admin-ui/references/locales');
  const profiles = readdirSync(dir).map((file) => {
    const profile = readFileSync(join(dir, file), 'utf8');
    const locale = file.replace('.md', '');
    assert.match(profile, new RegExp(`^# ${locale} profile\\r?\\n`), `${file}: the heading names the locale of the file`);
    const moneyRow = profile.match(/^\|\s*Money\s*\|\s*(.+?)\s*\|\r?$/m);
    assert.ok(moneyRow, `missing Money row for ${locale}`);
    const code = moneyRow[1].match(/\b([A-Z]{3})\b/);
    assert.ok(code, `missing ISO currency code for ${locale}: ${moneyRow[1]}`);
    return [locale, code[1]];
  });
  assert.ok(profiles.length >= 9, `expected shipped locale profiles, found ${profiles.length}`);
  for (const [locale, currency] of profiles) {
    const positive = new Intl.NumberFormat(locale, { style: 'currency', currency }).format(1250000.4);
    const negative = new Intl.NumberFormat(locale, { style: 'currency', currency }).format(-1250.4);
    const withCode = new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'code' }).format(1250.4);
    assert.equal(t.isNumericText(positive, locale), true, `${locale} ${currency} positive: ${JSON.stringify(positive)}`);
    assert.equal(t.isNumericText(negative, locale), true, `${locale} ${currency} negative: ${JSON.stringify(negative)}`);
    assert.equal(t.isNumericText(withCode, locale), true, `${locale} ${currency} code: ${JSON.stringify(withCode)}`);
  }
});

test('isNumericText: a percent sign before the number, as tr-TR writes it, or after it', () => {
  for (const text of ['%20', '%12,5', '+%3,6', '-%1,2', '20%', '12,5 %']) assert.equal(t.isNumericText(text, 'tr-TR'), true, text);
  for (const value of [0.2, 0.125, -0.012]) {
    const text = new Intl.NumberFormat('tr-TR', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(value);
    assert.equal(t.isNumericText(text, 'tr-TR'), true, text);
  }
  for (const text of ['%', '+%', '%20 indirim']) assert.equal(t.isNumericText(text, 'tr-TR'), false, text);
});

test('isNumericText: IDs, codes, phone numbers, dates and text are not numbers', () => {
  for (const text of ['', '—', '0123', 'DH-1043', 'INV-2026-0187', '04/11/2026', '2026-11-04', '15:58', '0903 123 456', '+84903123456', 'THB', '฿', 'THB-1043', '+66810000000', '0123456789012', 'Paid', '1.250.000 ₫ (đã trả)', 'x'.repeat(33)]) {
    assert.equal(t.isNumericText(text), false, text);
  }
});

test('isNumericText: a bare integer of 4+ digits is a year or an ID, 5+ where the locale leaves 1000 ungrouped', () => {
  for (const text of ['2026', '1043', '100245']) assert.equal(t.isNumericText(text), false, text);
  assert.equal(t.isNumericText('1500', 'vi-VN'), false, 'vi-VN writes 1.500');
  assert.equal(t.isNumericText('1500', 'en-US'), false, 'en-US writes 1,500');
  assert.equal(t.isNumericText('1500', 'es-ES'), true, 'es-ES writes 1500');
  assert.equal(t.isNumericText('1500', 'pl'), true, 'pl writes 1500');
  assert.equal(t.isNumericText('12500', 'es-ES'), false, 'es-ES writes 12.500');
  assert.equal(t.isNumericText('1500', 'not a locale!'), false, 'an invalid lang counts as grouping');
  assert.equal(t.isNumericText('999'), true, 'three digits stay numeric');
});

test('looksLikePhone and looksLikeEmail', () => {
  for (const text of ['0903 123 456', '+84 903 123 456', '+84903123456', '+6581234567', '(028) 3822 1234', '024.3826.1234']) assert.equal(t.looksLikePhone(text), true, text);
  for (const text of ['05-11-2026', '125.000.000', '0312345678', '0312345678-001', '84903123456', '+12%', '+1043', '1.250.000 ₫']) assert.equal(t.looksLikePhone(text), false, text);
  for (const text of ['an.tran@minhphat.vn', 'billing+vn@example.co.uk']) assert.equal(t.looksLikeEmail(text), true, text);
  for (const text of ['an.tran@', '@minhphat.vn', 'an tran@minhphat.vn', 'minhphat.vn']) assert.equal(t.looksLikeEmail(text), false, text);
});

test('contactKind: a field for an email address or a phone number, not one that only mentions them', () => {
  for (const text of ['Email', 'E-mail *', 'Work email', 'Billing email address', 'Email (optional)', 'Email for invoices', 'customerEmail', 'email_address', 'user[email]', 'Địa chỉ email', 'Email người nhận']) assert.equal(t.contactKind(text), 'email', text);
  for (const text of ['Phone', 'Contact phone', 'Phone number', 'Mobile', 'Tel.', 'phoneNumber', 'tel-national', 'Số điện thoại', 'Điện thoại giao hàng', 'SĐT']) assert.equal(t.contactKind(text), 'tel', text);
  for (const text of ['Email subject', 'Email template name', 'Phone model', 'Mobile app version', 'emailSubject', 'Subject of the email', 'Email or phone', 'Username or email', 'Email / SĐT', 'Tiêu đề email', 'Dòng điện thoại', 'Email hoặc số điện thoại', 'Microphone', 'Automobile', 'Customer', '', undefined]) assert.equal(t.contactKind(text), null, text);
  assert.equal(t.contactKind('Email khách hàng', 'vi-VN'), 'email', 'Vietnamese names the thing first');
  assert.equal(t.contactKind('Email subject', 'vi-VN'), null, 'an English label on a Vietnamese page');
});

test('parseCssColor: hex, rgb() in both syntaxes, transparent; null for other syntaxes', () => {
  assert.deepEqual(t.parseCssColor('#fff'), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(t.parseCssColor('#1D4ED8'), { r: 29, g: 78, b: 216, a: 1 });
  assert.deepEqual(t.parseCssColor('#0000'), { r: 0, g: 0, b: 0, a: 0 });
  close(t.parseCssColor('#1d4ed880').a, 0.5);
  assert.deepEqual(t.parseCssColor('rgb(29, 78, 216)'), { r: 29, g: 78, b: 216, a: 1 });
  assert.deepEqual(t.parseCssColor('rgba(0, 0, 0, 0.5)'), { r: 0, g: 0, b: 0, a: 0.5 });
  assert.deepEqual(t.parseCssColor('rgb(0 0 0 / 25%)'), { r: 0, g: 0, b: 0, a: 0.25 });
  assert.deepEqual(t.parseCssColor('transparent'), { r: 0, g: 0, b: 0, a: 0 });
  for (const value of ['oklch(0.5 0.1 200)', 'color-mix(in srgb, red, blue)', '#12345', 'rgb(1, 2)', '']) assert.equal(t.parseCssColor(value), null, value);
});

test('colorAlpha reads the alpha of any syntax, 1 when there is none', () => {
  assert.equal(t.colorAlpha('rgba(0, 0, 0, 0.1)'), 0.1);
  assert.equal(t.colorAlpha('oklch(0.5 0.1 200 / 0.4)'), 0.4);
  assert.equal(t.colorAlpha('lab(50 10 10 / 30%)'), 0.3);
  assert.equal(t.colorAlpha('oklch(0.5 0.1 200)'), 1);
});

test('contrastRatio and blend', () => {
  const c = (hex) => t.parseCssColor(hex);
  close(t.contrastRatio(c('#000'), c('#fff')), 21);
  close(t.contrastRatio(c('#1d4ed8'), c('#1d4ed8')), 1);
  close(t.contrastRatio(c('#475569'), c('#fff')), 7.58);
  assert.ok(t.contrastRatio(c('#94a3b8'), c('#fff')) < 4.5, 'slate-400 never carries text');
  assert.ok(t.contrastRatio(c('#fff'), c('#1d4ed8')) >= 4.5, 'white on blue-700');
  const half = t.blend({ r: 0, g: 0, b: 0, a: 0.5 }, c('#fff'));
  assert.deepEqual(half, { r: 127.5, g: 127.5, b: 127.5, a: 1 });
  assert.deepEqual(t.blend({ r: 0, g: 0, b: 0, a: 0 }, { r: 0, g: 0, b: 0, a: 0 }), { r: 0, g: 0, b: 0, a: 0 });
});

test('shadows: drop shadows are soft; rings, inset and none are not', () => {
  const soft = 'rgba(0, 0, 0, 0.05) 0px 1px 2px 0px';
  assert.deepEqual(t.parseShadowLayers(soft), [{ inset: false, x: 0, y: 1, blur: 2, spread: 0, alpha: 0.05 }]);
  assert.equal(t.hasSoftShadow(soft), true);
  assert.equal(t.hasSoftShadow('rgb(29, 78, 216) 0px 0px 0px 2px'), false, 'focus ring');
  assert.equal(t.hasSoftShadow('rgba(0, 0, 0, 0.1) 0px 2px 4px 0px inset'), false, 'inset');
  assert.equal(t.hasSoftShadow('none'), false);
  assert.deepEqual(t.parseShadowLayers(''), []);
  const ringThenSoft = 'rgb(255, 255, 255) 0px 0px 0px 2px, rgba(0, 0, 0, 0.1) 0px 10px 15px -3px';
  assert.equal(t.parseShadowLayers(ringThenSoft).length, 2, 'commas inside rgba() do not split layers');
  assert.equal(t.firstSoftShadow(ringThenSoft), 'rgba(0, 0, 0, 0.1) 0px 10px 15px -3px');
});

test('gradients: hard stops (segmented bars, pie slices) are flat; blends are not', () => {
  const bar = 'linear-gradient(90deg, rgb(29, 78, 216) 0%, rgb(29, 78, 216) 40%, rgb(226, 232, 240) 40%, rgb(226, 232, 240) 100%)';
  assert.deepEqual(t.gradientStops(bar).map((s) => s.pos), ['0%', '40%', '40%', '100%']);
  assert.equal(t.isHardStopGradient(bar), true);
  assert.equal(t.isHardStopGradient('linear-gradient(90deg, rgb(29, 78, 216) 40%, rgb(226, 232, 240) 0px)'), true, 'a later stop at 0 snaps back');
  assert.equal(t.isHardStopGradient('conic-gradient(rgb(29, 78, 216) 0deg 120deg, rgb(15, 118, 110) 120deg 360deg)'), true, 'two-position stops');
  assert.equal(t.isHardStopGradient('linear-gradient(rgb(99, 102, 241), rgb(139, 92, 246))'), false, 'a blend');
  assert.equal(t.isHardStopGradient('linear-gradient(135deg, rgb(99, 102, 241) 0%, rgb(139, 92, 246) 100%)'), false);
  assert.equal(t.gradientStops('url(x.png)'), null);
});

test('median', () => {
  assert.equal(t.median([]), null);
  assert.equal(t.median([3, 1, 2]), 2);
  assert.equal(t.median([4, 1, 3, 2]), 2.5);
});

test('hasRangeOrTotal: range and total text in English and Vietnamese', () => {
  for (const text of ['1–25 of 128', '1-25 of 128', '1–25 of 1,284', '1–25 trên 1.284', '1–25 / 128', '1 – 25 of 50+', 'Showing 1 to 10 of 57 entries', 'Total 128 items', '128 results', 'Tổng 128', 'Tổng: 1 284', 'Hiển thị 1–10 trên 57', '1-10 of 128 items', 'Tổng số: 128', 'Tổng cộng 128', 'Total of 128', '1–25 của 128', '1–25 trong 128', 'Showing 25 of 128 orders', '25 of 128 customers', '25 trên 128 đơn hàng', '25 / 1.284 đơn hàng', '0 of 128 row(s) selected', 'Page 1 of 6 · 25 of 128 orders']) {
    assert.equal(t.hasRangeOrTotal(text), true, text);
  }
  for (const text of ['', 'Page 2', '25', 'Rows per page', 'Next', '2026', 'Page 1 of 12', 'Page 1 of 12 Next', 'Step 2 of 5', 'Step 2 of 5 Payment', '1 of 12\nNext', '1 of 12 Next', '1 of 12 pages', '1 of 12 Rows per page', 'Trang 1 / 12 Sau', 'Updated 04/11/2026 at 15:58']) assert.equal(t.hasRangeOrTotal(text), false, text);
  const start = performance.now();
  t.hasRangeOrTotal('a'.repeat(60000));
  assert.ok(performance.now() - start < 1000, 'one very long word does not slow it down');
});

test('isNextPageName: next-page controls', () => {
  for (const name of ['Next', 'Next page', 'Go to next page', 'Next Page', 'Sau', 'Trang sau', 'TRANG SAU', 'Tiếp', 'Tiếp theo', '›', '»', '→', 'Next ›', 'Next →', 'Next »', 'Sau ›', 'Tiếp »', '› ', 'Kế tiếp', 'Trang kế tiếp', 'Tới trang tiếp theo']) assert.equal(t.isNextPageName(name), true, name);
  for (const name of ['Next step', 'Continue', 'Save', 'Sau đó', 'Étape suivante', 'Aller à la page précédente', 'Aller à la page suivante du dossier', '']) assert.equal(t.isNextPageName(name), false, name);
});

test('isLoadMoreName: load-more controls', () => {
  for (const name of ['Load more', 'Show more', 'View more', 'Xem thêm', 'Xem Thêm', 'XEM THÊM', 'Tải thêm', 'Load more (10)', 'Load 20 more', 'Show 10 more', 'Xem thêm 10']) assert.equal(t.isLoadMoreName(name), true, name);
  for (const name of ['More filters', 'More actions', 'Load', 'Show more filters', 'View more details', 'See more activity', 'Show more columns', 'Afficher plus de filtres', '']) assert.equal(t.isLoadMoreName(name), false, name);
});

test('isPageSizeLabel: page-size labels and options', () => {
  for (const text of ['Rows per page', 'Rows per page:', '25 per page', 'Page size', 'Items per page', '10 / page', '10 / trang', 'Số dòng', 'Số dòng mỗi trang', 'Hiển thị', 'Mỗi trang']) assert.equal(t.isPageSizeLabel(text), true, text);
  for (const text of ['Status', 'All statuses', 'Owner', '']) assert.equal(t.isPageSizeLabel(text), false, text);
});

test('isPageSizeText: explicit page-size wording only', () => {
  for (const text of ['Rows per page:', '10 / page', '10 / trang', 'Số dòng mỗi trang', '25 per page', 'Page size']) assert.equal(t.isPageSizeText(text), true, text);
  for (const text of ['Hiển thị 1–10 trên 48', 'Hiển thị', '1–25 of 128', 'Status', '']) assert.equal(t.isPageSizeText(text), false, text);
});

// One pager per locale profile in references/locales/, as people write it there.
const PAGERS = {
  'de-DE': { total: ['1–25 von 128', '1 bis 25 von 128 Einträgen', '25 von 128 Bestellungen', 'Insgesamt 128'], position: ['Seite 1 von 12', 'Seite 1 von 12 Weiter', '1 von 12 Seiten'], next: ['Weiter', 'Nächste Seite', 'Nächste ›'], more: ['Mehr laden', 'Mehr anzeigen'], size: ['Zeilen pro Seite', '25 / Seite'] },
  'fr-FR': { total: ['1–25 sur 128', '1 à 25 sur 1 284', '25 sur 128 commandes', '128 résultats'], position: ['Page 1 sur 12', 'Page 1 sur 12 Suivant', '1 sur 12 pages'], next: ['Suivant', 'Page suivante', 'Suivante »', 'Aller à la page suivante'], more: ['Charger plus', 'Afficher plus (10)'], size: ['Lignes par page', '25 par page'] },
  'pt-BR': { total: ['1–25 de 128', '1 a 25 de 128 pedidos', '25 de 128 pedidos', 'Total de 128'], position: ['Página 1 de 12', 'Página 1 de 12 Próxima', '1 de 12 páginas'], next: ['Próxima', 'Próxima página', 'Seguinte'], more: ['Carregar mais', 'Ver mais'], size: ['Linhas por página', '25 / página'] },
  'tr-TR': { total: ['128 kayıttan 1–25', '1–25 / 128', 'Toplam 128'], position: ['Sayfa 1 / 12', '1 / 12 sayfa'], next: ['Sonraki', 'Sonraki sayfa ›'], more: ['Daha fazla göster', 'Daha fazla yükle'], size: ['Sayfa başına satır', '25 / sayfa'] },
  'zh-CN': { total: ['第 1–25 条，共 128 条', '共 1,284 条', '共128条记录'], position: ['第 1 页，共 12 页', '共 12 页', '每页 25 条'], next: ['下一页', '下一页 ›'], more: ['加载更多', '查看更多'], size: ['每页 25 条', '25 条/页', '每页行数'] },
  'ja-JP': { total: ['128件中 1–25件', '1〜25件 / 128件', '全128件'], position: ['1 / 12 ページ', '全12ページ'], next: ['次へ', '次のページ', '次へ ›'], more: ['もっと見る', 'さらに表示'], size: ['表示件数', '1ページあたり 25件', '25件/ページ'] },
  'ko-KR': { total: ['128건 중 1–25건', '1–25 / 128건', '총 128건'], position: ['1 / 12 페이지', '총 12페이지'], next: ['다음', '다음 페이지 ›'], more: ['더 보기', '더보기'], size: ['페이지당 25개', '25 / 페이지'] },
};
for (const [locale, words] of Object.entries(PAGERS)) {
  test(`the pager helpers read a ${locale} pager`, () => {
    for (const text of words.total) assert.equal(t.hasRangeOrTotal(text), true, text);
    for (const text of words.position) assert.equal(t.hasRangeOrTotal(text), false, text);
    for (const name of words.next) assert.equal(t.isNextPageName(name), true, name);
    for (const name of words.more) assert.equal(t.isLoadMoreName(name), true, name);
    for (const text of words.size) assert.equal(t.isPageSizeText(text) && t.isPageSizeLabel(text), true, text);
    for (const name of words.next) assert.equal(t.isLoadMoreName(name) || t.isPageSizeText(name), false, name);
  });
}
