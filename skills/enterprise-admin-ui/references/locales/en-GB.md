# en-GB profile

What is particular to `en-GB`. The rules and the code of `lib/format.ts` are in `data-formatting.md`: read both. A no-break space (U+00A0) in an output is shown as a normal space.

The defaults for a British English project. The examples in this profile were checked with Node.js v24.22.1 (`Intl`) on 2026-12-09. The date and time in the `formatDateTime` column are formatted separately and joined with a space, as in the shared helper of `data-formatting.md`; a single combined `Intl.DateTimeFormat` with `dateStyle` and `timeStyle` inserts a comma.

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
