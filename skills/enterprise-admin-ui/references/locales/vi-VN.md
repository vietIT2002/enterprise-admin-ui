# vi-VN profile

What is particular to `vi-VN`. The rules and the code of `lib/format.ts` are in `data-formatting.md`: read both. A no-break space (U+00A0) in an output is shown as a normal space.

The defaults for a Vietnamese project. DESIGN.md `## Locale` records them.

| Item | Value |
|---|---|
| Locale | `vi-VN`; `<html lang="vi">`; `LOCALE = 'vi-VN'` in `lib/locale.ts` |
| Numbers | Decimal comma, thousands dot: `1.234,5` |
| Money | VND, 0 decimals, symbol after the number: `1.250.000 ₫`; `1.250.000` in a "Total (VND)" column |
| Percent and change | `95,2%`; `+3,6% vs yesterday` |
| Compact (chart axes only) | `1,2 N`, `1,5 Tr`, `12 T` |
| Date | `04/11/2026` (dd/MM/yyyy) |
| Date-time | `04/11/2026 15:58` (24-hour) |
| Time zone | `Asia/Ho_Chi_Minh`, UTC+7, no daylight saving; `TIME_ZONE` in `lib/locale.ts` |
| Relative time | After the absolute value: `04/11/2026 15:58 · 2 giờ trước`, `Hôm qua` |
| Phone | `0903 123 456` (mobile, 4-3-3 groups), left-aligned text; store `+84903123456` [inferred] |
| Tax code (MST) | 10 digits (`0312345678`), or 13 for a branch, written `0312345678-001`; validate with `/^\d{10}(-\d{3})?$/` |
| Sorting | `a.localeCompare(b, 'vi')` |
| Search | `foldVi`: case- and diacritic-insensitive; `đ` matches `d` |
