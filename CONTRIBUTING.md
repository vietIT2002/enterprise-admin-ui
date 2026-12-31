# Contributing

Thanks for helping. You do not need to know the whole project to make a useful change. A small fixture, a locale or a short report all count, and each one makes the skill more reliable for the next person.

To report a problem, [open an issue](https://github.com/vietIT2002/enterprise-admin-ui/issues/new/choose) with one of the forms: bug, wrong finding, rule proposal or tool compatibility. Report a security problem privately, as [SECURITY.md](SECURITY.md) describes.

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Good first contributions

Issues labelled [good first issue](https://github.com/vietIT2002/enterprise-admin-ui/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22%20no%3Aassignee) say what is wrong, what is expected and how to tell that it is done. Leave a comment before you start, so two people do not do the same work. Without an issue in mind, these always help:

- **A locale profile.** Add one to `skills/enterprise-admin-ui/references/locales/`, in a file named after the locale: number, date and currency formats for a market you know.
- **An audit fixture for a false positive.** If the audit flagged a page wrongly, add that page as a clean fixture. See "Changing audit.js" below.
- **A tool-compatibility report.** Try the skill in Cursor or GitHub Copilot and open an issue with what worked and what did not.

## Setup

You need Node.js 22 or later.

```bash
npm install
npx playwright install chromium   # optional: without it, the fixture tests use an installed Google Chrome
npm test
```

On Windows PowerShell, use `npm.cmd` and `npx.cmd`.

To try the audit on a page: `npm run audit -- tests/fixtures/list-clean.html --type list`.

## What the tests check

| File | Checks |
|---|---|
| `tests/audit-internals.test.mjs` | The DOM-free helpers in `audit.js`: numbers, phone numbers, colours, contrast, shadows, gradients |
| `tests/audit-fixtures.test.mjs` | `audit.js` in Chromium at 1440×900 on every page in `tests/fixtures/` |
| `tests/audit-cli-unit.test.mjs` | The CLI's argument parsing, browser lookup, file URLs and exit codes |
| `tests/audit-cli.test.mjs` | `scripts/audit-cli.mjs` run as a command on the fixtures, its exit codes, and `--states` |
| `tests/audit-cli-viewport.test.mjs` | Responsive CSS, viewport reporting, skipped desktop-density rules and state/behaviour tabs at narrow widths in Chromium |
| `tests/audit-cli-checks.test.mjs` | `--checks` on pages served locally: search, export, print, delete, live regions |
| `tests/audit-cli-browser.test.mjs` | Redirects, HTTP errors, refused connections, skeletons, pages that never settle, and `--timeout`. On Linux and macOS also Ctrl+C and misbehaving browsers, with `tests/helpers/fake-browser.mjs` |
| `tests/audit-cli-signed-in.test.mjs` | `--cookie` and `--expect-text` against the sign-in app in `tests/app/` |
| `tests/audit-cli-consistency.test.mjs` | `--consistency`: how it reads each pattern, how it compares pages and what it prints, and the four pages in `tests/fixtures/consistency/` run as a command |
| `tests/scan.test.mjs` | Every rule of `scan.mjs` on a source that makes the mistake and one that does not, the report formats, the exit codes, and `docs/scan.md` listing the same rules |
| `tests/reference-code.test.mjs` | The code in `references/`, cut out of the Markdown and run: forms, lists, print marks, CSV, calendars, trees, tokens |
| `tests/adapters.test.mjs` | `adapters/` is what `tools/build-adapters.mjs` builds from `SKILL.md` |
| `tests/repo-facts.test.mjs` | The numbers and names in the three READMEs, the plugin manifests and `CHANGELOG.md` match the files, every Markdown file of the skill is short enough to read, and `audit.js` reports the right version |
| `tests/action.test.mjs` | `action.yml` and `tools/audit-action.mjs` agree on the inputs, and the action exits as the CLI does |
| `tests/templates.test.mjs` | `templates.css` is built from the page templates, and each template keeps its styles and has no ✗ error with the network blocked |
| `tests/template-behaviour.test.mjs` | The page templates with keyboard, mouse, small windows and print: focus, selection, menus, messages, saving, and values from the URL or from data that never run as HTML |
| `tests/template-icons.test.mjs` | The page templates use icons as `references/icons.md` says |
| `tests/icons-guidance.test.mjs` | `SKILL.md`, `references/icons.md` and `DESIGN.template.md` agree on icons |
| `tests/app.test.mjs` | The sign-in app in `tests/app/` that other tests and agent runs use |
| `tests/consistency-eval.test.mjs`, `tests/consistency-theme.test.mjs`, `tests/one-screen-check.test.mjs` | The five-page test app and the graders in `tests/agent-eval/consistency/` |

CI runs all of them on every push to `main` and every pull request, spread over four machines, and the ones that need no browser also with Node 22 on Windows (`npm run test:unit`). The macOS workflow runs those after a merge and every Monday. When GitHub has no free macOS machine, it fails without running anything: start it again from the Actions tab. A failing test shows as an annotation on the pull request. The check named "Tests" is green only when all of them pass.

## Changing SKILL.md

The snippets in `adapters/` copy five parts of `SKILL.md`: the rule about an existing design system, the "Every screen ships with" list, the Foundations table, the "Template tells to remove" table and the Verify checklist. After you change any of them, run `npm run build:adapters` and commit the result.

When the line count of `SKILL.md` changes, update the line count in the three READMEs. The test failure names each place.

## Changing audit.js

- **Fixtures.** Each page in `tests/fixtures/` is a small HTML file whose `<head>` declares the page type and the exact rules the audit must report:

  ```html
  <meta name="audit-page-type" content="list">
  <meta name="audit-expect" content="numeric-align tabular-nums">
  ```

  Use `content=""` for a page that must score 100.
- **A false positive.** Add the page that was flagged wrongly as a clean fixture, then fix the rule.
- **A new rule.** Add a fixture that fails it: a test checks that every rule fails on at least one fixture. Update the rule count in the three READMEs.
- **Versions.** `VERSION` in `audit.js` names the release that ships its rules, so every result says which rule set ran. With the first `audit.js` change after a release, set it to the next release (`0.7.0` → `0.8.0`), and describe the change under `[Unreleased]` in `CHANGELOG.md`. A test checks both.

## Changing a page template

The templates in `skills/enterprise-admin-ui/assets/templates/` link `templates.css`, the Tailwind classes they use, built ahead of time so they keep their styles without Internet access. After you add or change a class, run `npm run build:templates` and commit `templates.css`. A test fails until you do.

## Adding a reference

List it in the References table of `SKILL.md` and in the references table of each README, and update the count.

A locale profile or a component library is a file in `references/locales/` or `references/libraries/`; start from a copy of another one. Add its name to the row of that folder in `SKILL.md`. A new locale also goes into the question about languages in each README, a new library into the `libraries/` row and the question about React there. The count stays the same.

Keep every file under 29,500 characters. Agents read a file with one shell command, and Claude Code cuts the output of a command at 30,000 characters. The tests check all of this.

## Pull requests

- Describe the change under `[Unreleased]` in `CHANGELOG.md`.
- Keep development files out of `skills/enterprise-admin-ui/`. Tests and tools live at the repository root, so `npx skills add` installs only the skill.
