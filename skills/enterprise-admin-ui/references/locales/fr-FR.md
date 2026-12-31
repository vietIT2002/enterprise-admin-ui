# fr-FR profile

What is particular to `fr-FR`. The rules and the code of `lib/format.ts` are in `data-formatting.md`: read both. A no-break space (U+00A0) in an output is shown as a normal space.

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
