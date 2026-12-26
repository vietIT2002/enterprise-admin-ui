# The audit

[README](../README.md) · [The source scan](scan.md) · [Results](results.md)

A page can look finished and still be hard to use: text too small to read, low contrast, numbers that do not line up, a table pushed below the first screen. The audit finds these in a real browser, with no dependencies, so an agent can check its own page before you review it, and a CI job can do the same on every change. It measures what a browser can check. Whether a screen does its job, such as the right filters, a confirmation before deleting or your business rules, is judged by an acceptance checklist. [Results](results.md) explains how the two differ.

## Run it from a terminal

```bash
node <skill folder>/scripts/audit-cli.mjs http://localhost:3000/orders --type list
```

- `<skill folder>` is where the skill is installed, such as `.claude/skills/enterprise-admin-ui`.
- The target can be a URL or an HTML file. A relative file path is read from the folder you run the command in.
- `--type` names the page type: `list`, `detail`, `form`, `dashboard`, `settings`, `wizard`, `report`, `document`, `calendar`, `board` or `tree`.
- The CLI opens the page at 1440×900 in an installed Chrome, Edge or Chromium and prints a score from 0 to 100.
- It exits with 1 on an ✗ error, a failed state or a failed check, so an agent or a CI job can act on it. It exits with 2 when a page, state or check could not run. A target that is not an HTML page, a page that shows nothing and a page without its stylesheet count as not run: nothing useful can be measured on them, so they get no score.

`--format markdown` prints a table for a pull request comment, `--format json` (or `--json`) prints data for a script, and `--format github` adds annotations and a job summary on GitHub Actions.

Run it with `--help` for every flag, including `--strict`, `--expect-text`, `--timeout` and `--no-sandbox`.

To find mistakes in the source without opening a page, use [the source scan](scan.md).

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

These four pages are in `tests/fixtures/consistency/`. A target can be a URL or an HTML file, as for the audit.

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
- uses: vietIT2002/enterprise-admin-ui@v0.8.0
  with:
    targets: http://localhost:3000/orders http://localhost:3000/customers
    type: list
```

- The step fails on an ✗ error, like the CLI. Add `strict: true` to fail on warnings too.
- `states: true` and `checks: true` turn on `--states` and `--checks`. `require`, `not-applicable`, `disposable` and `expect-text` work as the flags do. `args` takes any other flag, such as `--timeout 120`. `states`, `checks`, `disposable` and `strict` take `true` or `false`; anything else stops the step before it audits.
- `scan: src` also runs [the source scan](scan.md) on a folder of the checkout, and `scan-args` takes its options. With `scan` alone, no app has to run. This input is on `@main` and not in a release yet.
- Each finding shows as an annotation, and the run page gets a summary with every page and rule.
- For pages behind a sign-in, pass `cookie: ${{ secrets.AUDIT_COOKIE }}`. The action hands it to the audit through an environment variable, never on a command line.
- It uses the runner's Chrome. It needs Node.js 22 or later and sets up Node.js 24 when the runner has an older one.
- `@v0.8.0` pins this release, so a later change to the audit cannot fail your build on its own. `@main` follows the latest changes, including ones not yet released.

Without GitHub, run `audit-cli.mjs` from a copy of the skill folder in any CI that has Node.js and Chrome.

## In a browser console or with Playwright

Inject `scripts/audit.js` and run `enterpriseAdminAudit({ pageType: 'list' })`. With Playwright, use `page.addScriptTag({ path })`, then `page.evaluate(...)`.

## What runs on your machine

The skill asks your agent to run `audit-cli.mjs` before it hands a page back. Here is what that does.

- **The browser.** It starts your installed Chrome, Edge or Chromium in headless mode, with a new empty profile in the temp folder. The profile is deleted when the run ends. A profile left by a run that was killed is deleted by a later run after a day. Your own browser profile, cookies and extensions are never used.
- **The network.** `audit.js` and `audit-cli.mjs` send nothing to any address of their own: no telemetry and no update check, and the browser's background traffic (updates, sync, translation) is turned off. The page you audit loads whatever it loads, as it would in your browser.
- **Your data.** Results go to the terminal, or to stdout with `--json`. Nothing is uploaded and no other file is written.
- **Clicks.** Without `--checks`, the audit only reads the page. `--checks` types a search that matches nothing, presses Enter in that box when typing changes nothing (unless Enter would click a button that does not search), reads the Export label without clicking it, and switches to print view. It clicks Delete only with `--disposable`, and then blocks every request that click sends with a method other than GET, HEAD or OPTIONS. Use `--disposable` only with mock data or a test copy.
- **The sandbox.** Chrome's sandbox stays on. On Linux the audit turns it off only where it cannot start: as root, in a container or on CI. `--no-sandbox` turns it off by hand.
- **The page templates.** `assets/templates/*.html` are prototypes to start from. They link `templates.css` from their folder, which styles them without Internet access, and also load Tailwind from `cdn.tailwindcss.com`, so a copy opened elsewhere keeps its styles. Opening one online contacts that CDN. Your project's own build replaces both.

## What it measures

- type size and scale;
- radius;
- row height and stacked rows;
- numeric alignment and tabular figures;
- a table pushed below the first screen on list pages;
- list pagination: a pager that lacks the range or total, or lacks a page-size select, or "Load more" below a record list;
- control names and target size;
- a field whose only label is its placeholder;
- text contrast;
- gradients, glass and card shadows;
- ALL-CAPS labels;
- emoji icons;
- primary actions per header;
- hidden elements that a `flex` or `grid` class keeps visible;
- sticky bars and headers that never stick, because their overflow wrapper grows with the content instead of scrolling;
- form labels beside their field instead of above it, and email or phone fields without `type="email"` or `type="tel"`;
- email addresses and phone numbers shown as plain text instead of `mailto:` and `tel:` links;
- label–value tables, such as payslip lines, whose labels are `<td>` instead of `<th scope="row">`;
- free slots in a calendar or booking grid that all read "Free" without their date or time.
