# pt-BR profile

What is particular to `pt-BR`. The rules and the code of `lib/format.ts` are in `data-formatting.md`: read both. A no-break space (U+00A0) in an output is shown as a normal space.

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
