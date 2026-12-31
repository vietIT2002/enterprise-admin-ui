# de-DE profile

What is particular to `de-DE`. The rules and the code of `lib/format.ts` are in `data-formatting.md`: read both. A no-break space (U+00A0) in an output is shown as a normal space.

For a German project. The formatting and collation examples were checked with Node.js v24.22.3 (`Intl`, ICU 78.3, CLDR 48.0). The phone and VAT rows describe how to store identifiers, not `Intl` output.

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
