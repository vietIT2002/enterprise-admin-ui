# enterprise-admin-ui

**English** · [Tiếng Việt](README.vi.md) · [简体中文](README.zh-CN.md)

**Admin screens that work on day one.** enterprise-admin-ui is an Agent Skill for Claude Code, Codex, Cursor and GitHub Copilot that teaches your coding agent how mature business software behaves. Use it for admin panels, back-office tools, ERP, CRM and other screens behind a login.

[![CI](https://github.com/vietIT2002/enterprise-admin-ui/actions/workflows/ci.yml/badge.svg)](https://github.com/vietIT2002/enterprise-admin-ui/actions/workflows/ci.yml) ![License: MIT](https://img.shields.io/badge/license-MIT-blue) ![Version 0.8.0](https://img.shields.io/badge/version-0.8.0-blue)

[![The same orders page from the same prompt and the same data. Without the skill: KPI cards above the table and ALL-CAPS column headers. With the skill: status tabs with counts, the result count with its total, sentence-case headers, row selection and Export](docs/img/same-data-orders-1-first-screen.png)](https://vietit2002.github.io/enterprise-admin-ui-benchmark/?suite=v070)

Install it from your project folder:

```bash
npx skills add vietIT2002/enterprise-admin-ui
```

On Windows PowerShell, run `npx.cmd skills add vietIT2002/enterprise-admin-ui --copy`. [Other ways to install](#install)

Then try a prompt:

```text
/enterprise-admin-ui Build the orders list page for our ERP: filters, bulk actions, pagination
/enterprise-admin-ui Review app/orders/page.tsx
/enterprise-admin-ui Apply this skill to the whole app and keep our brand colour
```

[See every screen without and with the skill](https://vietit2002.github.io/enterprise-admin-ui-benchmark/?suite=v070). More moments from the orders page above: [a search with no results](docs/img/same-data-orders-2-no-results.png) and [deleting an order](docs/img/same-data-orders-3-delete.png).

## See it work

The request was one line: *Build the orders list page for our ERP: filters, bulk actions, pagination.* With the skill and a file of 128 fictional orders, Claude Sonnet 5.6 built this page. The recording shows the page as it is:

[![An orders page in use. A search without a match offers Clear filters. Selecting the page offers all 128 orders. Cancelling them asks first and names how many change. Filters stay in the address](docs/img/orders-demo.gif)](https://vietit2002.github.io/enterprise-admin-ui-benchmark/video/)

**[Watch the video](https://vietit2002.github.io/enterprise-admin-ui-benchmark/video/)** (5 minutes, narration and subtitles in English): what is in the skill, how to install it, what the checks find, and where it does not help.

## Try it on the screens you have

The skill's source scan runs without installing anything. Point it at the folder with your screens (HTML, JSX, TSX, Vue, Svelte, Angular or server templates):

```bash
npx -y github:vietIT2002/enterprise-admin-ui scan src
```

It names the line and the fix. This is part of what it says about [a 36-line first draft of an orders page](tests/fixtures/scan/OrdersPage.tsx):

```text
data
  ! OrdersPage.tsx:26 — delete-without-confirm — Open a dialog that names the record and the consequence, with focus on Cancel, or delete at once and offer Undo
states
  ! OrdersPage.tsx:8 — missing-state — Add the missing states: error (what failed, with Retry); loading (skeleton rows); empty (what belongs here, with its next action)
a11y
  ✗ OrdersPage.tsx:26 — icon-button-name — Name it after its object: aria-label="Edit order DH-1043"
```

It reads your files and sends nothing anywhere. On Windows PowerShell, use `npx.cmd`. [Every rule and option](docs/scan.md)

## Measured, not claimed

- **Blind result:** 27% → 60% of what each screen needed, without and with the skill, on 12 screens it was never tuned for (Claude Sonnet 5.5, skill v0.7.0, three pages per screen; 57–63% across the three page sets). That is more than double, but about 40% of what a screen needs is still missing, so review what it builds. The checklists were written independently and the pages reviewed blind. [How it was measured](docs/results.md#two-kinds-of-numbers)
- **On a newer model:** Claude Sonnet 5.6 gets more right on its own. In a small blind check on three screens that no change to the skill was based on, its pages met 60% of the checklist without the skill and 80% with it. That is one page per screen, so take it as a hint. [Details](docs/results.md#a-small-check-on-a-newer-model)
- **Consistency result:** on a five-page test app, version 0.7.0 of the skill kept pagination and the filter bar the same on every page in 8 of 8 runs, four of them on a variant with its own theme; an earlier version of the skill did in 0 of 4. All six shared patterns, the page header included, matched in 7 of 8. Measured on 2026-12-09 with one model, one test app and its variant, and a grader the project built. [Details and limits](docs/results.md#consistency-across-pages)
- **Limits:** the skill does not know your business. On the same 12 screens, rules the prompt did not state, such as statutory payroll deductions, went from 33% to 46%. When the prompt states them, the skill applies them: six stated rules on two screens appeared on 3 of 3 pages each. Put them in your prompt or in the Business rules section of `DESIGN.md`. [Where it helps, and where it cannot](docs/results.md#where-it-helps-and-where-it-cannot)

**Contents:** [What changes](#what-changes-in-your-screens) · [Install](#install) · [Use it](#use-it) · [How it works](#how-it-works) · [How it compares](#how-it-compares) · [FAQ](#faq) · [Documentation](#documentation) · [Contributing](#contributing)

## What changes in your screens

| Common in a first draft | With the skill, your users get |
|---|---|
| A table with a search box and nothing else | Filters with removable chips, and a result count that follows them ("12 of 48 orders"), so they always know what they are looking at |
| A form that throws away the input when saving fails | Errors next to each field, focus on the first field to fix, a summary at the top when there are three or more errors, and everything they typed still there |
| A Delete button that deletes at once | A confirmation that names the record and what happens to it, before anything is lost |
| A blank area while loading, and nothing when the request fails | A skeleton while loading, an error with Retry, and an empty state that offers the next action |
| Small grey ALL-CAPS labels and KPI tiles on every page | Readable 14px text in sentence case, and the table in the first screen, where the work starts |

By theme, measured with v0.5.8 on 12 blind-reviewed screens: empty, loading and error states 12% → 59%; search, filters and counts 16% → 54%; a confirmation before deleting 25% → 63%. [Source](docs/results.md#where-it-helps-and-where-it-cannot)

## Install

Open a terminal in your project folder and run the command for your system. The `skills` CLI needs Node.js 22.20 or later. It asks which agents to install for and puts the skill in each agent's folder.

**macOS / Linux** (Terminal):

```bash
npx skills add vietIT2002/enterprise-admin-ui
```

**Windows** (PowerShell):

```powershell
npx.cmd skills add vietIT2002/enterprise-admin-ui --copy
```

- Use `npx.cmd`, not `npx`. PowerShell's default policy blocks `npx.ps1` with "running scripts is disabled on this system". In Command Prompt, `npx` works.
- `--copy` writes real files. Without it, an install for several agents links them with a junction to an absolute path, which breaks when the project moves or is cloned.

<details>
<summary><b>Flags, every project, updates, removing</b></summary>

Useful flags, the same on every system:
- `-a claude-code` picks the agent without the prompt (also `codex`, `cursor`, `github-copilot`, `antigravity` …), and `-y` skips confirmations.
- `-g` installs into your user folder for every project, instead of this project only.

For example, Claude Code in every project:

```bash
# macOS / Linux
npx skills add vietIT2002/enterprise-admin-ui -g -a claude-code -y
```

```powershell
# Windows
npx.cmd skills add vietIT2002/enterprise-admin-ui -g -a claude-code -y --copy
```

To update later, run `npx skills update` (`npx.cmd skills update` on Windows). To remove the skill, run `npx skills remove enterprise-admin-ui`, with `-g` if you installed it for every project.

</details>

<details>
<summary><b>Manual install (any agent)</b></summary>

Copy the folder `skills/enterprise-admin-ui` into your agent's skills folder (see the table). These commands install it for Claude Code in the current project; for another agent, replace `.claude/skills` with its folder.

macOS / Linux:

```bash
T=$(mktemp -d)
git clone --depth 1 https://github.com/vietIT2002/enterprise-admin-ui.git "$T"
mkdir -p .claude/skills && cp -R "$T/skills/enterprise-admin-ui" .claude/skills/
```

Windows (PowerShell):

```powershell
$t = Join-Path $env:TEMP ([guid]::NewGuid())
git clone --depth 1 https://github.com/vietIT2002/enterprise-admin-ui.git $t
New-Item -ItemType Directory -Force .claude\skills | Out-Null
Copy-Item -Recurse -Force "$t\skills\enterprise-admin-ui" .claude\skills\
```

Copy rather than symlink, because symlinks are unreliable on Windows.

| Agent | Project folder | User folder |
|---|---|---|
| Claude Code | `.claude/skills/` | `~/.claude/skills/` |
| Codex | `.agents/skills/` | `~/.agents/skills/` |
| Cursor | `.agents/skills/` or `.cursor/skills/` | `~/.agents/skills/` or `~/.cursor/skills/` |
| GitHub Copilot | `.github/skills/` or `.agents/skills/` | `~/.copilot/skills/` |
| Antigravity | `.agents/skills/` | `~/.gemini/config/skills/` |
| Kiro | `.kiro/skills/` | `~/.kiro/skills/` |

</details>

<details>
<summary><b>Plugins and other installers</b></summary>

Claude Code plugin marketplace:

```text
/plugin marketplace add vietIT2002/enterprise-admin-ui
/plugin install enterprise-admin-ui@enterprise-admin-ui
```

GitHub CLI 2.90 or later (`gh skill` is in public preview). It installs for GitHub Copilot by default; add `--agent claude-code`, `--agent cursor` and so on for other agents:

```bash
gh skill install vietIT2002/enterprise-admin-ui enterprise-admin-ui
```

Kiro: import from GitHub with the skill folder URL `https://github.com/vietIT2002/enterprise-admin-ui/tree/main/skills/enterprise-admin-ui`.

Codex plugin marketplace (tested with Codex CLI 0.175):

```bash
codex plugin marketplace add vietIT2002/enterprise-admin-ui
codex plugin add enterprise-admin-ui@enterprise-admin-ui
```

Not yet tested end to end (the manifest follows the published format):

```bash
agy plugin install https://github.com/vietIT2002/enterprise-admin-ui
```

</details>

<details>
<summary><b>Always-on rules (AGENTS.md, Cursor, Copilot)</b></summary>

Skills load when the agent decides they apply. To keep the core rules in every session, paste a generated snippet into your project:

| File | Paste into |
|---|---|
| [`adapters/AGENTS.snippet.md`](adapters/AGENTS.snippet.md) | `AGENTS.md` or `CLAUDE.md` |
| [`adapters/cursor/enterprise-admin-ui.mdc`](adapters/cursor/enterprise-admin-ui.mdc) | `.cursor/rules/` (it uses `alwaysApply: true`) |
| [`adapters/copilot-instructions.snippet.md`](adapters/copilot-instructions.snippet.md) | `.github/copilot-instructions.md` |

</details>

## Use it

After installing, open the project in your agent and start a new session so the agent finds the skill. Then type:

| Agent | Type in the chat |
|---|---|
| Claude Code | `/enterprise-admin-ui` and your request (installed as a plugin: `/enterprise-admin-ui:enterprise-admin-ui`) |
| Codex | `$enterprise-admin-ui` and your request, or pick it from `/skills` |
| Cursor | `/enterprise-admin-ui` in Agent chat |
| GitHub Copilot in VS Code | `/enterprise-admin-ui` in chat |
| Antigravity, Kiro and others | Your request, plus "use the enterprise-admin-ui skill" |

Examples:

```text
/enterprise-admin-ui Build the orders list page for our ERP: filters, bulk actions, pagination
/enterprise-admin-ui Build the customer create/edit form with validation and Save draft
/enterprise-admin-ui Review app/orders/page.tsx
/enterprise-admin-ui Apply this skill to the whole app and keep our brand colour
```

- **Build a screen:** name the screen and its data. In a project with several screens, the skill first creates `DESIGN.md` from your answers or the code, and later screens follow it.
- **The whole app:** ask it to apply the skill to the whole app, or to redesign it. It records the decisions in `DESIGN.md`, moves every screen to one pager, filter bar and page header, and replaces template-tell values in your own theme (dark sidebar, gradients, card shadows) while keeping your brand colour. The reply lists what it replaced.
- **Review:** ask it to "review" or "audit". It lists findings as `path:line — rule — fix`, grouped by level (`data`, `states`, `a11y`, `layout`, `tells`), and changes code only when you ask for fixes.
- **No command needed:** in Claude Code and in Codex, the skill loaded on its own for 20/20 management-screen prompts. It stayed off, as intended, for all 10 landing-page prompts ([how this was tested](docs/results.md#triggering-on-its-own)). Cursor and Copilot are not measured yet. Name the skill to be sure.

| Agent | Installs with | Loads on its own | Runs the audit | Tested |
|---|---|---|---|---|
| Claude Code (Sonnet 5.5) | `npx skills add`, plugin | 20/20 admin, 0/10 landing | Yes | 2026-11-05, 2026-12-10 |
| Codex CLI 0.175 (gpt-6.1-sol) | `npx skills add`, plugin | 20/20 admin, 0/10 landing | Yes. In Codex's Windows sandbox the browser exited on the first run in both reviews; a second run worked in one | 2026-12-10 |
| Cursor | Not tested | Not measured | Not tested | |
| GitHub Copilot | Not tested | Not measured | Not tested | |

## How it works

**One set of decisions for the whole app.** In a project with several screens, the skill starts from `DESIGN.md`: product, roles, locale, status names, accent and the business rules your screens must apply. When a task covers two or more screens, it chooses one pager, filter bar, page header, status badge, date format and table row, builds each once and moves every screen to it. A screen that needs a different pattern gets a written reason in `DESIGN.md`.

**A recipe for each page type.** List, record detail, create/edit form, dashboard, settings, wizard and CSV import, reports and printable documents, calendars, boards and trees, plus roles, permissions and approvals. Each recipe says what the screen contains, and in what order.

**States and saving.** Every list and section that shows data gets an empty state with its next action, a skeleton while loading, and an error with Retry. Forms validate each field as people leave it, keep their input when saving fails, and warn before unsaved changes are lost.

**A scan that names the line.** `scan.mjs` reads HTML, JSX, TSX, Vue, Svelte, Angular templates and CSS, and points at mistakes as `path:line — rule — fix`: a Delete that asks nothing, a table without an error state, an icon button without a name. It needs no browser and no install, and it writes SARIF and GitHub annotations for CI. See [the source scan](docs/scan.md).

**An audit to check the result.** The skill ships a browser audit with no dependencies. `audit.js` has [27 rules](docs/audit.md#rules) for what a browser can check, such as text size, contrast, alignment, row height and template tells, and scores each page from 0 to 100. The skill has the agent run it before handing a page back, and a GitHub Action runs it in CI. See [the audit](docs/audit.md), which also lists what it runs on your machine.

<details>
<summary><b>What's inside</b></summary>

```
skills/enterprise-admin-ui/
├─ SKILL.md            270 lines: workflow, page recipes, states, saving, tables, foundations, Review mode
├─ references/         19 files, loaded only when the task needs them
├─ scripts/scan.mjs    source scan: finds mistakes by file and line, no browser and no dependencies, 34 rules
├─ scripts/audit.js    dependency-free browser audit, 27 rules, score 0–100
├─ scripts/audit-cli.mjs  runs the audit from a terminal in headless Chrome or Edge, no dependencies; --states and --checks test the states and behaviour, --consistency compares pages
└─ assets/
   ├─ templates/           optional list, detail and form pages; templates.css styles them offline
   ├─ tokens.css           shadcn-compatible tokens, light and dark, Tailwind v4 @theme
   └─ DESIGN.template.md   per-project decision file (Google design.md format)
```

| File | Covers |
|---|---|
| `tables.md` | density, alignment, sorting, selection, pagination, inline edit |
| `filters-search.md` | filter bars, chips, saved views, search, URL state |
| `forms.md` | layout, validation, save models, line items, unsaved changes |
| `feedback-states.md` | empty, loading and error states, toasts vs banners, confirmations, long jobs |
| `permissions-audit.md` | roles, approvals, audit history, status vocabulary |
| `navigation-layout.md` | app shell, sidebar, page header, breadcrumbs, settings navigation |
| `icons.md` | Icon set, which controls carry an icon, action–icon map, icon fonts |
| `dashboards-charts.md` | operational dashboards, KPI tiles, chart choice |
| `tokens.md` | applying tokens in shadcn, Tailwind v3/v4 or plain CSS |
| `data-formatting.md` | numbers, money, dates, time zones, empty values, profiles for nine locales |
| `bulk-import-export.md` | select all matching, partial failures, CSV import, export |
| `accessibility.md` | WCAG 2.2 AA checklist for admin screens |
| `anti-patterns.md` | 24 "AI template" tells, each with its fix and a way to detect it |
| `react-shadcn.md` | TanStack Table, react-hook-form + zod, URL state, shadcn Sidebar |
| `component-libraries.md` | Ant Design, MUI Data Grid, Vue with Element Plus and Angular Material settings for tables, pagination, forms, states and confirmations |
| `reports-print.md` | reports (periods, comparisons, totals, export) and printable documents (invoices, payslips) |
| `calendars.md` | leave, shift and booking calendars: week start, multi-day bars, coverage, keyboard grid |
| `boards.md` | Kanban boards: columns and limits, moving cards without dragging, side-panel details |
| `trees.md` | trees and split views: chart of accounts, org charts, categories |

</details>

## Scope and your design system

The skill covers screens behind a login: admin panels and back-office tools; ERP, CRM, HRM, accounting, inventory and POS back-office; internal tools and B2B SaaS app screens. It is not for landing pages or marketing sites. For those, use an aesthetics skill such as `frontend-design`.

If your project already has a design system, the skill keeps your components and tokens and applies the layout, state and behaviour rules. When you apply it to the whole app or ask to redesign the whole app, it replaces template-tell values in a theme your project defines itself (dark sidebar, gradients, card shadows, oversized radius), keeps your accent and brand colours, and lists what it replaced.

## How it compares

Based on each skill's repository as of 2026-12-27.

| Skill | Focus | Management-screen workflow |
|---|---|---|
| `anthropics/skills` · `frontend-design` | Distinctive, intentional visual design | Not its goal |
| `nextlevelbuilder/ui-ux-pro-max-skill` | Searchable UI/UX design data for 23 stacks | Light (form and state rules, one row on bulk actions, paging and permission tips for some stacks; no approvals or audit history) |
| `Leonxlnx/taste-skill` | Websites, with a style for web dashboards | Light (one paragraph on dashboards) |
| `vercel-labs/web-interface-guidelines` | Rules for reviewing interface code | Partial (labels, focus, unsaved changes, confirmations, URL state, `Intl` formats; no bulk actions, roles, approvals, import or print) |
| `pbakaus/impeccable` | Design commands and a detector for source and pages (63 rules), an "Operate" mode for app screens | Partial (states, pagination, locale formats; no bulk actions, audit log or approvals) |
| `thienanblog/awesome-ai-agent-skills` · `office-web-ui-system` | Dashboards, admin, CRM/ERP and CRUD screens | Partial (page types, filter bar, tables, states; no roles, audit log, approvals or locale formatting) |
| **enterprise-admin-ui** | Deliberately unflashy business screens | Lists, filters, bulk actions, line-item forms, permissions, audit history, approvals, import, locale formatting, all states |

**On management screens** (blind, the same 12 independently written briefs, one page each, Claude Sonnet 5.5), enterprise-admin-ui v0.5.8 passed 44% of the acceptance checklist, ui-ux-pro-max 30%, impeccable 19%, frontend-design 18% and no skill 19%. These screens are this skill's home ground, and the other skills ran without their scripts. office-web-ui-system was not part of that run. [Method and data](docs/results.md#how-it-compares)

The skills work together. Use an aesthetics skill for the marketing site and this one for the app behind the login.

## FAQ

**Will it fight my design system?** No. A design system from a library or an internal kit always wins. A theme your project defines itself is kept too, apart from its template-tell values, as [Scope](#scope-and-your-design-system) describes. A `DESIGN.md` in the project records your accent, density and status vocabulary, and the skill reads it first.

**How many tokens does it cost?** `SKILL.md` is 270 lines (about 28 KB, roughly 7k tokens). References load only when the task needs them, for example `tables.md` for a table.

**What does it run on my machine, and does any data leave it?** The skill is Markdown that your agent reads. The audit it asks the agent to run starts your installed Chrome or Edge in headless mode with a throwaway profile, sends nothing to any address of its own, and prints its report in the terminal. It clicks Delete only with `--disposable`, for mock data. The page templates load Tailwind from its CDN when online; `templates.css` beside them styles them without it. [What runs on your machine](docs/audit.md#what-runs-on-your-machine)

**Does it handle my language and formats?** Formatting goes through `Intl` with the project locale. `data-formatting.md` has profiles for vi-VN, en-GB, de-DE, fr-FR, tr-TR, pt-BR, zh-CN, ja-JP and ko-KR, with money, dates, tax numbers, sorting and search. For example vi-VN: `1.250.000 ₫`, `dd/MM/yyyy HH:mm`, and a search that finds "Nguyễn" when somebody types "nguyen". Yours is missing? [Adding one](CONTRIBUTING.md#good-first-contributions) is a good first contribution.

**The installer shows a "Medium" risk. Why?** `npx skills add` shows what three scanners think. For version 0.8.0, two say safe. Snyk notes that the audit opens a page you choose and can click Delete on mock data. [What each scanner says, and what limits those two things](docs/troubleshooting.md#the-installer-shows-a-medium-risk)

**How do I update?** It depends on how you installed:
- `npx skills add`: run `npx skills update` (`npx.cmd skills update` on Windows).
- `gh skill`: run `gh skill update`.
- A plugin: it updates when the plugin version changes.
- Manual copy: copy the folder again.

See [CHANGELOG.md](CHANGELOG.md) for what changed in each version.

**Does it work without React?** Yes. The rules are stack-neutral, and the examples use React, Tailwind and shadcn/ui. `component-libraries.md` covers Ant Design, MUI, Vue with Element Plus and Angular Material, and single-file HTML with the Tailwind CDN is covered too.

## Documentation

| Page | What it answers |
|---|---|
| [The source scan](docs/scan.md) | what each rule finds, in the terminal and in CI |
| [The audit](docs/audit.md) | how to run it, pages behind a sign-in, the GitHub Action, what it does on your machine |
| [Troubleshooting](docs/troubleshooting.md) | installing, loading, scan and audit problems |
| [Results](docs/results.md) | every measurement, with its method and limits |
| [Technical design](docs/technical-design.en.md) | requirements, architecture, testing, release and operation |
| [Changelog](CHANGELOG.md) | what changed in each version |

Questions and ideas are welcome in the [discussions](https://github.com/vietIT2002/enterprise-admin-ui/discussions). [Getting help](SUPPORT.md) says where to go with what.

## Contributing

Bug reports, wrong findings, rule proposals and tool compatibility reports are welcome: [open an issue](https://github.com/vietIT2002/enterprise-admin-ui/issues/new/choose). To start with something small, pick a [good first issue](https://github.com/vietIT2002/enterprise-admin-ui/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22%20no%3Aassignee).

To change the skill, the audit or the docs, start with [CONTRIBUTING.md](CONTRIBUTING.md), which covers setup, the tests and what each kind of change needs.

## License

[MIT](LICENSE)
