# Angular Material

The props for Angular Material 22. What to keep, which defaults to change and the checklist are in `component-libraries.md`: read both.

## Table, pagination and states
- Keep `<table mat-table>` and pass stable record IDs through `trackBy`. Give monetary and numeric headers and cells the same right alignment and use `font-variant-numeric: tabular-nums`. Format the value using the shared number or amount formatter.
- For server paging, bind the server’s current page directly to `[dataSource]`. The paginator uses a zero-based `pageIndex`. Read the one-based page number and size from the URL, pass `[pageIndex]="page - 1"`, and update both through `(page)`. Reset to page 1 when the size changes or the filters change.
- Supply `MatPaginatorIntl` with the page-size label and `getRangeLabel(pageIndex, pageSize, total)`. Localize the numbers and use `Math.min((pageIndex + 1) * pageSize, total)` for the last item. Use a separate empty-range label when the total is zero.

```html
<mat-paginator aria-label="Order pages" [length]="total" [pageIndex]="page - 1" [pageSize]="size"
  [pageSizeOptions]="[25, 50, 100]" (page)="updatePage($event)"></mat-paginator>
```

- Use `*matNoDataRow` under the header for first load, first use, no matches, or an error with Retry. During a refresh, keep the existing rows and indicate progress over the table. Hide the pager when there are no results.

## Forms and confirmations
- In a new form, put a visible `<label for="supplier-name">Supplier name</label>` above the field. Give the `matInput` the matching `id` inside `<mat-form-field appearance="outline">`. Use `mat-error` for validation and keep submitted values visible after a server error. An existing app with floating `mat-label` stays consistent with its other forms.
- Open `MatDialog` with `autoFocus: '#keep-order'` targeting the Cancel button or another safe action. Name the record and describe what changes if the user confirms.
- When the user confirms, show that the request is pending and disable repeat confirmation. Keep the dialog open while the request runs. Close it on success. If it fails, show the error in the dialog and let the user retry or cancel.

## Theme
- Use the shared Material theme for density and colour. At Material 3 density 0 the data row is 52px. Put the 40px row override in the shared admin-table theme so it applies to every list using that class.

```scss
@use '@angular/material' as mat;

.admin-table {
  @include mat.table-overrides((row-item-container-height: 40px));
}

.admin-table .mat-column-total {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
```

- Check the primary and on-primary colour pair at 4.5:1 for normal-size text. If the theme uses white text on the primary colour, check that exact pair in the rendered button. Apply any colour fix in the shared theme.
