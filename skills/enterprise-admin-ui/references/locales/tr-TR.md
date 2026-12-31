# tr-TR profile

What is particular to `tr-TR`. The rules and the code of `lib/format.ts` are in `data-formatting.md`: read both. A no-break space (U+00A0) in an output is shown as a normal space.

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
