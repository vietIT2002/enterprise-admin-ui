# Reports and printable documents

Read this when you build a report (figures over a period, grouped, compared and exported) or a document people print or save as a PDF (invoice, payslip, quotation, delivery note, statement).

## Contents
- [Report page](#report-page)
- [Comparisons and totals](#comparisons-and-totals)
- [Export and print of a report](#export-and-print-of-a-report)
- [Printable documents](#printable-documents)
- [Code: print stylesheet](#code-print-stylesheet)
- [Checklist](#checklist)

## Report page

Baseline without this skill:
- the period was not stated;
- comparisons had no base;
- a missing base showed "Infinity%";
- there was no totals row and no "last updated" line;
- charts had no table equivalent.

1. **Header:** the title names the measure and the period: "Revenue · October 2026". Under it, in one line, the basis of the figures: "Amounts in VND, before VAT · Updated 06/11/2026 08:00".
2. **Filters:** the period comes first, with presets as a segmented control or select (This month, Last month, This quarter, This year, Custom range), then 1–3 dimensions (customer, product, branch).
   - Filters live in the URL, like list filters (`filters-search.md`).
   - Changing a filter keeps the table on screen, dimmed, until the new figures arrive.
3. **Layout:** at most one chart above the table, and only when a trend over time is the point. The table is the report.
   - A chart has a text summary ("Up 12.4% on September, driven by Minh Phát") and the same numbers in the table [WCAG 1.1.1].
   - Parts of a whole are one stacked bar with direct labels, never a pie or donut (`dashboards-charts.md`).
4. **Table:**
   - Group rows by the chosen dimension, with the default order by the measure, high to low.
   - Every column is sortable, and the header shows the sort with `aria-sort`.
   - Numbers follow `tables.md`: right-aligned, `tabular-nums`, the currency in the header ("Revenue (₫)"), one decimal rule per column.
5. **States:**
   - A period with no data: "No revenue recorded for October 2026", with a link to change the period.
   - Loading keeps the header and filters, and skeleton rows fill the table.
   - An error is inline, with Retry (`feedback-states.md`).

## Comparisons and totals

- **Name the base and the period** of every comparison: "+12.4% vs Sep 2026", "-3.1% vs Oct 2025". A bare "+12.4%" is a template tell.
- **No base, no percentage:** when the base is 0 or missing, show "—" with a tooltip "No revenue in Sep 2026"; never "Infinity", "NaN" or "+100%".
- **Signs, not only colour:** a negative change keeps the minus sign the formatter prints ("-3.1%", `data-formatting.md`) or parentheses in accounting style. Green and red may support the sign but never replace it [WCAG 1.4.1].
- **Totals row:**
  - It closes the table: a `<tfoot>` row in `font-medium`, with a top border, labelled "Total".
  - With groups, each group ends with a subtotal row, and the grand total equals the sum of the subtotals. Compute it from the same numbers you display, rounded the same way.
  - A total that can be scrolled out of view sticks to the bottom of a table container with a height (`tables.md` point 5).
- **Shares:** a "Share" column shows each row's part of the total ("18.2%"); the shares of the shown rows plus "Other" add to 100%.

## Export and print of a report

- **Export** downloads exactly what is on screen: the same filters, sort and columns. Name the file after the report and period: `revenue-by-customer-2026-10.xlsx`. Offer CSV and Excel; the import and export details are in `bulk-import-export.md`.
- **Print** is a secondary action. The print stylesheet hides the app shell, filters and buttons, and keeps the title, the period line, the table with its totals and the "Updated" line (code below).

## Printable documents

Baseline without this skill: there was no print stylesheet, so the sidebar and buttons printed and rows were cut across pages; the tax code was missing; light grey labels disappeared on a black-and-white printer. With version 0.7.0 of this skill, the status sat in the page header, which print hides, so a draft printed like a valid document; signature boxes had no line for the printed name or the date; and a document that failed to load had no way back to the list.

1. **On screen:**
   - The document sits on the page as a sheet (`max-w-[210mm]`, white, 1px border), under a page header.
   - The page header holds the breadcrumb and the actions. The one primary action fits the status: "Send invoice" for Issued, "Record payment" for Overdue. Print and Download PDF are secondary.
   - Print hides the page header, so everything the paper needs is on the sheet, the status included.
2. **Parties:** seller and buyer blocks, each with the legal name, address and tax code (MST), and the buyer's contact person when known.
3. **Identity and status:**
   - Top right of the sheet: the document number ("HĐ-2026-0187") with the status in words beside it (Draft, Issued, Paid, Overdue, Cancelled), then the issue date and the dates the type needs (the due date of an invoice, the delivery date of a delivery note), as label/value pairs.
   - A Draft or Cancelled document carries a large "DRAFT" or "CANCELLED" mark across the sheet, on screen and on paper, so it cannot pass as a valid document (code below).
4. **Lines:**
   - A real `<table>` with `<th scope="col">` headers. The columns fit the type: an invoice has No., Description, Qty, Unit price, Tax rate, Amount; a delivery note or goods receipt has quantities instead of prices (ordered and delivered, or expected and received).
   - Numbers right-aligned in `tabular-nums`, and the currency or unit in the header or the totals.
5. **Totals fit the document type:**
   - Invoice: subtotal, then tax per rate ("VAT 8%", "VAT 10%"), the total, the amount paid and the amount due. Where the locale expects it, also write the total in words ("Bằng chữ: …").
   - Delivery note or goods receipt: the total quantity, the number of packages and the gross weight with its unit ("Gross weight: 182.5 kg").
   - Compute every total from the lines with the same rounding; a total equals the sum of what is shown.
6. **Payment** (invoices): the bank, account number and payment reference, plus the terms ("Due within 30 days").
7. **Signatures:**
   - A document signed on paper (delivery note, goods receipt, handover record) ends with one box per party, side by side.
   - Each box has the role ("Issued by · Warehouse keeper"), a signature space at least 20 mm high, a line for the printed name and a line for the date ("Ký, ghi rõ họ tên").
   - A document that hands over goods also has a remarks line where the receiver notes their condition.
   - The block never splits across pages.
8. **States:**
   - While the document loads, show a skeleton of the sheet.
   - If it fails, show what failed, Retry and a link back to the list ("Back to invoices").
   - If it does not exist, say so with its number ("Invoice HĐ-2026-0187 does not exist") and the same link.
   - Never show an empty sheet with blank fields.
9. **Print:**
   - A4 with `@page` margins.
   - The shell, actions and toasts are hidden.
   - Rows never split across pages, and the table header repeats on every page.
   - Each page has a footer with the document number and "Page 1 of 2" where the browser supports it.
10. **Black and white:**
    - Text is at least `#475569` on white.
    - The status and the Draft or Cancelled mark are printed as text.
    - Borders are 1px `#94a3b8` or darker, because lighter lines vanish on office printers.
11. **Structure:** one `<h1>` with the document type and number, `<h2>` for the parties, totals and signatures blocks, and table headers as `<th>`.

## Code: print stylesheet

```css
@page { size: A4; margin: 14mm 12mm 16mm; }
@media print {
  html, body { background: #fff; }
  nav, aside, header.app-header, .page-actions, .no-print, [role="status"], .toast { display: none !important; }
  main, .sheet { margin: 0; padding: 0; max-width: none; border: 0; box-shadow: none; }
  table { border-collapse: collapse; width: 100%; }
  thead { display: table-header-group; }   /* repeat the header row on every page */
  tfoot { display: table-row-group; }      /* totals once, after the last row */
  tr, .totals, .parties, .signatures { break-inside: avoid; }
  h1, h2 { break-after: avoid; }
  a { color: inherit; text-decoration: none; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}

/* The DRAFT or CANCELLED mark: in the sheet, not in the page header, so it prints */
.sheet { position: relative; }
.sheet-mark {
  position: absolute; top: 50%; left: 50%; pointer-events: none; white-space: nowrap;
  font-size: 96px; font-weight: 700; letter-spacing: 0.1em; color: rgb(100 116 139 / 0.3);
  transform: translate(-50%, -50%) rotate(-30deg);
}
/* fixed repeats the mark on every printed page; absolute marks only the page the middle of the sheet falls on */
@media print { .sheet-mark { position: fixed; } }
```

```html
<article class="sheet">
  <div class="sheet-mark" aria-hidden="true">DRAFT</div>
  <h1>Invoice HĐ-2026-0187 <span class="status">Draft</span></h1>
  …
</article>
```

Test it in the browser's print preview with a long document (40+ lines) before calling it done. In React, wrap the page actions in `<div className="page-actions print:hidden">`; Tailwind's `print:` variant does the same as the class list above.

## Checklist

- [ ] The report title states the measure and period; the basis line says currency, tax basis and when it was updated
- [ ] Every comparison names its base and period; a missing base shows "—"
- [ ] Negative values keep a sign or parentheses; colour only supports it
- [ ] Totals and subtotals equal the sum of what is shown
- [ ] Export downloads the filtered view; print hides the shell and keeps title, period and totals
- [ ] Documents print on A4 without split rows, with the header row repeated and legible in black and white
- [ ] The status is on the sheet beside the document number, and a Draft or Cancelled document prints a "DRAFT" or "CANCELLED" mark
- [ ] Seller and buyer show name, address and tax code; totals fit the type (tax per rate and the amount due on an invoice; quantity, packages and gross weight on a delivery note)
- [ ] A document signed on paper has one box per party with the role, signature space, printed name and date
- [ ] A document that fails to load shows Retry and a link back to the list; one that does not exist says so, never a blank sheet
