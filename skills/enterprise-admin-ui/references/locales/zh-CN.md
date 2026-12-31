# zh-CN profile

What is particular to `zh-CN`. The rules and the code of `lib/format.ts` are in `data-formatting.md`: read both. A no-break space (U+00A0) in an output is shown as a normal space.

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
