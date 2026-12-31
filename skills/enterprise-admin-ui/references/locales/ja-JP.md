# ja-JP profile

What is particular to `ja-JP`. The rules and the code of `lib/format.ts` are in `data-formatting.md`: read both. A no-break space (U+00A0) in an output is shown as a normal space.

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
