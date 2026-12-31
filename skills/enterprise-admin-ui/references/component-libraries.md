# Component libraries: Ant Design, MUI, Element Plus, Vuetify and Angular Material

Read this when the screens are built with Ant Design (antd 6), MUI (Material UI 9 with MUI X Data Grid 9), Vue 3 with Element Plus 2, Vuetify 4 or Angular Material 22, then the library's own file: `references/libraries/ant-design.md`, `mui.md`, `element-plus.md`, `vuetify.md` or `angular-material.md`. The files name the props that carry the rules of `tables.md`, `filters-search.md`, `forms.md` and `feedback-states.md`. Values go through the shared formatter in `data-formatting.md`. List state lives in the URL as described in `filters-search.md`. The React examples reuse `useOrderFilters` from `react-shadcn-list.md`. Props checked in 2026-12 against antd 6.7, @mui/material 9.6, @mui/x-data-grid 9.19, element-plus 2.14, vuetify 4.4.2 and @angular/material 22.3.3.

## Contents

- [What to keep and what to set](#what-to-keep-and-what-to-set)
- [Checklist](#checklist)

## What to keep and what to set

- Keep the library's components, its icon package and the project's theme. The icons come from `@ant-design/icons` (`PlusOutlined`, `DeleteOutlined`…), `@mui/icons-material` (`Add`, `Delete`…) `@element-plus/icons-vue` (`Plus`, `Delete`…) or, in Angular Material, `<mat-icon>` with the project's icon font or registered SVGs (`add`, `delete`…; it sets `aria-hidden="true"` itself); which controls carry one and the icon for each action are in `icons.md`. Ant icons render `role="img"` with an English `aria-label`, so an Ant icon beside text gets `aria-hidden`. The library's empty picture gives way to one 40px icon: Ant `Empty` through `image`, Element Plus `el-empty` through the `#image` slot. A list stays the library's table, not a hand-built `<table>`. A change of look (colour, radius, shadow, font) is made once in the theme (`ConfigProvider theme`, `createTheme`, Element Plus SCSS variables, Vuetify `createVuetify` theme/defaults), never on one screen with `style`, `sx` or `!important`.
- The layout, state and saving rules apply in full, through props: range, total and page size on the pager, right-aligned numbers, 40px rows, labels above fields, a confirmation that names the record, and empty, loading and error states inside the table.
- The library's theme defaults stay (SKILL.md Scope and precedence). When you create the theme of a new app, use the values under Theme in the library's file; map an existing theme with `tokens.md` (Mapping to existing design systems).
- These defaults break a layout or behaviour rule. Override them with a prop on every screen, or once in the theme's default props:

| Default | Rule | Set |
|---|---|---|
| Ant `Table` `size="large"`: 55px rows | Rows 32–48px, 40px by default | `size="small"`: 39px; with inputs in the rows also 4px cells: 41px |
| MUI `Table`: 53px rows; Data Grid: 52px | The same | `<Table size="small">`: 33px; Data Grid `rowHeight={40} columnHeaderHeight={40}` |
| Vuetify `v-data-table-server` at default density: 52px rows | The same | `density="compact"` (36px) or `density="comfortable"` (44px) |
| Angular Material 3 `mat-table` at default density: 52px rows | The same | `mat.table-overrides((row-item-container-height: 40px))` in the shared table theme |
| Page sizes 10 · 20 · 50 · 100 (Ant), 10 · 25 · 50 · 100 (MUI), 10 to 100 (Element Plus); Data Grid opens at 100 rows | DESIGN.md Shared patterns (25 · 50 · 100) | `pageSizeOptions`, `rowsPerPageOptions`, `page-sizes`, and the size from the URL |
| Ant `Pagination` shows no range or total; Element Plus shows "Total 128" only | "1–25 of 128" | `showTotal`; Element Plus `layout` with `slot` |
| Vuetify `v-data-table-server` defaults `items-per-page-options` to 10 · 25 · 50 · 100 · All (`-1`) | DESIGN.md page sizes (25 · 50 · 100); no "All" on server-paged lists | `:items-per-page-options="[25, 50, 100]"` and page and size from the URL |
| Angular Material paginator defaults to a 50-row page and a single size option | Page sizes 25 · 50 · 100 with range and total | `[pageSizeOptions]="[25, 50, 100]"`, `MatPaginatorIntl`, and page and size from the URL |
| Labels beside fields: Ant `Form` (`horizontal`), Element Plus `el-form` (`right`) | Labels above fields | `layout="vertical"`; `label-position="top"` |
| MUI `TextField` puts the label inside the outline | Labels above fields | `FormLabel` above `OutlinedInput` in new forms; an app whose forms already use `TextField` keeps one style |
| Vuetify `v-text-field` puts the label inside the field | Labels above fields | Use a `<label :for="id">` above `v-text-field` in new forms; an existing app using floating labels keeps one style |
| Angular Material `mat-label` floats inside the form field | Labels above fields | Use an external `<label for="…">` in new forms. Keep the floating label where it is the established style |
| Confirm dialogs focus OK (Ant, Element Plus) | Focus never starts on the destructive button | Ant `focusable: { autoFocusButton: 'cancel' }`; Element Plus `autofocus: false` |

- The audit flags three theme defaults. Name them in the reply and change them only in the theme, once:
  - White text on the default primary: Ant `#1677ff` gives 4.1:1 and Element Plus `#409eff` 2.8:1, under the 4.5:1 that 14px button text needs (audit `text-contrast`); MUI `#1976d2` passes at 4.6:1. Offer `#1d4ed8` (6.7:1) unless DESIGN.md or the user names a brand colour.
  - Ant's muted text (breadcrumb links, secondary text, help text) is 3.3:1 and its placeholders are 1.8:1. Offer the two tokens under Theme in `ant-design.md`: they bring both to 7:1 in light and 8:1 in dark.
  - MUI buttons are ALL CAPS (`typography.button.textTransform: 'uppercase'`; audit `uppercase-text`). A new theme sets `'none'`; an existing app keeps it until the user agrees.

## Checklist

- [ ] The library's table, form and dialog components are kept; a change of look is made once in the theme, never per screen with `style`, `sx` or `!important` [SKILL.md Scope and precedence]
- [ ] Rows are 32–48px (Ant `size="small"`, MUI `size="small"` or `rowHeight={40}`); number columns align right with tabular figures, header included [SKILL.md Tables]
- [ ] The pager shows the range and total, Rows per page from DESIGN.md (25 · 50 · 100) and Previous / Next; page and size live in the URL, and a size change returns to page 1 [SKILL.md List]
- [ ] The header checkbox selects the page, the bulk bar offers "Select all N matching", and a page, size, sort, filter or search change clears the selection [tables.md]
- [ ] First-use, no-results, loading and error states render inside the table under its header; a refetch keeps the old rows on screen [SKILL.md States]
- [ ] Labels sit above fields; fields validate on blur; submit focuses the first invalid field; input is kept when saving fails [SKILL.md Saving]
- [ ] Destructive confirmations name the record and the impact, never start with focus on the destructive button, and stay open until the request settles [feedback-states.md]
- [ ] The reply names a default primary that fails 4.5:1 under white text and offers `#1d4ed8`; in an Ant app that keeps its theme, it also names the pale muted text and offers the two tokens [SKILL.md Foundations]
