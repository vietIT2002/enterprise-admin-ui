# ko-KR profile

What is particular to `ko-KR`. The rules and the code of `lib/format.ts` are in `data-formatting.md`: read both. A no-break space (U+00A0) in an output is shown as a normal space.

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
