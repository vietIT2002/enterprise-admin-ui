# The audit

[README](../README.md) · [The source scan](scan.md) · [Results](results.md)

A page can look finished and still be hard to use: text too small to read, low contrast, numbers that do not line up, a table pushed below the first screen. The audit finds these in a real browser, with no dependencies, so an agent can check its own page before you review it, and a CI job can do the same on every change. It measures what a browser can check. Whether a screen does its job, such as the right filters, a confirmation before deleting or your business rules, is judged by an acceptance checklist. [Results](results.md) explains how the two differ.

## Run it from a terminal

```bash
node <skill folder>/scripts/audit-cli.mjs http://localhost:3000/orders --type list
```

- `<skill folder>` is where the skill is installed, such as `.claude/skills/enterprise-admin-ui`.
- The target can be a URL, an HTML file or a folder. A folder means every `.html` and `.htm` file in it and its subfolders, in alphabetical order, without `node_modules` and folders whose name starts with a dot. A relative path is read from the folder you run the command in.
- `--type` names the page type: `list`, `detail`, `form`, `dashboard`, `settings`, `wizard`, `report`, `document`, `calendar`, `board` or `tree`.
- The CLI opens the page at 1440×900 by default in an installed Chrome, Edge or Chromium and prints a score from 0 to 100. Use `--viewport 390x844` (or `--viewport 320x180` to check narrow and short reflow). Width and height are whole CSS pixels, from 1 to 10000 each, and the chosen viewport is used for every page, state and behaviour check in the run.
- Below 1024 px wide, only `table-above-fold` is skipped: a reflowed header may need more vertical space than on a desktop. The report (including the direct audit summary) names the skipped rule. Contrast, text size, numeric alignment, multi-line cells, target sizes, field names and other rules remain checked; row height is still measured for rows whose cells stay side by side, not for rows reflowed into cards with stacked cells. This changes the scope of the score: compare two results at the same viewport. It does not emulate a touch device or certify the manual reflow checklist.
- It exits with 1 on an ✗ error, a failed state or a failed check, so an agent or a CI job can act on it. It exits with 2 when a page, state or check could not run. A target that is not an HTML page, a page that shows nothing and a page without its stylesheet count as not run: nothing useful can be measured on them, so they get no score.

`--format markdown` prints a table for a pull request comment, `--format json` (or `--json`) prints data for a script, and `--format github` adds annotations and a job summary on GitHub Actions.

Run it with `--help` for every flag, including `--strict`, `--expect-text`, `--timeout` and `--no-sandbox`.

To find mistakes in the source without opening a page, use [the source scan](scan.md).

## Read a report

This is the whole report for [a customer form with the usual mistakes](../tests/fixtures/form-mistakes.html):

```text
$ node skills/enterprise-admin-ui/scripts/audit-cli.mjs tests/fixtures/form-mistakes.html --type form
tests/fixtures/form-mistakes.html  (pageType: form)
Viewport: 1440×900
Score 44/100 — 8 rule(s) violated:
✗ target-size ×2: Pointer targets are at least 24×24px, or have 24px of clear space (WCAG 2.5.8) — e.g. main > form > div.field:nth-of-type(4) > button.tiny:nth-of-type(1): 16×16px (expected ≥24×24px)
✗ icon-button-name ×1: Icon-only controls need an accessible name that names the object (aria-label="Edit invoice 1043") — e.g. div.shell > main > form > button.btn.icon: no accessible name (expected aria-label)
✗ hidden-overridden ×1: An element with the hidden attribute is still shown: toggle the `hidden` class, or add [hidden] { display: none !important } — e.g. div.shell > main > form > div.flex.notice:nth-of-type(6): display: flex (expected display: none)
✗ sticky-inert ×1: A sticky element only sticks inside a container that scrolls. Its overflow wrapper grows with the content, so the page scrolls instead and the element scrolls away: let the page scroll (no overflow on the wrapper) or give the wrapper a fixed height — e.g. div.shell > main > form > div.bar:nth-of-type(8): body > div.shell > main does not scroll (expected its scroll container scrolls)
! label-beside-field ×1: Form labels sit above their field: an inline <label> ends up beside short fields. Give it `block`, or wrap label and field in `grid gap-1.5` — e.g. input#dob: label to the left (expected label above)
! placeholder-label ×1: A placeholder alone disappears when the field has a value. Give the field a label, or an accessible name for a search control — e.g. input#reference: placeholder only (expected label or accessible name)
! input-type ×1: Email and phone fields use type="email" and type="tel": they give autofill and the right keyboard on phones — e.g. input#email: type="text" (expected type="email")
! contact-link ×1: Email addresses and phone numbers are links: `mailto:` and `tel:` (the tel: href in international form) — e.g. main > form > p > span: email as plain text (expected a mailto: link)
```

- **✗ is an error and ! is a warning.** An error makes the run exit with 1. A warning does so only with `--strict`.
- **×2** says how many places break the rule. After "e.g." comes the first of them: where it is, what was measured, and what the rule expects. Look up the name of a rule [below](#rules).
- **The score counts rules, not places.** It starts at 100. A broken ✗ rule takes off 10 points and a broken ! rule 4, however many places break it. Here four of each are broken: 4 × 10 + 4 × 4 = 56, so the score is 44. One tiny button and fifty tiny buttons cost the same, so read the counts too.
- **Fix the ✗ rules first.** They are listed first, and among them the ones about names, contrast, target size and hidden elements decide whether people can use the page at all.
- **100 is not "done".** It means that no rule a browser can measure is broken. Whether the screen does its job is for `--checks`, the checklist in `SKILL.md` and your review.

### Web components and iframes

The rules look into open shadow roots, so a page built with web components is measured as it is shown. An element in a shadow root is named with its host in front: `sl-button#save >>> button.button`.

Some parts of a page cannot be measured: an iframe, and a custom element that keeps its content in a closed shadow root. The report names each one that takes up space, so a score of 100 does not hide it:

```text
Score 100/100 — no measurable violations. Still walk the manual checklist in SKILL.md.
! Not audited: Nothing in body > main > order-map (1408×240px) could be read, as in a closed shadow root, so the score leaves it out: check it by eye
! Not audited: The iframe iframe#invoice (644×484px) shows https://docs.example.com/invoices/1043, which the score leaves out: audit that address too
```

Such a line changes no score and fails no run, also not with `--strict`. Run the audit on the address of the iframe as a page of its own, and check a closed component by eye.

Limits:
- `--states`, `--checks` and `--consistency` read the page without its shadow roots.
- A closed shadow root is not noticed when the element also shows content of the page itself.

With `--json`, the CLI prints an array with one object per page:

| Field | What it holds |
|---|---|
| `target`, `url` | the page as you named it, and the address that was opened |
| `error` | why the page could not be audited, or `null` |
| `result.viewport` | the measured CSS pixel width and height |
| `result.skippedRules` | desktop-density rules omitted at this viewport, or an empty array |
| `result.score` | 0 to 100 |
| `result.violations` | one entry per broken rule: `rule`, `severity` (`error` or `warn`), `count`, `message`, and up to five `examples`, each with `selector`, `actual` and `expected` |
| `result.summary` | the report above as one text |
| `result.metrics` | the measured values, such as `fontSizes`, `radii` and `rows`. `applicable` says for each rule how many things it looked at: 0 means the page gave it nothing to judge or the rule was intentionally skipped (see `skippedRules`) |
| `result.metrics.notAudited` | the iframes and closed shadow roots, or an empty array: `selector`, `width`, `height`, `reason` (`iframe` or `closed shadow root`), `url` (the address of an iframe, if it is known) and `message` |
| `states`, `checks` | the results of `--states` and `--checks`, or `null` |

## Pages behind a sign-in

Give the audit a session cookie, and the text a signed-in page shows, so a redirect to the sign-in page fails setup instead of being graded. A change of the hash route, such as `#/orders` to `#/login`, counts as a redirect too:

```bash
node <skill folder>/scripts/audit-cli.mjs http://localhost:3000/orders --type list --cookie-file session.txt --expect-text "Signed in as"
```

- `--cookie-file <path>` reads `name=value` cookies from a file, one per line. Lines starting with `#` are comments.
- `--cookie-env <name>` reads them from an environment variable, such as a CI secret. Separate several with `;`.
- `--cookie <name=value>` also works, but other local processes can read a command line. Use it only with a test session.

Use a test account. With a cookie, the audit sees what that user sees.

## Check the states: `--states`

On a page with mock data, add `--states`. The CLI also opens `?state=empty`, `?state=error` and `?state=loading` and checks each state:
- empty: no data rows, and an action of its own;
- error: a `role="alert"` message and Retry;
- loading: a skeleton.

## Check the behaviour: `--checks`

Add `--checks` to use the page as a person would and check the behaviour `SKILL.md` asks for:
- a search that matches nothing empties the list, says so and, on a list, changes the count. The text goes into the list's own search box, not the one in the app's header, and the result names the box. When typing changes nothing, the audit presses Enter;
- Export names its count;
- Print hides navigation and buttons and keeps the title;
- Delete opens a dialog first. A disabled Delete is skipped, and clearing a filter or the search is not a delete;
- a `role="status"` region exists.

A check the page has no control for prints `?` (not verified), never a pass. Pass check names (comma-separated: `search,export,print,confirm,live-region`) to `--require` for what the screen must do, so a missing control fails, and to `--not-applicable` for what it rules out.

`--checks` clicks Delete only with `--disposable`. Add `--disposable` only for mock data or a test copy you can reset, never for a page connected to real data: a localhost frontend can still call a production API. Without it, `? confirm` means Delete was not checked, not that it passed.

## Compare pages: `--consistency`

The same function should look and work the same on every page. To check that, give the CLI two or more pages with `--consistency`:

```bash
node <skill folder>/scripts/audit-cli.mjs --consistency orders.html customers.html invoices.html shipments.html
```

```text
Page        Pagination                 Filter bar                    Page header
orders      range, size, prev/next     search left, status tabs      h1 20px, breadcrumb, action right
customers   range, size, prev/next     search left, status tabs      h1 20px, breadcrumb, action right
invoices    range, size, prev/next     search left, status chips     h1 20px, breadcrumb, action right
shipments   load more              ✗   search right              ✗   h1 24px, action right             ✗

✗ Pagination: shipments differs from the pattern 3 of 4 pages share (range, size, prev/next)
✗ Filter bar: shipments differs from the pattern 3 of 4 pages share (search left, status tabs)
✗ Page header: shipments differs from the pattern 3 of 4 pages share (h1 20px, breadcrumb, action right)

1 of 4 pages differs. ✗ differs from the pattern most pages share
```

These four pages are in `tests/fixtures/consistency/`. A target can be a URL, an HTML file or a folder, as for the audit.

It audits nothing. For each page it reads three patterns:
- **pagination:** range or total, page size, page numbers, Previous/Next, Load more, and whether the pager sits above or below the table;
- **filter bar:** which side the search box is on, a status filter as tabs, chips or a select, and other filters inline or in a panel;
- **page header:** heading level and size, a breadcrumb, and where the primary action sits.

The pattern most pages share is the shared one, and a page that differs from it is marked ✗. When no pattern is shared by more than half the pages, it says so and marks every page that disagrees with ≠, without picking one. Then choose one pattern in `DESIGN.md` › Shared patterns and move every page to it.

It exits with 1 when a page differs, and with 2 when a page or pattern could not be read. `--json` prints each page's signatures and, for each pattern, `status` (`same`, `differs`, `split`, `not_compared` or `unreadable`) and the pages in `shared`, `differs`, `absent` and `unreadable`. It takes `--cookie`, `--cookie-file`, `--cookie-env`, `--expect-text`, `--timeout`, `--browser` and `--no-sandbox`, but none of the audit flags.

Limits:
- Tabs and chips count as one kind of status filter. A part that one page lacks, such as a status filter or a header action, is not compared, since a list with one status needs no status filter.
- A page without the pattern shows `none` and is not compared: a settings page has no pager. So a list that lost its pager is not caught here.
- Only records in a `table`, `role="table"` or `role="grid"` are read. A list of cards shows `none` for pagination and filter bar.
- Status badges, dates and row height are not compared.

## In CI: the GitHub Action

The repository is also a GitHub Action. Start your app in an earlier step, then add one step:

```yaml
- uses: vietIT2002/enterprise-admin-ui@v0.9.0
  with:
    targets: http://localhost:3000/orders http://localhost:3000/customers
    type: list
```

- The step fails on an ✗ error, like the CLI. Add `strict: true` to fail on warnings too.
- `states: true` and `checks: true` turn on `--states` and `--checks`. `require`, `not-applicable`, `disposable` and `expect-text` work as the flags do. `args` takes any other flag, such as `--timeout 120`. `states`, `checks`, `disposable` and `strict` take `true` or `false`; anything else stops the step before it audits.
- `scan: src` also runs [the source scan](scan.md) on a folder of the checkout, and `scan-args` takes its options. With `scan` alone, no app has to run.
- Each finding shows as an annotation, and the run page gets a summary with every page and rule.
- For pages behind a sign-in, pass `cookie: ${{ secrets.AUDIT_COOKIE }}`. The action hands it to the audit through an environment variable, never on a command line.
- It uses the runner's Chrome. It needs Node.js 22 or later and sets up Node.js 24 when the runner has an older one.
- `@v0.9.0` pins this release, so a later change to the audit cannot fail your build on its own. `@main` follows the latest changes, including ones not yet released.

Without GitHub, run `audit-cli.mjs` from a copy of the skill folder in any CI that has Node.js and Chrome.

## In a browser console or with Playwright

Inject `scripts/audit.js` and run `enterpriseAdminAudit({ pageType: 'list' })`. With Playwright, use `page.addScriptTag({ path })`, then `page.evaluate(...)`.

## What runs on your machine

The skill asks your agent to run `audit-cli.mjs` before it hands a page back. Here is what that does.

- **The source scan.** `scan.mjs` only reads the files and folders you name and prints what it finds. It starts no browser, opens no connection and changes no file, and it skips `node_modules` and build folders.
- **The browser.** It starts your installed Chrome, Edge or Chromium in headless mode, with a new empty profile in the temp folder. The profile is deleted when the run ends. A profile left by a run that was killed is deleted by a later run after a day. Your own browser profile, cookies and extensions are never used.
- **The network.** `audit.js` and `audit-cli.mjs` send nothing to any address of their own: no telemetry and no update check, and the browser's background traffic (updates, sync, translation) is turned off. The page you audit loads whatever it loads, as it would in your browser.
- **Your data.** Results go to the terminal, or to stdout with `--json`. Nothing is uploaded and no other file is written.
- **Clicks.** Without `--checks`, the audit only reads the page. `--checks` types a search that matches nothing, presses Enter in that box when typing changes nothing (unless Enter would click a button that does not search), reads the Export label without clicking it, and switches to print view. It clicks Delete only with `--disposable`, and then blocks every request that click sends with a method other than GET, HEAD or OPTIONS. Use `--disposable` only with mock data or a test copy.
- **The sandbox.** Chrome's sandbox stays on. On Linux the audit turns it off only where it cannot start: as root, in a container or on CI. `--no-sandbox` turns it off by hand.
- **The page templates.** `assets/templates/*.html` are prototypes to start from. They link `templates.css` from their folder, which styles them without Internet access, and also load Tailwind from `cdn.tailwindcss.com`, so a copy opened elsewhere keeps its styles. Opening one online contacts that CDN. Your project's own build replaces both.

## Rules

The audit has 27 rules. ✗ marks an error and ! a warning. A rule applies to every page type unless its entry says otherwise. All of them look only at what is rendered: a closed dialog, a hidden tab or a menu that is not open is not judged, so audit an address that opens it.

A rule can be wrong about your page. If so, please [report it](https://github.com/vietIT2002/enterprise-admin-ui/issues/new?template=false-positive.yml).

### Text

#### font-size-base
✗ The size that most text on the page has, and the size that most text in table cells has, is 13 or 14 px. People read these screens all day: 12 px is tiring, and 16 px shows fewer records. Set 14 px on the page (`text-sm`) and keep 12 px for labels and captions. Badges and the second line of a cell do not count, and a few words in another size are not reported.

#### type-scale
! At most 6 font sizes and 2 font families, not counting monospace. With more, size no longer tells what matters. Merge sizes that are 1 or 2 px apart. A size that less than 0.5% of the text uses is ignored.

#### text-contrast
✗ Text has a contrast of at least 4.5:1 with its background, or 3:1 from 24 px (18.66 px bold). Below that, many people cannot read it, above all grey text on grey. Use a darker shade: `slate-600` instead of `slate-400`. Disabled controls are left out. Text on a box that lies behind it, such as the fill of a progress bar, is compared with that box. Over a picture or a gradient, or partly over such a box, the colour cannot be known, so that text is not judged: `metrics.contrast.unknown` counts it.

#### uppercase-text
! Labels, column headers and buttons are in sentence case, not set in capitals by CSS. Capitals are slower to read and look like a template. Remove `uppercase` and `tracking-wide`. Abbreviations that are typed in capitals, such as VAT, are fine.

### Tables

#### table-row-height
✗ A row with one line of text is 32 to 48 px high, and a row with two lines at most 64 px. Lower rows are hard to click and to follow, and higher ones show too few records. Set the height once for the table: 40 px, or 32 px for a compact view. A row without a record, such as "No orders match" or the spacer of a virtual list, is left out. Below 1024 px, a record whose visible cells are stacked vertically into a card is also left out of the row-height rule, but not the other table checks.

#### table-row-two-line
! At least half of the rows stack two or more lines in a cell, so the screen shows about half as many records. Move the second line into its own column or to the detail page. A few rows with two lines are fine.

#### numeric-align
✗ Numbers in a table end at the right edge of their column, and so does the column's header. Then the digits line up, and a large amount looks large. Put `text-right` on the cell and on its header. Years, dates, phone numbers and codes such as `1043` are not treated as numbers. A column whose numbers share another right edge, because of a badge, a link's padding or an icon, passes too. The value of a select, such as a VAT rate, is the content of a field and is not measured. Totals count as well, in `<tfoot>` and in rows with a `colspan`; one below badges may end at the edge of its own cell. A count below a column of text, such as the people on a shift, is no total, unless the header is right-aligned. The header of a column is the lowest one above it, so with Amount over Net and Tax, those two are compared with their numbers.

#### tabular-nums
✗ Numbers in a table use digits of equal width, so that they line up. Put `tabular-nums` on the table. A monospace font passes too.

#### table-above-fold
✗ On a list page at desktop widths, the first table starts within the first viewport (900 px by default). People open a list for its records, and KPI cards or a greeting push them away. Move the figures into the status tabs or one line of text. With `--type list` this is an error, without a type a warning, and other page types are not checked.

#### pagination
! On a list page, the pager shows the range and the total ("1–25 of 128") and lets people choose the rows per page, and records do not end in "Load more". People need to know how much there is and to get back to where they were. Only `--type list` is checked. A list without a pager is not reported, since everything may fit on one page. If your API can only page by cursor, keep your pager and write the reason in `DESIGN.md`.

#### row-header
! In a table of labels and values, such as the lines of a payslip, each label is a `<th scope="row">`. Then a screen reader reads the label with its value. Tables with column headers or with form controls are left out.

### Controls and fields

#### icon-button-name
✗ Every button, link, menu item and tab has a name. An icon alone is read as "button". Add an `aria-label` that names the object: "Edit invoice 1043", not "Edit". The rule checks that there is a name, not that it is a good one.

#### field-name
✗ Every checkbox, switch, select and field has a name, from a `<label>` or an `aria-label`. Without one, a screen reader says "checkbox, not checked" on every row. For the checkbox of a row, name the record: "Select order SO-1043". Fields with a placeholder belong to the next rule.

#### placeholder-label
! A field has more than a placeholder. The placeholder disappears as soon as someone types, and then nobody can check what the field was for. Add a label, or an `aria-label` for a search box.

#### slot-name
! Free slots in a calendar or a booking grid say which slot they are: "Book Tue 11/11/2026, 09:00". Forty buttons that all say "Free" cannot be told apart. Only two or more slots with the same words are checked.

#### target-size
✗ Buttons, links and fields are at least 24 × 24 px, or have that much clear space around them: a 24 px circle on the centre of a smaller one meets no other target, nor the circle of another small one ([WCAG 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)). So 16 px buttons need 8 px between them. Closer together, they get the wrong click. Give icon buttons 32 px (`size-8`). Links inside a sentence are left out, and a label counts as part of its field.

#### input-type
! A field for an e-mail address has `type="email"`, and one for a phone number `type="tel"`. Then the browser can fill it in, and a phone shows the right keyboard. The rule reads the label, `aria-label`, `autocomplete`, `name` and `id`. "Email subject" and "Email or phone" are left alone.

#### contact-link
! An e-mail address or a phone number in the content is a `mailto:` or `tel:` link, so that one click writes or calls. Only text that is nothing but one address or number is checked, and navigation and menus are left out.

#### label-beside-field
! Labels stand above their fields. A `<label>` without `block` ends up beside a short field, and the form loses its left edge. Checked with `--type form`, `settings` and `wizard`, and inside a `<form>` when no type is given. Toolbars, search boxes and tables are left out.

### Layout

#### single-primary-action
✗ The page header has one filled button at most. Two of them compete, and people stop to think which one is meant. Make the others secondary, or put them in an overflow menu. A selected segment, such as "7 days", is not counted. When the audit picks the wrong part of the page as header, mark yours with `data-page-header`.

#### hidden-overridden
✗ An element with the `hidden` attribute is not visible. A class such as `flex` or `grid` wins over the attribute, and then an empty state or a dialog shows on every page load. Toggle a `hidden` class instead, or add `[hidden] { display: none !important; }`.

#### sticky-inert
✗ or ! A sticky header or bar really sticks. When a wrapper around it has `overflow-auto` but grows with its content, the page scrolls instead, and the bar scrolls away. Let the page scroll, or give the wrapper a fixed height. It is an error for a bar at the bottom that holds buttons, because Save is then out of sight, and a warning otherwise. Only vertical sticking is checked.

#### radius-scale
✗ or ! No corner is rounder than 8 px (error), and the page uses at most 3 different radii (warning). Use 4 px for controls, 6 px for cards and 8 px for dialogs. Pills and circles are not counted.

### Template look

These make a screen look generated. Each one also costs something in daily work: contrast, calm or space.

#### no-gradient
✗ Surfaces and text have flat colours. Text over a gradient has a different contrast at each end. Charts and progress bars that are drawn with hard colour stops are fine.

#### no-backdrop-blur
✗ No frosted glass. What moves behind it makes the text on it harder to read. Use an opaque surface with a 1 px border.

#### surface-shadow
! Cards and panels have a 1 px border instead of a drop shadow. A shadow says "this floats above the page", so keep it for menus, dialogs and toasts, which are left out here.

#### emoji-icon
✗ Navigation, buttons and headings have icons from one set, not emoji. Emoji look different on every system, and a screen reader reads their name aloud.
