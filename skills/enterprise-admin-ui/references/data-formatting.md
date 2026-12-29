# Data formatting

Read this when a screen shows numbers, money, percentages, dates, times, empty values or people's names, or when you set up the project's locale.

## Contents
- [Principles](#principles)
- [Numbers](#numbers)
- [Money](#money)
- [Percentages and changes](#percentages-and-changes)
- [Dates and times](#dates-and-times)
- [Time zones](#time-zones)
- [Relative time](#relative-time)
- [Empty and unknown values](#empty-and-unknown-values)
- [Text, names and search](#text-names-and-search)
- [vi-VN profile](#vi-vn-profile)
- [en-GB profile](#en-gb-profile)
- [de-DE profile](#de-de-profile)
- [zh-CN profile](#zh-cn-profile)
- [pt-BR profile](#pt-br-profile)
- [fr-FR profile](#fr-fr-profile)
- [ko-KR profile](#ko-kr-profile)
- [ja-JP profile](#ja-jp-profile)
- [en-IN profile](#en-in-profile)
- [tr-TR profile](#tr-tr-profile)
- [Code: formatters](#code-formatters)

Every output below was produced by running Node 24 (`Intl` and the formatters in [Code: formatters](#code-formatters)); U+00A0 is shown as a normal space.

## Principles

1. **The locale comes from the project.** `lib/locale.ts` exports `LOCALE` and `TIME_ZONE`, copied from the DESIGN.md `## Locale` section (see [Code: formatters](#code-formatters)). Components take `locale` and `timeZone` as required props and pages pass `LOCALE` and `TIME_ZONE`; no component reads the browser language or has a default locale. When the app lets each user pick a locale, replace the constants with the user's setting.
2. **Store raw values, format on display.** Numbers stay numbers, money is an amount plus an ISO currency code, instants are UTC ISO 8601 strings (`2026-11-04T08:58:00Z`) and calendar dates are `YYYY-MM-DD`. Sorting, filtering and exports work on the raw values [inferred].
3. **Format through `Intl`, from one module.** `lib/format.ts` holds every formatter. Components import from `@/lib/format`; they never call `new Intl.*` themselves or build separators, decimals or date parts by hand [Polaris, Fiori].
4. **Read what people type with the same locale.** `parseNumber` (in [Code: formatters](#code-formatters)) turns the text of a field into a number or into `null`. `parseFloat('1,000')` is 1 and `Number('1.250')` is 1.25: a wrong count or price is saved, and nobody sees an error.
5. **One value, one look.** A figure reads the same in the list, the detail page, the form, the KPI tile and the toast.
6. **Text carries the meaning.** Sign, direction and status are in the text; colour may add to them and is never the only signal [Carbon, NN/g].
7. **Compare with the formatter, not a typed string.** `Intl` puts a no-break space (U+00A0) before `₫`, which keeps the symbol on the number's line, and vi-VN uses a hyphen-minus (U+002D) as the minus sign. Tests compare against the formatter's output.

## Numbers

- `formatNumber(value, locale)` wraps `Intl.NumberFormat(locale)`. vi-VN prints `1.234,5` (decimal comma, thousands dot) and `1.284`.
- Numeric cells and their headers are right-aligned with `tabular-nums` [Polaris, Primer, Ant]. This holds in lists, related lists, line items and summary tables (see `tables.md`).
- The unit lives in the column header and the cells hold the number alone: "Qty (pcs)", "Weight (kg)", "Amount (VND)" [Polaris].
- A column keeps one number of decimals: `{ minimumFractionDigits: 2, maximumFractionDigits: 2 }` prints `12,50`, `3,00`, `0,25` [Polaris].
- Negative values: `Intl` puts the minus first, `-250.000` [Polaris]. The text keeps the meaning: a refund row reads "Refund -250.000 ₫" or has a Type column saying "Refund". Red text may be added; the sign and the word stay [Carbon, NN/g].
- Sizes and measures use `style: 'unit'`: `formatNumber(1.2, locale, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 })` prints `1,2 MB`.
- Identifiers are text: order numbers, phone numbers, tax codes, postal codes and bank accounts stay left-aligned strings [Fiori]. Through a number formatter, tax code `0312345678` becomes `312.345.678` and loses its leading zero.
- Counts inside sentences use the same formatter: "Select all 1.284 matching" in vi-VN.

## Money

- The currency comes from the record (the invoice's `currency` field), not from the UI language. The locale sets separators and symbol position; the currency sets the symbol and the decimals [Polaris, Fiori].
- `formatMoney(value, currency, locale, opts?)` lets `Intl` apply each currency's decimals: VND has 0, USD has 2. `opts` are merged into `{ style: 'currency', currency }`. `formatMoney(1250000.4, 'VND', 'vi-VN')` prints `1.250.000 ₫`.

  | Value | Currency | Locale | `formatMoney` output |
  |---|---|---|---|
  | 1250000 | VND | vi-VN | `1.250.000 ₫` |
  | 1250 | USD | en-US | `$1,250.00` |
  | 1250 | USD | vi-VN | `1.250,00 US$` |
  | 1250000 | VND | en-US | `₫1,250,000` |

- **One currency per table:** the header names it ("Total (VND)") and the cells hold the number alone, through `formatAmount(value, currency, locale)`. It takes the currency's decimals from `Intl` and prints no symbol: `1.250.000` for VND, `54,20` for USD.
- **Mixed currencies:** each cell carries its own currency, and totals add only like currencies. Each total shows its ISO code: `formatMoney(total, currency, locale, { currencyDisplay: 'code' })` prints `1.250.000 VND · 54,20 USD` (see `tables.md`, Totals row) [Polaris]. Without the option the same totals read `1.250.000 ₫ · 54,20 US$`.
- **Totals** are computed from raw amounts, in integer minor units or a decimal type, and formatted once at the end [inferred].
- **Full values by default** [Fiori]. Tables, forms, KPI tiles, tooltips and toasts show the full amount; exports carry the raw number.
- **KPI tiles show the full value:** `596.722.000 ₫`. When a value such as `12.450.000.000 ₫` does not fit, the tile drops one type size (`text-2xl` to `text-xl`) and still shows every digit, as `KpiTile` in `dashboards-charts.md` does [inferred].
- **Compact notation** (`notation: 'compact'`) is for chart axes only, whose label names the unit ("Revenue (VND)"). `formatNumber(value, locale, { notation: 'compact' })` prints `1,2 N`, `1,5 Tr` and `12 T` in vi-VN (see `dashboards-charts.md`).

## Percentages and changes

- `style: 'percent'` takes a ratio: `formatNumber(0.036, locale, { style: 'percent', maximumFractionDigits: 1 })` prints `3,6%`. Passing `3.6` prints `360%`.
- Changes use `signDisplay: 'exceptZero'`, so the formatter prints the sign: `+3,6%`, `-2,1%`, and `0%` with no sign. Count changes work the same way: `+12`, `-3`.
- Every change names its comparison period in words: "+3,6% vs yesterday", "-3 vs last week". A bare `+3,6%` does not say what it is compared with (Dashboard recipe in SKILL.md; `dashboards-charts.md`).
- The sign is in the text. An arrow icon (`ArrowUp`, `ArrowDown`, `aria-hidden="true"`) may sit before it, and colour may be added as well [Carbon, NN/g]. Whether up is good depends on the metric, so the delta text stays neutral; a status badge with text marks a crossed threshold (see `dashboards-charts.md`).
- A change in a rate is stated in points: on-time rate `95,2%`, "+0,8 pts vs last week" [inferred].
- A column, or a row of tiles, keeps the same decimals; percentages usually take `maximumFractionDigits: 1` [Polaris; the 1 is inferred].

## Dates and times

- Show absolute dates by default. For vi-VN, `formatDate` prints `04/11/2026` (dd/MM/yyyy) and `formatDateTime` prints `04/11/2026 15:58` (24-hour, `hourCycle: 'h23'`). Accounting and audit columns show absolute values only [inferred].
- `formatDateTime` formats the date and the time separately and joins them, because one vi-VN formatter with both parts prints `15:58 04/11/2026`, time first. `AuditStamp` in `permissions-audit.md` calls it.
- The locale sets order and separators. The same instant in Asia/Ho_Chi_Minh:

  | Locale | `formatDateTime` output |
  |---|---|
  | vi-VN | `04/11/2026 15:58` |
  | en-GB | `04/11/2026 15:58` |
  | de-DE | `04.11.2026 15:58` |
  | en-US | `11/04/2026 15:58` |

- Wrap the text in `<time dateTime="2026-11-04T08:58:00Z">`, so the machine value travels with it.
- Date and date-time cells use `tabular-nums`. Sort by the timestamp, never by the formatted text (see `tables.md`).
- A range shows both ends with an en dash: `04/11/2026 – 10/11/2026` (see `dashboards-charts.md`).

## Time zones

- Store instants in UTC and display them in the user's time zone; when the user has none, use the tenant's zone from DESIGN.md `## Locale` [inferred].
- Use IANA names (`Asia/Ho_Chi_Minh`), not fixed offsets. Asia/Ho_Chi_Minh is UTC+7 all year with no daylight saving: 15 January and 15 July both print `GMT+7`. Zones such as Europe/Berlin change offset during the year, and the IANA name follows that.
- The instant `2026-11-04T08:58:00Z` is `04/11/2026 15:58` in Asia/Ho_Chi_Minh and `04/11/2026 08:58` in UTC.
- When users or records span zones, show the zone: `formatDateTime(iso, locale, timeZone, true)` prints `04/11/2026 15:58 (GMT+7)`, and `04/11/2026 09:58 (GMT+1)` for a user in Europe/Berlin [inferred].
- Day boundaries follow the display zone. `2026-11-04T20:30:00Z` is `05/11/2026 03:30` in Asia/Ho_Chi_Minh, so "Today" filters, daily totals and chart buckets are computed in that zone, on the server too [inferred].
- Date-only values (due date, birth date, posting date) are calendar days, not instants. Store them as `2026-11-04` and keep them unshifted: `new Date('2026-11-04')` formatted for a user in America/Los_Angeles prints `03/11/2026`. `formatDate` recognises the `YYYY-MM-DD` form and formats it in UTC, so it prints `04/11/2026` in every zone.

## Relative time

- Use relative time only for events within about 7 days, and always together with the absolute value [inferred; Ant switches to absolute after 24 hours, Primer after 30 days].
- Format it with `formatRelative(iso, locale, timeZone, now)`, which wraps `Intl.RelativeTimeFormat(locale, { numeric: 'auto' })`, says "now" under a minute and then counts minutes, hours or days: vi-VN prints `bây giờ`, `2 phút trước`, `2 giờ trước`, `Hôm qua`, `3 ngày trước`. Days are calendar days in the project time zone, so "yesterday" is always the previous date; the table under [Code: formatters](#code-formatters) shows the edges.
- The absolute value is always visible text, and the relative value may follow it: "04/11/2026 15:58 · 2 giờ trước" (Record detail recipe in SKILL.md; `permissions-audit.md`). This holds everywhere a time appears: activity feeds, history tabs, "Last changed" stamps, notification lists and comment headers. Where space is tight, drop the relative part, never the absolute one [inferred].
- Wrap both in one `<time>` whose `dateTime` holds the ISO value: `<time dateTime={iso} className="tabular-nums">{formatDateTime(iso, locale, timeZone)} · {formatRelative(iso, locale, timeZone)}</time>`.
- Events older than about 7 days show the absolute value alone, and accounting and audit columns always do [inferred].
- Re-render relative text every minute so "2 phút trước" does not go stale [inferred].

## Empty and unknown values

Ant shows "--" and Fiori leaves amounts blank [Ant, Fiori]. This skill uses one mark for the whole app [inferred]:

| The value is | Show |
|---|---|
| Not set (null, empty string, never entered) | `—` from `formatEmpty()`, with the accessible name "Not set" |
| Zero | `0`, or `0 ₫` for money; zero is a real value |
| Not loaded because a request failed | The region's error state with Retry (see `feedback-states.md`). A count that could not load is hidden rather than shown as 0 [Primer] |
| Hidden from this role | The field is left out, or masked as in `permissions-audit.md` ("•••• 4821") |

- A value that is not set shows `—` in tables, detail fields, KPI tiles and read-only form fields. It never shows as "N/A", "null", "undefined", `0` or a blank cell.
- In a numeric column `—` stays right-aligned with the numbers.
- In a history field diff, a blank old or new value reads "(empty)", as `permissions-audit.md` specifies: "(empty) → 80.000.000 ₫".
- Formatters take a value that exists. The cell checks for `null` first and renders `EmptyValue`, saved as `components/empty-value.tsx` so every screen imports it from `@/components/empty-value`:

```tsx
// components/empty-value.tsx
import { formatEmpty } from '@/lib/format'

export function EmptyValue() {
  return (
    <>
      <span aria-hidden="true" className="text-muted-foreground">{formatEmpty()}</span>
      <span className="sr-only">Not set</span>
    </>
  )
}
```

```tsx
import { EmptyValue } from '@/components/empty-value'
import { formatAmount } from '@/lib/format'

// A cell in a single-currency column; the header says "Total (VND)".
export function AmountCell({ value, currency, locale }: { value: number | null; currency: string; locale: string }) {
  return (
    <td className="h-10 px-3 text-right tabular-nums">
      {value == null ? <EmptyValue /> : formatAmount(value, currency, locale)}
    </td>
  )
}
```

## Text, names and search

- **Wrap first.** Names, IDs and labels wrap rather than cut [Fiori]. Long free text (notes, addresses) may be truncated, and then the full text is in `title` or a tooltip (see `tables.md`, Truncation).
- **Room for other languages.** Translated text runs up to 50% longer than English, and short labels up to 300%; Vietnamese and German labels are typical cases. Size columns and buttons for the longest language [Polaris].
- **Whole sentences.** Write each message as one template with placeholders ("Delete role {name}? {count} users will lose these permissions.") so translators can reorder words; joining fragments breaks in other languages [Polaris].
- **Names.** Store a person's full name as written, family name first for Vietnamese ("Trần Minh Quân"), and let users choose the name order where it matters [Polaris].
- **Sorting.** Compare with the locale's collation: `a.localeCompare(b, locale)`, or one `Intl.Collator(locale)` reused for long lists. Code-point order puts Đ and accented capitals after Z:

  | Sort (vi-VN) | Result |
  |---|---|
  | `names.sort()` | Bùi An, Dương Minh, Nguyễn Lan, Ánh Dương, Đặng Thu Hà, Đỗ Hà |
  | `localeCompare(b, locale)` | Ánh Dương, Bùi An, Dương Minh, Đặng Thu Hà, Đỗ Hà, Nguyễn Lan |

- **Search ignores case and diacritics.** Fold both the query and the text with `foldVi` from `@/lib/format`: `normalize('NFD')`, strip the combining marks U+0300–U+036F, map `đ` to `d` and `Đ` to `D` (they do not decompose: NFD alone turns `Đức` into `Đuc`), then lower-case. "duc" then finds "Nguyễn Văn Đức", and "đức" finds "Nguyen Van Duc". `filters-search.md` and `bulk-import-export.md` call the same `foldVi`; no other file defines a folding function. The server folds the same way (PostgreSQL `unaccent` plus `lower`) [inferred].

```ts
import { foldVi } from '@/lib/format'

// "duc" finds "Nguyễn Văn Đức"; "ĐÀ NẴNG" folds to "da nang".
export const matches = (text: string, query: string) => foldVi(text).includes(foldVi(query.trim()))
```

- **Line height.** Vietnamese stacks marks above and below letters (Ễ, Ộ), so text keeps a line-height of at least 1.4. `text-sm` is 14/20 (1.43) [Fluent, Atlassian]. Tailwind's `text-xs` is 12/16 (1.33); 12px Vietnamese text inside `truncate` or a fixed height gets `leading-5` so its marks are not clipped [inferred].
- **Font coverage.** The system UI stack covers Vietnamese. A web font needs its `vietnamese` subset (`next/font/google`: `subsets: ['latin', 'vietnamese']`); without it the browser falls back glyph by glyph and mixes typefaces inside one word [inferred].

## vi-VN profile

The defaults for a Vietnamese project. DESIGN.md `## Locale` records them.

| Item | Value |
|---|---|
| Locale | `vi-VN`; `<html lang="vi">`; `LOCALE = 'vi-VN'` in `lib/locale.ts` |
| Numbers | Decimal comma, thousands dot: `1.234,5` |
| Money | VND, 0 decimals, symbol after the number: `1.250.000 ₫`; `1.250.000` in a "Total (VND)" column |
| Percent and change | `95,2%`; `+3,6% vs yesterday` |
| Compact (chart axes only) | `1,2 N`, `1,5 Tr`, `12 T` |
| Date | `04/11/2026` (dd/MM/yyyy) |
| Date-time | `04/11/2026 15:58` (24-hour) |
| Time zone | `Asia/Ho_Chi_Minh`, UTC+7, no daylight saving; `TIME_ZONE` in `lib/locale.ts` |
| Relative time | After the absolute value: `04/11/2026 15:58 · 2 giờ trước`, `Hôm qua` |
| Phone | `0903 123 456` (mobile, 4-3-3 groups), left-aligned text; store `+84903123456` [inferred] |
| Tax code (MST) | 10 digits (`0312345678`), or 13 for a branch, written `0312345678-001`; validate with `/^\d{10}(-\d{3})?$/` |
| Sorting | `a.localeCompare(b, 'vi')` |
| Search | `foldVi`: case- and diacritic-insensitive; `đ` matches `d` |

## en-GB profile

The defaults for a British English project. The examples in this profile were checked with Node.js v24.22.1 (`Intl`) on 2026-12-09. The date and time in the `formatDateTime` column are formatted separately and joined with a space, as in the shared helper above; a single combined `Intl.DateTimeFormat` with `dateStyle` and `timeStyle` inserts a comma.

| Item | Value |
|---|---|
| Locale | `en-GB`; `<html lang="en-GB">`; `LOCALE = 'en-GB'` in `lib/locale.ts` |
| Numbers | Decimal point, thousands comma: `1,234.5` |
| Money | GBP, 2 decimals, symbol before the amount: `£1,250.40` |
| Percent and change | `3.6%`; `+3.6% vs yesterday` |
| Compact (chart axes only) | `1.2k`, `1.5m`, `12bn` with CLDR 48 data; a Node.js build with CLDR 47 (Node 24.12) prints `1.2K`, `1.5M`, `12B`. Tests compare against the formatter's output |
| Date | `15/06/2026` (dd/MM/yyyy) |
| Date-time | `15/06/2026 15:30` (24-hour, `Europe/London`); combined `Intl` output: `15/06/2026, 15:30` |
| Time zone | `Europe/London`; `GMT` in winter and `BST` in summer when `timeZoneName: 'short'` is used |
| Relative time | `yesterday`, `2 days ago`, `in 2 hours` |
| Phone | `020 7946 0123` (fictional London number from Ofcom's reserved drama range `020 7946 0000`–`020 7946 0999`; store phone values as text, preferably E.164) ([Ofcom](https://www.ofcom.org.uk/phones-and-broadband/phone-numbers/numbers-for-drama)) |
| VAT registration | 9-digit UK VAT registration number; keep it as text and store the `GB` country prefix separately when present ([GOV.UK](https://www.gov.uk/register-for-vat/how-register-for-vat?lang=en)) |
| Sorting | `a.localeCompare(b, 'en-GB')`, or one `Intl.Collator('en-GB')` reused for long lists |
| Search | Case- and accent-insensitive: `resume` finds `résumé`, and `cafe` finds `café`; preserve the original stored name |

For accent-insensitive substring search, normalise both sides rather than using a locale-specific hand-written character map:

```ts
const foldEn = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('en-GB')

export const matches = (text: string, query: string) =>
  foldEn(text).includes(foldEn(query.trim()))
```

`Intl.Collator('en-GB', { usage: 'search', sensitivity: 'base' })` also compares `resume` and `résumé` as equivalent. Accent folding does not transliterate every language-specific letter (for example, `ß` is not automatically `ss`); add such equivalences only if the product's search requirements call for them.

## de-DE profile

For a German project. The formatting and collation examples were checked with Node.js v24.22.3 (`Intl`, ICU 78.3, CLDR 48.0). As above, a no-break space in an output is shown as a normal space. The phone and VAT rows describe how to store identifiers, not `Intl` output.

| Item | Value |
|---|---|
| Locale | `de-DE`; `<html lang="de-DE">`; `LOCALE = 'de-DE'` in `lib/locale.ts` |
| Numbers | Decimal comma, thousands dot: `1.234,5` |
| Money | EUR, 2 decimals, symbol after the amount: `1.250,40 €` |
| Percent and change | `3,6 %`; `+3,6 %` with `signDisplay: 'exceptZero'`; name the comparison period, as in “+3,6 % gegenüber gestern” |
| Compact (chart axes only) | `12.000`, `1,5 Mio.`, `120 Mio.` with `notation: 'compact'`; keep the formatter's full thousands label rather than inserting a `k`. If space is tight, use fewer ticks |
| Date | `15.06.2026` (dd.MM.yyyy) |
| Date-time | `15.06.2026 15:30` for `2026-06-15T13:30:00Z`, using the shared helper (24-hour, `Europe/Berlin`) |
| Time zone | `Europe/Berlin`; `timeZoneName: 'short'` gives `MEZ` in winter and `MESZ` in summer |
| Relative time | `gestern`, `vorgestern`, `in 2 Stunden` |
| Phone | Fictional Berlin example: `030 23125 000` nationally or `+49 30 23125 000` internationally. Keep as text, preferably E.164 (without spaces) for storage ([Bundesnetzagentur](https://bundesnetzagentur.de/DE/Fachthemen/Telekommunikation/Nummerierung/DramaNumbers/artikel.html)) |
| VAT registration | German VAT ID (USt-IdNr.): `DE` plus nine digits. Keep it as text rather than applying numeric separators ([European Commission](https://taxation-customs.ec.europa.eu/taxation/vat/vat-directive/vat-identification-numbers_en)) |
| Sorting | Default `Intl.Collator('de-DE')` puts `Muller` before `Müller`. For a people directory that wants phonebook ordering, use `Intl.Collator('de-DE-u-co-phonebk')`: `Mueller`, `Müller`, `Muller` |
| Search | Basic accent folding gives `ä` → `a`, not `ae`, and leaves `ß` unchanged. For name lookup, match the basic folded form as well as the German variants `ä/ae`, `ö/oe`, `ü/ue` and `ß/ss`. Apply the same comparison rules on both sides and keep the original text for display |

Sorting and search are separate choices. For whole-value comparisons, `Intl.Collator('de-DE', { usage: 'search', sensitivity: 'base' })` compares `Müller` with `Mueller` and `Straße` with `Strasse` as equal in the checked runtime. It is not a substring matcher; a substring search should check its folded forms separately.

## zh-CN profile

For a mainland Chinese project, set the locale to `zh-CN` and the tenant time zone to `Asia/Shanghai`. These examples use Node.js v24.15.0 with CLDR 48.0.

| Item | Value |
|---|---|
| Locale | `<html lang="zh-CN">` and `LOCALE = 'zh-CN'` in `lib/locale.ts` |
| Numbers | `1,234.5` |
| Money | CNY with two decimals, e.g. `¥1,250.40`. On printed invoices and receipts, show the total in uppercase Chinese numerals (大写金额) alongside the numeric amount. |
| Percent and change | `3.6%`; use `signDisplay: 'exceptZero'` for a change such as `+3.6%`, so no change shows `0%`, not `+0%`. Label the comparison period, e.g. 较昨日. |
| Compact (chart axes only) | `1.2万` for 12,000, `150万` for 1,500,000 and `1.2亿` for 120,000,000. Use the full value in the tooltip. |
| Date | `2026/06/15` with numeric year and two-digit month and day. This profile uses the locale formatter's separators for display, so no custom formatter is needed. A product that already shows ISO dates can keep `2026-06-15`. Store a calendar date as `2026-06-15`. |
| Date-time | `2026/06/15 14:30` in Shanghai for `2026-06-15T06:30:00Z`, joining the date and 24-hour time as in the shared formatter. |
| Time zone | `Asia/Shanghai`; `timeZoneName: 'shortOffset'` gives `GMT+8` for the example instant. |
| Relative time | `昨天`, `前天`, `2小时后` with `numeric: 'auto'`. Keep the absolute time visible. |
| Phone | Store as text, preferably in E.164 form with the mainland country code `+86`. Preserve leading zeros in national landline area codes when displaying the domestic form. |
| Unified social credit code (统一社会信用代码) | Store and display the 18-character identifier as text, preserving letters and leading zeros. |
| Sorting | Reuse `new Intl.Collator('zh-u-co-pinyin').compare` to sort names: 陈杰, 李娜, 王芳, 张伟. |
| Search | Match Chinese text directly. If users need `zhang` to find `张伟`, index a pinyin alias alongside the original name with a transliteration library. Allow a verified spelling for names with multiple pronunciations. |

## pt-BR profile

Use `pt-BR` for a Brazilian Portuguese project and record the tenant's time zone in `DESIGN.md`. These examples use `America/Sao_Paulo` and were checked with Node.js v24.14.0 and CLDR 48.0.

| Item | Value |
|---|---|
| Locale | `<html lang="pt-BR">` and `LOCALE = 'pt-BR'` in `lib/locale.ts` |
| Numbers | `1.234,5` with a thousands dot and decimal comma. |
| Money | BRL, two decimal places, `R$ 1.250,40`. Keep the U+00A0 no-break space after `R$` from the formatter. |
| Percent and change | `3,6%` or `+3,6%` with `signDisplay: 'exceptZero'`. Name the comparison period, for example “+3,6% em relação a ontem”. |
| Compact (chart axes only) | `12 mil`, `1,5 mi` and `120 mi` with `notation: 'compact'`. Show the full amount in the tooltip. |
| Date | `15/06/2026` with a two-digit day and month. Store a date-only value as `2026-06-15`. |
| Date-time | `15/06/2026 10:05` for `2026-06-15T13:05:00Z` in São Paulo. Join the separate date and `h23` time formatters. |
| Time zone | `America/Sao_Paulo` gives `BRT` with `timeZoneName: 'short'` for both January and June in the checked runtime. The shared helper uses `shortOffset` and displays `GMT-3`. Use the tenant's IANA zone for other parts of Brazil. |
| Relative time | `ontem`, `anteontem` and `em 2 horas` with `numeric: 'auto'`. Keep the absolute time visible. |
| Phone | Store as text, preferably E.164 with country code `+55`. Use the domestic area code when displaying a national phone number. |
| CPF and CNPJ | Store and show both as text to preserve leading zeros and letters. Display CPF as `000.000.000-00` and group the 14 CNPJ positions as `00.000.000/0000-00`. Accept existing numeric CNPJs and alphanumeric CNPJs issued under the July 2026 rollout. [Receita Federal](https://www.gov.br/receitafederal/pt-br/acesso-a-informacao/acoes-e-programas/programas-e-atividades/cnpj-alfanumerico) |
| Sorting | Reuse `Intl.Collator('pt-BR')` for name ordering. |
| Search | Apply the shared accent folding to both sides. It turns `São João Conceição` into `sao joao conceicao` and supports accent-insensitive substring search. Keep the original spelling for display. |

## fr-FR profile

Use `fr-FR` for a French project and record the tenant's time zone in `DESIGN.md`. These examples use `Europe/Paris` and were checked with Node.js v24.14.0 and CLDR 48.0.

| Item | Value |
|---|---|
| Locale | `<html lang="fr-FR">` and `LOCALE = 'fr-FR'` in `lib/locale.ts` |
| Numbers | `1 234,5` uses a decimal comma and U+202F (narrow no-break space) for grouping. |
| Money | EUR, two decimal places, `1 250,40 €`. The grouping separator is U+202F and the separator before `€` is U+00A0. |
| Percent and change | `3,6 %` or `+3,6 %` with `signDisplay: 'exceptZero'`. Preserve the U+00A0 before `%` and name the comparison period, for example “+3,6 % par rapport à hier”. |
| Compact (chart axes only) | `12 k`, `1,5 M` and `120 M` with `notation: 'compact'`. Show the full amount in the tooltip. |
| Date | `15/06/2026` with a two-digit day and month. Store calendar days as ISO dates. |
| Date-time | `15/06/2026 15:05` for `2026-06-15T13:05:00Z`, joining separate date and `h23` formatters. |
| Time zone | `Europe/Paris` gives `UTC+1` in January and `UTC+2` in June with `timeZoneName: 'short'` in the checked runtime. |
| Relative time | `hier`, `avant-hier` and `dans 2 heures` with `numeric: 'auto'`. Keep the absolute time visible. |
| Phone | Store as text, preferably E.164 with country code `+33`. Include the leading `0` when displaying a national number in its domestic form. |
| SIREN, SIRET and VAT | Keep identifiers as text. SIREN has nine digits and SIRET has fourteen. The French intra-EU VAT number uses `FR`, a two-character check key and the SIREN. [Entreprendre Service Public](https://entreprendre.service-public.gouv.fr/vosdroits/F31190) and [DGFiP](https://bofip.impots.gouv.fr/bofip/5980-PGP.html/identifiant=BOI-TVA-DECLA-20-20-20-20-20120912). |
| Sorting | Reuse `Intl.Collator('fr-FR')` for names and text. |
| Search | For whole-value lookups, `Intl.Collator('fr', { usage: 'search', sensitivity: 'base' })` compares `oeuvre` and `œuvre` as equal. For substring search, fold `œ` to `oe` in addition to the shared accent folding, and apply both rules to the query and the search index. Render the original text. |

String comparisons should preserve each separator that `Intl` produced. A regular keyboard space, U+202F and U+00A0 are three different characters.

## ko-KR profile

Set `locale: ko-KR` and `time zone: Asia/Seoul` in DESIGN.md. The examples use `Intl` in Node.js 24.14.0 (CLDR 48).

| Item | Value |
|---|---|
| Locale | `<html lang="ko-KR">` and `LOCALE = 'ko-KR'` in `lib/locale.ts` |
| Numbers | `1,234.5`; let the formatter group digits. Right-align numeric columns. |
| Money | `₩1,250` for 1,250 won. Use `currency: 'KRW'` for whole won with zero fraction digits. |
| Percent and change | Format the fraction `0.036` with `style: 'percent'`, one fraction digit and `signDisplay: 'exceptZero'` to get `+3.6%` for a positive change. |
| Compact (chart axes only) | `1.2만` for 12,000, `150만` for 1,500,000 and `1.2억` for 120,000,000. Show the full value in tooltips. |
| Date | Keep the locale's `2026. 06. 15.` with spaces and a final period. Use a numeric year and two-digit month and day. Store the calendar date as `2026-06-15`. |
| Date-time | Set `hourCycle: 'h23'` for the 24-hour operations clock. Join the date and time as in the shared formatter to show `2026. 06. 15. 22:05` for `2026-06-15T13:05:00Z`. The default uses a 12-hour clock. Its day-period marker depends on the runtime's locale data, for example `오후 10:05` with CLDR 47 and 48. |
| Time zone | `Asia/Seoul`. With `timeZoneName: 'short'`, the example time is `22:05 GMT+9`. Use the same zone for date boundaries and time display. |
| Relative time | `어제`, `그저께` and `2시간 후` with `numeric: 'auto'`. Keep the absolute time visible in records. |
| Phone | Store as text, preferably in E.164 with country code `+82`. Keep the trunk zero when rendering a domestic number, such as one beginning with `02` or `010`. |
| Business registration number (사업자등록번호) | Store as text and display all ten digits in groups of three, two and five, as in `000-00-00000`. [Korean National Tax Service](https://www.nts.go.kr/nts/na/ntt/selectNttInfo.do?mi=2448&nttSn=1386) |
| Sorting | Reuse `new Intl.Collator('ko-KR').compare` for Korean names. |
| Search | Use NFC for both the query and the Korean search index so composed Hangul syllables match. The shared NFD accent fold decomposes each Hangul syllable into jamo. For names, support initial-consonant queries by indexing an extra key so `ㄱㅁㅈ` finds `김민준`. Keep the full name searchable and display it as entered. |

## ja-JP profile

Set `locale: ja-JP` and `time zone: Asia/Tokyo` in DESIGN.md. The examples use `Intl` in Node.js 24.14.0 (CLDR 48).

| Item | Value |
|---|---|
| Locale | `<html lang="ja-JP">` and `LOCALE = 'ja-JP'` in `lib/locale.ts` |
| Numbers | `1,234.5`; let the formatter group digits. Right-align numeric columns. |
| Money | `￥1,250` for 1,250 yen, including the full-width yen sign. Use `currency: 'JPY'` for zero fraction digits. |
| Percent and change | Format the fraction `0.036` with `style: 'percent'`, one fraction digit and `signDisplay: 'exceptZero'` to show `+3.6%` for a positive change. |
| Compact (chart axes only) | `1.2万` for 12,000, `150万` for 1,500,000 and `1.2億` for 120,000,000. Show the full value in the tooltip. |
| Date | Show `2026/06/15` with a numeric year and two-digit month and day. Choose the Japanese calendar for displays that need to match era-based forms. The same day formats as `R8/06/15` with `ja-JP-u-ca-japanese` using those options. Record that display choice in DESIGN.md and store the calendar date as `2026-06-15`. |
| Date-time | `2026/06/15 22:05` in Tokyo for `2026-06-15T13:05:00Z`. Join the date and 24-hour time (`hourCycle: 'h23'`) as in the shared formatter. |
| Time zone | `Asia/Tokyo`. With `timeZoneName: 'shortOffset'`, the example time is `22:05 GMT+9`. |
| Relative time | `昨日`, `一昨日` and `2 時間後` with `numeric: 'auto'`. Keep the absolute time visible in records. |
| Phone | Store as text, preferably in E.164 with country code `+81`. Keep the leading zero when rendering a domestic number, such as one beginning with `03` or `090`. |
| Qualified Invoice System registration number (適格請求書発行事業者の登録番号) | Store and display the uppercase `T` and all 13 digits as text. [Japan National Tax Agency](https://www.invoice-kohyo.nta.go.jp/about-toroku/) |
| Sorting | Reuse `new Intl.Collator('ja-JP').compare`. For a directory ordered by reading, sort on the stored kana reading when one is available. |
| Search | Normalize the query and search keys with `normalize('NFKC')` so `ＡＢＣ１２３` matches `ABC123` and `ｶﾀｶﾅ` matches `カタカナ`. For whole-value matches, `Intl.Collator('ja-JP', { usage: 'search', sensitivity: 'base' })` treats `かな` and `カナ` as equal. If kana-insensitive substring search is required, fold hiragana and katakana to a common script in the index and query. Keep the original spelling for display. |

## en-IN profile

Set `locale: en-IN` and `time zone: Asia/Kolkata` in DESIGN.md. The examples use `Intl` in Node.js 24.12; other runtimes may differ in symbols and spacing.

| Item | Value |
|---|---|
| Locale | `<html lang="en-IN">` and `LOCALE = 'en-IN'` in `lib/locale.ts` |
| Numbers | `12,34,567.5` for 1234567.5: the first group has three digits, then groups of two (the lakh/crore system), with a decimal point. Let `Intl.NumberFormat('en-IN')` group the digits; never hand-format with western groups of three. Right-align numeric columns. |
| Money | INR, two decimal places, `₹12,34,567.50` for 1234567.5. Keep the rupee sign attached as `Intl` outputs it. |
| Percent and change | `3.6%` for the fraction 0.036, or `+3.6%` with `signDisplay: 'exceptZero'`; the `%` sign follows the number with no space. |
| Compact (chart axes only) | `12K` for 12,000, `12L` for 1,200,000 and `12Cr` for 120,000,000, or `12.3L` and `12.3Cr` with `maximumFractionDigits: 1` (L = lakh, 100,000; Cr = crore, 10,000,000). Spell out "lakh" or "crore" in the axis title, and show the full grouped value in tooltips, tables and record details. |
| Date | `15 Jun 2026` with `dateStyle: 'medium'`; `dateStyle: 'short'` gives the day-first `15/06/26`. Prefer the medium form in tables so the day and month cannot be swapped. Store calendar dates as `2026-06-15`. |
| Date-time | `15 Jun 2026, 18:35` in Kolkata for `2026-06-15T13:05:00Z`. Set `hourCycle: 'h23'` for the 24-hour operations clock, as in the shared formatter. |
| Financial year | The financial year runs from 1 April to 31 March: label the period starting 1 April 2026 `FY 2026-27`. Report period pickers should offer financial years and quarters on that April–March cycle, show the exact start and end dates next to the `FY` label, and never derive the label from the calendar year alone. |
| Time zone | `Asia/Kolkata` stays on UTC+05:30 all year (no DST). With `timeZoneName: 'short'`, the example time is `18:35 IST`. |
| Relative time | `yesterday` and `in 2 hours` with `numeric: 'auto'`. Keep the absolute time visible in record details. |
| Phone | Store as text, preferably in E.164 with country code `+91` followed by the 10-digit mobile number. Display mobile numbers as two groups of five digits, for example `+91 98765 43210`; use a fictional number in examples and screenshots. |
| GSTIN | Store and display as text in capitals, never as a number: 15 characters made up of a 2-digit state code, the 10-character PAN, an entity number, `Z`, and a check character. |
| PIN code | Postal codes belong in this profile because address forms, delivery and service-area checks, and address sorting in admin screens all key off them. A PIN code is 6 digits and never starts with `0`; store and display it as text with no spaces so it is never treated as a quantity. |
| Case | English case mapping has no locale-specific dotted/dotless-I rule: pass `'en-IN'` anyway when changing case, and keep stored names and identifiers such as GSTINs in their original capitals. |
| Sorting | Reuse `new Intl.Collator('en-IN').compare` for names and text. |
| Search | Normalize the query and search keys with `normalize('NFKC')` and fold case and diacritics so `cafe` matches `café`. Keep the original spelling for display. |

With `hi-IN`, the same compact amounts come out as `12 लाख` and `12 क॰` instead of `12L` and `12Cr`. On Hindi admin screens, use the `hi-IN` formatter output as it stands rather than mixing the English `L`/`Cr` abbreviations into Hindi labels; the digit grouping, `₹` amounts, `Asia/Kolkata` times, and April–March financial year stay the same.

## tr-TR profile

Set `locale: tr-TR` and `time zone: Europe/Istanbul` in DESIGN.md. The examples use `Intl` in Node.js v26.13.1.

| Item | Value |
|---|---|
| Locale | `<html lang="tr-TR">` and `LOCALE = 'tr-TR'` in `lib/locale.ts` |
| Numbers | `1.234.567,5` with a thousands dot and decimal comma. Right-align numeric columns. |
| Money | TRY, two decimal places, `₺1.234.567,50`. Keep the currency symbol attached as `Intl` outputs it. |
| Percent and change | `%3,6` or `+%3,6` with `signDisplay: 'exceptZero'` (the `%` sign precedes the number in `tr-TR`). Name the comparison period, for example "+%3,6 düne göre". |
| Compact (chart axes only) | `12 B` for 12,000, `1,2 Mn` for 1,200,000 and `120 Mn` for 120,000,000 with `notation: 'compact'` (keep the U+00A0 space from `Intl`). Show the full amount in the tooltip. |
| Date | `15.06.2026` with a two-digit day and month separated by dots. Store calendar dates as `2026-06-15`. |
| Date-time | `15.06.2026 18:05` in Istanbul for `2026-06-15T15:05:00Z`. Join the separate date and 24-hour (`h23`) time formatters. |
| Time zone | `Europe/Istanbul` stays on UTC+3 all year (no DST). With `timeZoneName: 'short'`, the example time is `18:05 GMT+3`. |
| Relative time | `dün`, `evvelsi gün` and `2 saat sonra` with `numeric: 'auto'`. Keep the absolute time visible in records. |
| Phone | Store as text, preferably in E.164 with country code `+90`. Keep the leading `0` when rendering a domestic number. |
| VKN and TCKN | Store and display both as text so leading zeros are never stripped: the tax number (VKN) is 10 digits for companies, and the national ID number (TCKN) is 11 digits for individuals. |
| Case | Always pass the locale when changing case: `'İSTANBUL IŞIK'.toLowerCase()` produces `i̇stanbul işik` (a stray combining dot above `i`, and `i` where dotless `ı` belongs), while `'İSTANBUL IŞIK'.toLocaleLowerCase('tr')` gives `istanbul ışık`. Use `toLocaleLowerCase('tr')` and `toLocaleUpperCase('tr')` for search keys, filters, sort keys and uppercase labels, and rely on `<html lang="tr-TR">` when CSS `text-transform: uppercase` is used. |
| Sorting | Reuse `new Intl.Collator('tr').compare` for names and text; it orders Turkish letters as `cam çay ılık iğne ova öz sarı şeker un üzüm`. |
| Search | The shared NFD accent fold turns `Işık` into `isık`, and `new Intl.Collator('tr', { sensitivity: 'base' })` still treats `ışık` and `isik` as distinct words (`compare` returns `-1`). Lowercase with `toLocaleLowerCase('tr')` first; if users on non-Turkish keyboards type ASCII queries like `isik`, also fold `ı` → `i` (alongside `ç/ğ/ö/ş/ü` via NFD) on both the query and the search index, while keeping the original spelling for display. |

## Code: formatters

Two small modules. `lib/locale.ts` holds the project's locale, copied from DESIGN.md `## Locale`:

```ts
// lib/locale.ts: pages import these and pass them to components as `locale` and `timeZone` props.
export const LOCALE = 'vi-VN'
export const TIME_ZONE = 'Asia/Ho_Chi_Minh'
```

`lib/format.ts` holds every formatter, so screens import from `@/lib/format`. The `Intl` objects are cached per locale and options, so calling a formatter in every table cell stays cheap.

```ts
// lib/format.ts: every number, amount, date and search fold on screen goes through these.
const cache = new Map<string, unknown>()
function memo<T>(kind: string, locale: string, opts: object, make: () => T): T {
  const key = `${kind}|${locale}|${JSON.stringify(opts)}`
  if (!cache.has(key)) cache.set(key, make())
  return cache.get(key) as T
}
const nf = (locale: string, opts: Intl.NumberFormatOptions = {}) => memo('n', locale, opts, () => new Intl.NumberFormat(locale, opts))
const df = (locale: string, opts: Intl.DateTimeFormatOptions) => memo('d', locale, opts, () => new Intl.DateTimeFormat(locale, opts))
const rtf = (locale: string) => memo('r', locale, {}, () => new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }))

const DATE: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' }
const TIME: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

export function formatNumber(value: number, locale: string, opts?: Intl.NumberFormatOptions) {
  return nf(locale, opts).format(value)
}

// Reads a number the way people type it in this locale: "1,250.5" is 1250.5 in en-US. Anything else, or more decimals than
// the field takes, is null, so the field can say what is wrong.
export function parseNumber(text: string, locale: string, decimals = 0): number | null {
  const plain = (s: string) => s.trim().replace(/\s/g, ' ').replace(/’/g, "'").replace(/\u2212/g, '-') // as typed: plain spaces, quotes and hyphens
  const decimal = nf(locale).formatToParts(1.5).find((p) => p.type === 'decimal')!.value
  const [whole, fraction = '', extra] = plain(text).split(decimal)
  const digits = whole.replace(/[^\d-]/g, '')
  const grouped = plain(nf(locale, { useGrouping: true }).format(Number(digits)))
  const valid = (whole === digits || whole === grouped) && /^-?\d*$/.test(digits) && /^\d*$/.test(fraction) && /\d/.test(digits + fraction)
  return valid && extra === undefined && fraction.length <= decimals ? Number(`${digits}.${fraction}`) : null
}

// Currency comes from the record; Intl applies its decimals (VND 0, USD 2). opts: e.g. { currencyDisplay: 'code' }.
export function formatMoney(value: number, currency: string, locale: string, opts?: Intl.NumberFormatOptions) {
  return nf(locale, { style: 'currency', currency, ...opts }).format(value)
}

// A single-currency column whose header names the currency ("Total (VND)"): its decimals, no symbol.
export function formatAmount(value: number, currency: string, locale: string) {
  const d = nf(locale, { style: 'currency', currency }).resolvedOptions().maximumFractionDigits
  return nf(locale, { minimumFractionDigits: d, maximumFractionDigits: d }).format(value)
}

// "2026-11-04" is a calendar day (due date): format it in UTC so no zone moves it.
export function formatDate(iso: string, locale: string, timeZone: string) {
  const zone = DATE_ONLY.test(iso) ? 'UTC' : timeZone
  return df(locale, { ...DATE, timeZone: zone }).format(new Date(iso))
}

// Date and time are formatted apart and joined: one vi-VN formatter puts the time first.
export function formatDateTime(iso: string, locale: string, timeZone: string, showZone = false) {
  const d = new Date(iso)
  const text = `${df(locale, { ...DATE, timeZone }).format(d)} ${df(locale, { ...TIME, timeZone }).format(d)}`
  if (!showZone) return text
  const parts = df(locale, { timeZone, timeZoneName: 'shortOffset' }).formatToParts(d)
  return `${text} (${parts.find((p) => p.type === 'timeZoneName')?.value})`
}

// Follows the absolute value, never replaces it: "04/11/2026 15:58 · 2 giờ trước". It rounds before it picks the unit, so 3,599
// seconds are an hour, not 60 minutes. After that it counts calendar days in `timeZone`, as it does for a date without a time.
export function formatRelative(iso: string, locale: string, timeZone: string, now = new Date()) {
  const ms = new Date(iso).getTime() - now.getTime()
  const count = (size: number) => Math.sign(ms) * Math.round(Math.abs(ms) / size) // the past and the future round alike
  const say = (n: number, unit: Intl.RelativeTimeFormatUnit) => rtf(locale).format(n, unit)
  if (!DATE_ONLY.test(iso)) {
    if (Math.abs(ms) < 60000) return say(0, 'second')
    if (Math.abs(count(60000)) < 60) return say(count(60000), 'minute')
    if (Math.abs(count(3600000)) < 24) return say(count(3600000), 'hour')
  }
  const day = (d: Date) => df('sv', { ...DATE, timeZone }).format(d) // 'sv' writes 2026-11-04
  return say((Date.parse(DATE_ONLY.test(iso) ? iso : day(new Date(iso))) - Date.parse(day(now))) / 86400000, 'day')
}

// The one empty mark; render it through EmptyValue so it has the accessible name "Not set".
export const formatEmpty = () => '—'

// Search folding, used by every file that matches text: "Nguyễn Văn Đức" → "nguyen van duc".
export const foldVi = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
```

What `formatRelative` prints close to an hour, a day and midnight. With `now` at `2026-11-06T01:00:00+07:00` and the time zone `Asia/Ho_Chi_Minh`:

| Event | en-GB | vi-VN |
|---|---|---|
| `2026-11-06T00:59:30+07:00`, 30 seconds ago | now | bây giờ |
| `2026-11-06T00:00:01+07:00`, 3,599 seconds ago | 1 hour ago | 1 giờ trước |
| `2026-11-05T01:15:00+07:00`, 23 h 45 min ago | yesterday | Hôm qua |
| `2026-11-04T22:30:00+07:00`, 26 h 30 min ago | 2 days ago | Hôm kia |
| `2026-11-06T01:59:59+07:00`, in 3,599 seconds | in 1 hour | sau 1 giờ nữa |
| `2026-11-07T23:00:00+07:00`, in 46 hours | tomorrow | Ngày mai |
| `2026-11-10`, a due date | in 4 days | sau 4 ngày nữa |

Usage: a page imports `LOCALE` and `TIME_ZONE` from `@/lib/locale` and passes them down (`<OrdersTable locale={LOCALE} timeZone={TIME_ZONE} />`). Cells call `formatAmount(row.total, 'VND', locale)`, `formatMoney(row.total, row.currency, locale)` or `formatDateTime(row.changedAt, locale, timeZone)`.
