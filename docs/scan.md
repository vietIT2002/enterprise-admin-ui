# The source scan

[README](../README.md) · [The audit](audit.md) · [Results](results.md)

The scan reads the source of your admin screens and points at the line to change. It needs no browser, no running app and no installation, so it works on a project that does not build yet and on a pull request in seconds. It is built to be believed: a rule that cannot be sure from the source alone stays quiet.

```text
$ node .claude/skills/enterprise-admin-ui/scripts/scan.mjs OrdersPage.tsx
data
  ! OrdersPage.tsx:26 — delete-without-confirm — Open a dialog that names the record and the consequence, with focus on Cancel, or delete at once and offer Undo
  ! OrdersPage.tsx:24 — format-without-locale — Pass the project locale: new Intl.NumberFormat(locale, …), or the shared helper in lib/format

states
  ! OrdersPage.tsx:8 — missing-state — Add the missing states: error (what failed, with Retry); loading (skeleton rows); empty (what belongs here, with its next action)

a11y
  ✗ OrdersPage.tsx:26 — icon-button-name — Name it after its object: aria-label="Edit order DH-1043"

layout
  ! OrdersPage.tsx:24 — numeric-align — Add text-right tabular-nums to the cell and to its column header

tells
  ! OrdersPage.tsx:15 — uppercase-text — Use sentence case with normal letter spacing
  ! OrdersPage.tsx:16 — uppercase-text — Use sentence case with normal letter spacing

data 2 · states 1 · a11y 1 · layout 1 · tells 2
1 error, 6 warnings. 1 file scanned.
```

That is the whole output for [a 36-line first draft of an orders page](../tests/fixtures/scan/OrdersPage.tsx).

## Scan or audit

They answer different questions, so use both.

| | Source scan | [Browser audit](audit.md) |
|---|---|---|
| Reads | HTML, JSX, TSX, Vue, Svelte, Angular and server templates, CSS | the page as Chrome draws it |
| Needs | Node.js 22 or later | Node.js 22 or later, Chrome or Edge, a page that opens |
| Says | the file and line to change | what a user sees: sizes, contrast, alignment, states, behaviour |
| Best at | a whole project at once, code review | one screen before you hand it over |

## Run it

```bash
node <skill folder>/scripts/scan.mjs src
```

`<skill folder>` is where the skill is installed, such as `.claude/skills/enterprise-admin-ui`. Give it folders or files. A folder scan skips `node_modules`, `dist`, `.next`, `test`, `tests` and `spec`, along with minified files, test files and stories. You can still name a folder directly, for example `node <skill folder>/scripts/scan.mjs tests`.

| Option | What it does |
|---|---|
| `--format text\|json\|markdown\|sarif\|github` | `text` is the default. `markdown` fits a pull request comment, `sarif` fits code scanning, and `github` adds annotations and a job summary |
| `--rule <ids>`, `--skip <ids>` | only these rules, or every rule but these (comma-separated) |
| `--exclude <text>` | leaves out paths that contain the text, such as your marketing pages: `--exclude app/(marketing)` |
| `--strict` | fails on warnings too |
| `--all` | lists every finding; without it, the text output shows the first 10 of each rule |
| `--list-rules` | prints the rules |

It exits with 0 when there is no error, 1 on an error (with `--strict`, also on a warning) and 2 when it was called wrongly or found nothing to scan.

Four rules are errors, because the source alone proves them: [hidden-overridden](#hidden-overridden), [icon-button-name](#icon-button-name), [click-without-keyboard](#click-without-keyboard) and [img-alt](#img-alt). The others are warnings: open the line and decide.

## In CI

The [GitHub Action](audit.md#in-ci-the-github-action) runs the scan with one input, and shows each finding on the changed line:

```yaml
- uses: actions/checkout@v7
- uses: vietIT2002/enterprise-admin-ui@v0.9.0
  with:
    scan: src
```

`scan-args` takes any option from the table above, such as `--strict --exclude app/(marketing)`.

To see the findings in GitHub code scanning, upload the SARIF file:

```yaml
- run: node .claude/skills/enterprise-admin-ui/scripts/scan.mjs src --format sarif > scan.sarif || true
- uses: github/codeql-action/upload-sarif@v4
  with:
    sarif_file: scan.sarif
```

## Keep a finding on purpose

The scanner skips markup inside Blade, Handlebars, Twig, Nunjucks, Razor, ERB, EJS and Liquid comments. You can put an `eaui-ignore` directive in a template comment above live markup.

Say why, on the same line or the line above. A comment without a reason is itself reported.

```tsx
{/* eaui-ignore pie-donut-gauge: finance asked for the two-part donut from the printed report */}
<PieChart data={paidVersusOpen} />
```

`eaui-ignore-file <rule>: <why>` does the same for a whole file.

## Rules

Grouped as in a review: what loses data first, what looks like a template last.

### Data

#### delete-without-confirm
Delete runs straight from the click, and nothing in the file asks first or offers Undo. One wrong click in a dense table then costs a record. **Fix:** open a dialog that names the record and the consequence, with focus on Cancel, or delete at once and offer Undo.

#### vague-confirm
The question is "Are you sure?", so the user cannot check whether it is the right record. **Fix:** name the record and the consequence: "Delete order DH-1043? Its 3 shipments are cancelled too."

#### save-disabled-before-submit
Save stays disabled until the form is valid, and nothing says what is missing. **Fix:** disable the button only while saving. On submit, show each message and move focus to the first invalid field.

#### csv-escaping
A CSV put together with `join(',')` shifts its columns when a name holds a comma, and a value that starts with `=`, `+`, `-` or `@` runs as a formula in a spreadsheet. **Fix:** quote each field, double the quotes inside it, and put an apostrophe before text that starts with one of those characters. Leave numbers alone.

#### format-without-locale
A number, amount or date is formatted without a locale, so it follows each reader's browser: 1.250 is one thousand two hundred and fifty to one person and one and a quarter to another. **Fix:** pass the project's locale, `new Intl.NumberFormat(locale, …)`, or use the shared helper.

### States

#### missing-state
A table loads its data but the file has no loading, empty or error state, so a failed request looks like an empty list. **Fix:** add what is missing: skeleton rows, "No orders yet" with its next action, and what failed with Retry.

#### hidden-overridden
**Error.** A class such as `flex` or `grid` beats the browser's own rule for `hidden`, so the element shows when it should not. Tailwind v4 resets this; Tailwind v3 and plain CSS do not, and the scan checks which one you use. **Fix:** add `[hidden] { display: none !important }`, or toggle the `hidden` class.

### Accessibility

#### icon-button-name
**Error.** A button or link holds only an icon and has no name, so a screen reader says "button". **Fix:** name it after its object: `aria-label="Edit order DH-1043"`.

#### click-without-keyboard
**Error.** A `div`, `span`, `tr` or `td` has a click handler but cannot take focus, so the action does not exist for keyboard users. **Fix:** use a button or a link. For a clickable row, put a link to the record in its first cell.

#### img-alt
**Error.** An image has no `alt`. **Fix:** say what the image says, or use `alt=""` when the text beside it already does.

#### placeholder-label
The placeholder is the only label. It disappears with the first character, so nobody can check a filled-in form. **Fix:** put a visible label above the field. A search box may use `aria-label`.

#### input-type
An email or phone field is a plain text field. **Fix:** `type="email"` or `type="tel"`, so phones show the right keyboard.

#### focus-ring-removed
The focus outline is removed and nothing replaces it, so keyboard users cannot see where they are. **Fix:** `focus-visible:ring-2 focus-visible:ring-ring`, or an outline in `:focus-visible`.

#### dialog-name
A dialog has no name, so a screen reader announces "dialog" and nothing else. **Fix:** point `aria-labelledby` at its title.

#### positive-tabindex
A `tabindex` above 0 pulls the element to the front of the tab order, away from what is around it. **Fix:** `tabindex="0"`, or an element that takes focus by itself.

### Layout

#### numeric-align
An amount in a table cell is not right-aligned, so the digits do not line up and large values do not stand out. **Fix:** `text-right tabular-nums` on the cell and on its column header.

#### table-row-two-line
A cell stacks two lines, which doubles the height of every row and halves what fits on the screen. **Fix:** give the second value its own column, or move it to the detail page.

#### sticky-inert
A sticky header sits in a wrapper with `overflow`, and that wrapper grows with its content, so the header never sticks. **Fix:** remove the overflow, or give the wrapper a fixed or maximum height.

#### pagination
A list of records uses Load more or infinite scroll: no total, no position, no way back to a row. **Fix:** a pager with "1–25 of 1,284", Rows per page, Previous and Next.

### Template tells

These make a screen look generated, and most of them also cost the user something. They are warnings because the source does not say whether a page is behind the login: leave your marketing pages out with `--exclude`. A project with its own design system keeps what that system defines.

#### uppercase-text
All-caps labels are harder to read and take more room. **Fix:** sentence case with normal letter spacing.

#### no-gradient
A gradient on a surface or on text. **Fix:** a flat neutral surface; the accent colour goes on the primary action.

#### no-backdrop-blur
A frosted-glass surface, where text loses contrast over whatever scrolls below it. **Fix:** an opaque surface with a 1px border.

#### surface-shadow
A shadow on a card or a panel. When everything floats, a menu or dialog no longer stands out. **Fix:** a 1px border. Shadows are for menus, dialogs and toasts.

#### hover-lift
A tile or row that moves or grows under the pointer. **Fix:** change only the background, `hover:bg-muted`.

#### radius-scale
A corner radius above 8px. **Fix:** 4px on controls, 6px on cards, 8px on dialogs.

#### emoji-icon
An emoji stands in for an icon. It looks different on every system and screen readers read its name aloud. **Fix:** an icon from the project's one icon set, with `aria-hidden="true"` beside its label.

#### greeting-header
"Good morning, Hoa" stands where the page title belongs. **Fix:** name the page, then the date range and "Updated 16:30".

#### pie-donut-gauge
Angles are hard to compare. **Fix:** sorted bars, or one stacked bar with direct labels for the parts of a whole.

#### decorative-chart
A chart with a hidden axis: nobody can read a value off it. **Fix:** show the axis with its unit, or print the value as text.

#### navy-sidebar-indigo-accent
The dark sidebar with an indigo accent of a stock admin template. **Fix:** a light neutral sidebar with a subtle active background.

#### rainbow-status
Every status has a colour of its own, so no colour means anything. **Fix:** map every status to five tones: neutral, info, success, warning, danger.

#### icon-soup
A second icon set next to the first. **Fix:** keep the one most screens use.

#### demo-state-switcher
A control for previewing the empty, error and loading states ships to users. **Fix:** read `?state=empty`, `error` or `loading` from the URL.

#### ignore-without-reason
An `eaui-ignore` comment names no known rule or gives no reason. **Fix:** `eaui-ignore <rule>: <why>`.

## What it cannot see

- **Sizes, contrast and position.** They depend on the browser. The [audit](audit.md) measures them.
- **Your components.** `<DataTable>` may handle its empty state itself. The scan reports a missing state only in a file that draws the table.
- **Class names put together at run time**, such as `` `text-${tone}-700` ``.
- **Marketing pages.** It cannot tell a landing page from an admin screen.

When a rule is wrong about your code, please [open an issue](https://github.com/vietIT2002/enterprise-admin-ui/issues/new/choose) with the line. A false positive counts as a bug.
