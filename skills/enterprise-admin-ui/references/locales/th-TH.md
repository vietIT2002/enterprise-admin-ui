# th-TH profile

What is particular to `th-TH`. The rules and the code of `lib/format.ts` are in `data-formatting.md`: read both. A no-break space (U+00A0) in an output is shown as a normal space.

Set `locale: th-TH` and `time zone: Asia/Bangkok` in DESIGN.md. The examples use `Intl` in Node.js 24.24.0 (CLDR 48).

| Item | Value |
|---|---|
| Locale | `<html lang="th-TH">` and `LOCALE = 'th-TH'` in `lib/locale.ts` |
| Numbers | `1,234.5`; let the formatter group digits. Right-align numeric columns. |
| Money | `฿1,250,000.00` for 1,250,000 baht. Use `currency: 'THB'` with `style: 'currency'`, two fraction digits and the baht sign before the amount. |
| Percent and change | Format the fraction `0.036` with `style: 'percent'`, one fraction digit and `signDisplay: 'exceptZero'` to show `+3.6%` for a positive change. |
| Compact (chart axes only) | `12K` for 12,000, `1.5M` for 1,500,000 and `120M` for 120,000,000 with compact notation and at most one fraction digit. Show the full value in the tooltip. |
| Date | Default to the Buddhist Era (พ.ศ.) on Thai-facing admin screens: `15/06/2569` for 15 June 2026, with numeric year and two-digit month and day. Offer a Gregorian (ค.ศ.) option for internationally shared workflows: `th-TH-u-ca-gregory` gives `15/06/2026`. Label the calendar choice and keep it consistent across each screen. Store calendar dates and export machine-readable CSV dates as Gregorian ISO `2026-06-15`, not as localized strings. |
| Date-time | `15/06/2569 20:05` in Bangkok for `2026-06-15T13:05:00Z`. Join the chosen display calendar's date and 24-hour time (`hourCycle: 'h23'`) as in the shared formatter. Store instants as UTC ISO strings. |
| Time zone | `Asia/Bangkok`, UTC+7 year-round. With `timeZoneName: 'shortOffset'`, the example time is `20:05 GMT+7`. Use the same zone for display and date boundaries. |
| Relative time | `เมื่อวาน`, `เมื่อวานซืน` and `ในอีก 2 ชั่วโมง` with `numeric: 'auto'`. Keep the absolute time visible in records. |
| Phone | Store as text, preferably in E.164 with country code `+66`. A domestic mobile-number pattern is `081-XXX-XXXX`; the international equivalent is `+66 81-XXX-XXXX`, not `+66 081-XXX-XXXX`. Omit the domestic trunk zero after the country code. If the field already has a country-code selector, do not duplicate the prefix in the number input. |
| Tax identification number (เลขประจำตัวผู้เสียภาษีอากร) | Store and display all 13 digits as text; preserve any leading zeros and do not treat the identifier as a numeric amount. [Thai Revenue Department](https://www.rd.go.th/46203.html) |
| Sorting | Reuse `new Intl.Collator('th-TH').compare` for Thai names; do not sort by Unicode code point. |
| Search | Preserve Thai vowels and tone marks in the exact-match index and the displayed text. Normalize query and stored keys with NFC for canonical equivalence, but do not strip all combining marks or use accent-insensitive equality for Thai. A search for `ข้าว` (rice) must rank the exact spelling ahead of `ข่าว` (news) and `ขาว` (white); show approximate matches separately without equating them. |

## Calendar and Thai text

- `new Intl.Locale('th-TH').getWeekInfo()` reports Sunday as the first day (7), and Saturday and Sunday (6, 7) as the weekend. Allow organizations to override week start for their work calendar, and use the same setting on all calendar views. Do not infer an individual employee's work schedule from locale data.
- Thai normally does not put spaces between every word. Use `Intl.Segmenter('th-TH', { granularity: 'word' })` as a starting point for search tokenization, rather than splitting on whitespace. It is not a substitute for context: this runtime segments `ไปสวนสาธารณะ` as `ไป / สวน / สาธารณะ` even though `สวนสาธารณะ` is one meaningful compound (public park). Preserve the full phrase for search and keep meaningful compounds together when wrapping labels or shortening names; resize or wrap first, and make the full original value accessible. Never break a Thai grapheme cluster or remove marks to fit a label.
