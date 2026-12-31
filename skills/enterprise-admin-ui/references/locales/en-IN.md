# en-IN profile

What is particular to `en-IN`. The rules and the code of `lib/format.ts` are in `data-formatting.md`: read both. A no-break space (U+00A0) in an output is shown as a normal space.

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
