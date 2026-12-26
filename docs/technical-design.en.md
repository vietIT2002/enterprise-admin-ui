# enterprise-admin-ui: technical design

**English** · [Tiếng Việt](technical-design.vi.md) · [README](../README.md)

| | |
|---|---|
| **System** | enterprise-admin-ui, an Agent Skill for screens of business software |
| **Document covers** | the `main` branch on 27 December 2026: release 0.8.0 plus the changes under `[Unreleased]` in the [changelog](../CHANGELOG.md) |
| **Written for** | developers who want to understand, change, review or operate the project |
| **Sources** | the source code, the git history, the changelog, [the results page](results.md) and the public [benchmark repository](https://github.com/vietIT2002/enterprise-admin-ui-benchmark) |

This document describes what exists. Where something is planned, unmeasured or known to be weak, it says so.

## Contents

1. [Business context](#1-business-context)
2. [Business analysis](#2-business-analysis)
3. [Requirements](#3-requirements)
4. [System design](#4-system-design)
5. [Testing](#5-testing)
6. [Release](#6-release)
7. [Operation](#7-operation)
8. [Risks and known limits](#8-risks-and-known-limits)
9. [Glossary](#9-glossary)

## 1. Business context

### 1.1 The problem

Coding agents such as Claude Code, Codex, Cursor and GitHub Copilot build a page from one sentence. For screens of business software (admin panels, ERP, CRM, HRM, accounting, inventory) the result usually looks finished and is hard to work with: a table with a search box and nothing else, no message when a request fails, a Delete button that deletes at once, a row of figures that pushes the table below the first screen.

The project measured this before it changed anything. On 4 November 2026, one model built screens from written briefs without any help. 73% of the pages had small labels in capitals, 68% had text with too little contrast, and on three screens the pages met 35% of what the brief asked for. A blind measurement of version 0.5.8 on twelve other screens found that pages built without the skill had 12% of the empty, loading and error states they needed, and 25% of the confirmations before a deletion.

The agent is able to build the missing parts. It leaves them out because nobody asked, and the person who asks often does not know what is missing until users complain.

### 1.2 The idea

An Agent Skill is a folder with instructions that an agent loads when a task matches. enterprise-admin-ui puts the habits of mature business software into such a folder, together with tools that let the agent check its own work. The user keeps their agent, their framework and their design system.

### 1.3 Goal and measure of success

The goal is a first draft that does what the screen needs, so that review starts at the business rules and not at missing basics. Success is measured with acceptance checklists that somebody who has not read the skill writes for each screen, and with reviewers who do not know which page was built with it. [Section 5.4](#54-does-the-skill-work-the-benchmark) has the method and the numbers.

### 1.4 Scope

| In scope | Out of scope |
|---|---|
| Screens behind a login: lists, records, forms, dashboards, settings, wizards, imports, reports, printable documents, calendars, boards, trees | Landing pages, marketing sites, portfolios |
| Layout, states, saving, accessibility, wording, number and date formats | Business rules the prompt and the project do not state |
| Checking the result, in source and in a browser | Generating a backend, an API or a database |

## 2. Business analysis

### 2.1 Who takes part

| Actor | What they do with the skill |
|---|---|
| **Developer or team** | installs the skill, asks the agent for a screen or a review, decides about the result |
| **Coding agent** | loads the skill, follows it, runs the tools, reports what it built and what it assumed |
| **People who use the finished screens** | never see the skill. Every rule is written for them |
| **CI job** | runs the source scan and the browser audit on each change of a user's project |
| **Maintainer** (vietIT2002) | decides on changes, releases, triages issues |
| **Contributors** | send locale profiles, library sections, rules and fixes through pull requests. The changelog names them |

### 2.2 How work goes without and with the skill

```mermaid
flowchart LR
  subgraph with["With the skill"]
    direction LR
    b1[Ask for a screen] --> b2[Agent loads the recipe for that page type]
    b2 --> b3[Builds the screen with its states and saving]
    b3 --> b4[Runs the scan and the audit, fixes what they find]
    b4 --> b5[Replies with what it assumed and what is missing]
    b5 --> b6[Review starts at the business rules]
  end
  subgraph without["Without the skill"]
    direction LR
    a1[Ask for a screen] --> a2[Draft looks finished]
    a2 --> a3[Reviewer or user finds what is missing]
    a3 --> a4[Ask again, one gap at a time]
    a4 --> a3
  end
```

### 2.3 Use cases

| ID | Use case | Trigger | Result |
|---|---|---|---|
| UC-1 | Build one screen | "Build the orders list page for our ERP" | a page with its states, checked by the scan and the audit |
| UC-2 | Bring a whole app into line | "Apply this skill to the whole app and keep our brand colour" | one pager, filter bar and page header everywhere, recorded in `DESIGN.md` |
| UC-3 | Review a screen | "Review app/orders/page.tsx" | findings as `path:line — rule — fix`, grouped by level; no code is changed |
| UC-4 | Check a project without an agent | `npx github:vietIT2002/enterprise-admin-ui scan src` | findings by file and line |
| UC-5 | Guard a project in CI | a step in a GitHub workflow | annotations on the pull request, a summary, an exit code |

### 2.4 Rules the product follows

These come from decisions recorded in `SKILL.md` and the changelog.

- **The project's own design system wins.** The skill keeps components and tokens and applies layout, states and behaviour. It replaces theme values only when the task covers the whole app.
- **Nothing is invented.** An action that needs a status, an endpoint or a permission the product does not have is left out, and the reply says what is missing.
- **Business rules come from the user.** They are read from the prompt and from the Business rules section of `DESIGN.md`. A rule nobody stated is named as an assumption in the reply.
- **A claim needs data.** A number is published with its scope and a link to the pages and reviews behind it.

## 3. Requirements

### 3.1 Functional requirements

| ID | Requirement | Realised by | Checked by |
|---|---|---|---|
| FR-01 | Load for management screens, stay off for marketing pages | `description` in `SKILL.md` | trigger test: 20 of 20 and 0 of 10 prompts, in Claude Code and in Codex |
| FR-02 | Say what each page type contains, and in what order | Page recipes in `SKILL.md`, references | benchmark checklists |
| FR-03 | Give every data region its empty, loading and error state | States section, page templates | `audit-cli.mjs --states`, scan rule `missing-state` |
| FR-04 | Never lose what the user typed | Saving section, `forms.md` | benchmark checklists, template tests |
| FR-05 | Build the same function the same way on every page | Shared patterns, `DESIGN.template.md` | `audit-cli.mjs --consistency`, a test app with five pages |
| FR-06 | Keep an existing design system | Scope and precedence, adapters | `tests/consistency-theme.test.mjs`, `tests/adapters.test.mjs` |
| FR-07 | Review screens without changing them | Review mode | review runs in the benchmark repository |
| FR-08 | Find mistakes in the source, without a browser | `scripts/scan.mjs` | `tests/scan.test.mjs` |
| FR-09 | Measure a page as the browser draws it, and try its behaviour | `scripts/audit.js`, `scripts/audit-cli.mjs` | fixtures and CLI tests |
| FR-10 | Report where a team already looks | text, JSON, Markdown and GitHub formats; SARIF from the scan | `tests/scan.test.mjs`, `tests/action.test.mjs` |
| FR-11 | Format numbers, money and dates for the project's locale | `data-formatting.md`, nine locale profiles | reviewed profiles, `Intl` output |
| FR-12 | Install with one command in the common agents | folder layout, plugin manifests | `tests/repo-facts.test.mjs`, a clean install before each release |
| FR-13 | Work in tools without skills | generated snippets in `adapters/` | `tests/adapters.test.mjs` |

### 3.2 Quality requirements

| ID | Requirement | How it is met |
|---|---|---|
| NFR-01 | **No dependencies at run time** | the scripts use Node.js built-in modules only and drive the browser that is already installed |
| NFR-02 | **Small context cost** | `SKILL.md` has about 270 lines. The 19 references load only when a task needs them |
| NFR-03 | **Private** | no telemetry, no update check, nothing uploaded. The browser gets an empty, temporary profile |
| NFR-04 | **Safe on real data** | the audit clicks Delete only with `--disposable`, and then blocks every request that could write |
| NFR-05 | **Believable** | a false positive is handled as a bug. Every audit rule has a page that fails it, and clean pages must stay clean |
| NFR-06 | **Portable** | Windows, macOS and Linux with Node.js 22 or later |
| NFR-07 | **Accessible results** | the recipes follow WCAG 2.2 level AA |
| NFR-08 | **Fast enough to use every time** | the scan read the 636 source files of two public admin templates in 0.7 to 0.9 seconds on a developer's laptop; the tests of a pull request take about five minutes |

### 3.3 Constraints

- An agent decides by itself whether to load a skill and which references to read. The most important rules therefore stand in `SKILL.md`, near the top.
- `npx skills add` installs from the default branch. Whatever is on `main` reaches users, so `main` must always work.
- The skill cannot run code by itself. It asks the agent to run the scripts, and some sandboxes forbid that.

## 4. System design

### 4.1 Context

```mermaid
flowchart TB
  dev([Developer]) -->|asks for a screen or a review| agent[Coding agent]
  agent -->|loads| skill[enterprise-admin-ui skill]
  agent -->|reads and writes| project[(User's project)]
  agent -->|runs| tools[Scan and audit scripts]
  tools -->|read source| project
  tools -->|start, headless| chrome[Installed Chrome or Edge]
  chrome -->|opens| page[Page under test]
  ci[CI job] -->|runs| tools
  repo[(GitHub repository)] -->|npx skills add, plugins, copy| skill
  repo -->|GitHub Action| ci
```

### 4.2 Building blocks

```mermaid
flowchart LR
  subgraph package["skills/enterprise-admin-ui (what users install)"]
    SKILL[SKILL.md<br/>workflow, recipes, rules]
    REF[references/<br/>19 files, read on demand]
    TPL[assets/templates<br/>list, detail, form]
    TOK[assets/tokens.css]
    DES[assets/DESIGN.template.md]
    SCAN[scripts/scan.mjs]
    AUD[scripts/audit.js]
    CLI[scripts/audit-cli.mjs]
  end
  subgraph dev["Repository root (development)"]
    ADA[adapters/]
    TOOLS[tools/]
    TESTS[tests/]
    ACT[action.yml]
    DOCS[docs/, READMEs]
  end
  SKILL --> REF
  SKILL --> TPL
  SKILL --> SCAN
  SKILL --> CLI
  CLI --> AUD
  TOOLS -->|build from SKILL.md| ADA
  TOOLS -->|build templates.css| TPL
  ACT --> SCAN
  ACT --> CLI
  TESTS -.check.-> package
  TESTS -.check.-> DOCS
```

| Part | Job | Notes |
|---|---|---|
| `SKILL.md` | the workflow, a recipe for each page type, states, saving, tables, visual foundations, review mode, checks | the only file that is always read |
| `references/` | depth on one subject per file: tables, forms, filters, permissions, dashboards, formats, libraries and so on | the table at the end of `SKILL.md` says when to read which |
| `assets/templates/` | three complete pages with sample data to start from | `templates.css` holds the Tailwind classes they use, so they keep their look without Internet access |
| `assets/tokens.css`, `DESIGN.template.md` | colours and sizes for a project without a design system; a file for the project's decisions | `DESIGN.md` is written into the user's project |
| `scripts/` | the scan and the audit | no dependencies |
| `adapters/` | short rules for `AGENTS.md`, Cursor and Copilot | generated, never edited by hand |
| `tools/` | builds the adapters and the template styles, runs the Action, checks Next.js advice, offers the `npx` command | not installed with the skill |

Everything a user installs is inside `skills/enterprise-admin-ui`. Tests and tools stay outside, so an installed skill holds nothing it does not need.

### 4.3 What happens when an agent builds a screen

```mermaid
sequenceDiagram
  actor D as Developer
  participant A as Coding agent
  participant S as SKILL.md
  participant R as references
  participant P as Project
  participant T as Scan and audit
  D->>A: Build the orders list page
  A->>S: load (matches the description)
  A->>P: read DESIGN.md, components, icon set
  A->>R: read tables.md, filters-search.md
  A->>P: write the page with all its states
  A->>T: scan the changed files
  T-->>A: path:line — rule — fix
  A->>T: audit the page, with --states and --checks
  T-->>A: score, violations, failed checks
  A->>P: fix, then run both again
  A-->>D: what was built, what was assumed, what is missing
```

The order matters. Reading the project first keeps its design system. Building the states before the check means the audit has something to open. The reply separates facts from assumptions, because the screen itself must not show words such as "to be confirmed".

### 4.4 The source scan

`scan.mjs` finds mistakes that the source alone can show and names the line. It has 34 rules in five levels, the same levels a review uses: data, states, accessibility, layout and template tells.

```mermaid
flowchart TB
  files[Collect files<br/>skip node_modules, build output, tests] --> mask[Mask comments<br/>keep positions]
  mask --> split[Split by kind<br/>markup, script, CSS]
  split --> parse[Tolerant markup parser<br/>elements, attributes, classes]
  split --> css[CSS declarations]
  parse --> facts[Project facts<br/>Tailwind version, hidden reset, icon sets]
  css --> facts
  facts --> rules[34 rules]
  rules --> ignore[Apply eaui-ignore comments]
  ignore --> out[text, JSON, Markdown, SARIF, GitHub]
```

Design choices:

- **A tolerant parser instead of a compiler.** One small parser reads HTML, JSX, Vue, Svelte, Angular and server templates. It needs no dependency and no project setup, and it accepts files that do not compile yet. The price is that it does not follow values across files.
- **Silence when unsure.** A class name put together at run time, a spread of unknown attributes or a component from another file makes a rule stay quiet.
- **Errors only for what is proven.** Four rules are errors: an icon button without a name, an image without `alt`, a click the keyboard cannot reach, and a hidden element that a class makes visible again. The others are warnings that a person or an agent has to judge.
- **Facts about the whole project first.** Tailwind 4 protects the `hidden` attribute and Tailwind 3 does not, so the same line is an error in one project and correct in another.
- **Exceptions need a reason.** `eaui-ignore <rule>: <why>` keeps a finding. Without a reason, the comment is reported.

[docs/scan.md](scan.md) has an entry for each rule.

### 4.5 The browser audit

The audit measures what only a browser knows: sizes, contrast, alignment, position, and how a page reacts. It has two parts.

- **`audit.js`** runs inside the page. It reads computed styles and boxes, applies its rules and returns a result object. The score starts at 100 and loses 10 points for each violated error rule and 4 for each violated warning rule, so ten bad cells cost as much as one: the score tells how many kinds of problems there are.
- **`audit-cli.mjs`** runs outside. It finds an installed Chrome, Edge or Chromium, starts it without a window and talks to it through the DevTools protocol over a pipe, so no port is opened and no driver package is needed.

```mermaid
sequenceDiagram
  participant C as audit-cli.mjs
  participant B as Headless browser
  participant P as Page
  C->>B: start with an empty temporary profile
  loop each target
    C->>B: new page, 1440×900, light scheme, cookies if given
    B->>P: open the URL or file
    C->>P: wait until network, skeletons and layout are quiet
    C->>P: run audit.js
    P-->>C: score, violations, what was measured
    opt --states
      C->>P: open ?state=empty, error, loading
      P-->>C: what each state shows
    end
    opt --checks
      C->>P: search for nothing, read Export, print view, Delete, live region
      P-->>C: pass, fail or not verified
    end
  end
  C->>B: close, delete the profile
  C-->>C: exit 0, 1 or 2
```

| Mode | Question it answers |
|---|---|
| default | Does the page follow the rules a browser can measure? |
| `--states` | Do the empty, error and loading states exist, and do they offer a way on? |
| `--checks` | Does searching, exporting, printing and deleting behave as it should? |
| `--consistency` | Do several pages use the same pager, filter bar and page header? |

**Exit codes.** 0 means no error, 1 means an error on the page, and 2 means the page could not be checked. The third one matters most: a redirect to a sign-in page or a style sheet that did not load must never look like a pass.

**Deleting.** A localhost page can call a production API. Without `--disposable` the check reports Delete as not verified. With it, the check clicks, looks for a dialog that names the record, and blocks every request except GET, HEAD and OPTIONS.

### 4.6 Data

The project has no database. These are its data structures.

| Data | Where | Content |
|---|---|---|
| **Finding** (scan) | JSON output | `file`, `line`, `rule`, `level`, `severity`, the fix, and the reason when it was ignored |
| **Audit result** | JSON output | `version`, `score`, `violations` (rule, severity, count, examples with selector, actual and expected value), `metrics` with what was measured, and the results of states and checks |
| **Decisions of a project** | `DESIGN.md` in the user's project | product, roles, locale, accent, status vocabulary, shared patterns, icons, business rules |
| **Expected result of a fixture** | `<meta name="audit-expect">` in each test page | the exact rules the audit must report on that page |
| **Benchmark run** | benchmark repository | brief, checklist, generated pages, screenshots, audit results, reviews with evidence |

### 4.7 Interfaces

| Interface | Form |
|---|---|
| Skill | `SKILL.md` with `name`, `description` and `license` in the front matter, as the Agent Skills format defines it |
| `scan.mjs` | `<folder or file>… [--format …] [--rule …] [--skip …] [--exclude …] [--strict] [--all]` |
| `audit-cli.mjs` | `<url or file>… [--type …] [--states] [--checks] [--disposable] [--require …] [--not-applicable …] [--cookie-file …] [--expect-text …] [--format …] [--strict]`, or `--consistency <page> <page> …` |
| `audit.js` | `enterpriseAdminAudit({ pageType })` in a browser console or through Playwright |
| GitHub Action | inputs `scan`, `scan-args`, `targets`, `type`, `states`, `checks`, `cookie`, `strict` and others in [action.yml](../action.yml) |
| `npx` | `npx github:vietIT2002/enterprise-admin-ui scan src` or `… audit <url>` |

### 4.8 Security and privacy

| Threat | Protection |
|---|---|
| A page under test tries to read the user's session | a new, empty browser profile for each run, deleted afterwards |
| A check changes real data | nothing destructive without `--disposable`; write requests are blocked during the Delete check |
| A cookie leaks through the process list or a log | cookies come from a file or an environment variable; the Action passes them through the environment |
| An input of the Action runs as shell code | every input reaches the script as an environment variable and is never pasted into a command |
| A template teaches an unsafe habit | the page templates escape every value from the URL and from data, and a test checks it |
| A private report becomes public | [SECURITY.md](../SECURITY.md) asks for private reports through GitHub's advisory form |

### 4.9 Decisions and their reasons

| Decision | Alternative | Why |
|---|---|---|
| Instructions in Markdown | a component library | works with every framework and keeps the project's own components |
| One short main file and many references | one long file | the agent reads only what the task needs |
| An own DevTools client | Puppeteer or Playwright at run time | users would have to install a package and a browser before the first check |
| Two tools, scan and audit | one of them | source shows the line, the browser shows the effect. Neither can replace the other |
| Two kinds of numbers, audit score and checklist | one score | a page can follow every measurable rule and still miss what its users need |
| Adapters generated from `SKILL.md` | written by hand | the copies cannot drift apart; a test fails when they do |
| Fixtures that declare their expected rules | assertions in test code | a contributor adds one HTML file to report a false positive |

## 5. Testing

### 5.1 Levels

| Level | What is tested | Where |
|---|---|---|
| Unit | numbers, colours, contrast and shadows in `audit.js`; arguments, browser lookup and exit codes of the CLI; the parser and each rule of the scan | `tests/audit-internals.test.mjs`, `tests/audit-cli-unit.test.mjs`, `tests/scan.test.mjs` |
| Fixture | each audit rule on small pages in a real browser: what must be reported, and what must not | `tests/audit-fixtures.test.mjs`, `tests/fixtures/` |
| End to end | the CLI as a command: redirects, slow and broken pages, states, checks, sign-in, stopping a run | `tests/audit-cli*.test.mjs` |
| Templates | the three page templates: styles, offline use, keyboard, dialogs, escaping | `tests/template*.test.mjs` |
| Repository | numbers, names, links and versions in the READMEs, docs, manifests and changelog agree with the files | `tests/repo-facts.test.mjs`, `tests/adapters.test.mjs` |
| Agent runs | what an agent builds with the skill, graded by a script or by blind reviewers | `tests/agent-eval/`, benchmark repository |

### 5.2 What runs in CI

```mermaid
flowchart LR
  push[Pull request or push to main] --> g1[Browser tests<br/>4 groups in parallel<br/>Ubuntu, Node 24]
  push --> win[Tests without a browser<br/>Windows, Node 22]
  push --> act[The GitHub Action<br/>on a clean page]
  g1 --> gate{Tests}
  win --> gate
  push -->|after a merge| mac[Tests without a browser<br/>macOS, Node 22]
  week[Every Monday] --> next[Build the Next.js fixture<br/>against the newest version]
```

A failing test appears as an annotation on the pull request, through a small reporter in `tests/github-reporter.mjs`. The weekly job exists because the skill gives advice about Next.js builds that a new version can make wrong.

### 5.3 How a rule stays honest

Every audit rule needs a page that breaks it, and a test fails when a rule has none. A report of a false positive becomes a clean page that must score 100 from then on. The scan has the same pairs in its test file: sources that make the mistake, and sources that look similar and are correct.

### 5.4 Does the skill work? The benchmark

Unit tests show that the tools are correct. They do not show that an agent builds better screens. For that the project uses a separate method:

1. An agent that has not read the skill writes a brief: a short request as a user would write it, and an acceptance checklist.
2. The same model builds the screen twice, once as usual and once with the skill.
3. The two pages get neutral names. A reviewer that does not know which is which uses each page and judges every item, with evidence.
4. Pages, screenshots, audit results and reviews are published.

| Measurement | Without | With the skill |
|---|---|---|
| 12 screens, three pages per screen and side, blind, Claude Sonnet 5.5, skill 0.7.0 (December 2026) | 27% | 60% |
| Three printed documents, same method, skill 0.7.1 | 23% | 49% |
| Skill's own audit on the 12 screens, median score | 73 | 90 |
| Seven screens, one page per screen and side, blind, Claude Sonnet 5.6, skill on `main` after 0.8.0 (December 2026) | 63% | 83% |

The seven screens of the last row are the newest and the smallest check. Four of them had been used to improve the skill. On the three others the result is 60% without the skill and 80% with it.

The details, the limits and older measurements are in [results.md](results.md). Three limits matter for reading them: the samples are small, one model family built the pages, and the reviewers are agents too.

## 6. Release

### 6.1 Versions

The project follows semantic versioning and stays below 1.0. The version stands in the changelog, in three plugin manifests, in the badges of the three READMEs and in `VERSION` of `audit.js`. A test compares them, so a release with a forgotten place fails.

### 6.2 Steps

```mermaid
flowchart TB
  b[Branch] --> pr[Pull request<br/>change under Unreleased]
  pr --> ci{CI green?}
  ci -->|no| b
  ci -->|yes| m[Merge into main]
  m --> v[Release: version in manifests,<br/>badges, changelog]
  v --> tag[Tag vX.Y.Z and GitHub release]
  tag --> pin[Pin the new tag in docs/audit.md]
  m -. a merge breaks main .-> rev[Revert the merge]
```

A change that affects what agents build is measured before a release when it is large enough to matter. 0.7.0 and 0.7.1 were; the changelog says that 0.8.0 was not.

### 6.3 History

| Version | Date | What it brought |
|---|---|---|
| 0.1.0 | 4 Nov 2026 | first measured version, eight references. Not published |
| 0.5.0 to 0.5.8 | 5 and 6 Nov 2026 | first public release; tokens, formats, import, review; reports, calendars, boards and trees |
| 0.5.9, 0.5.10 | 8 and 9 Nov 2026 | `audit-cli.mjs`, CI on every change; `--states` |
| 0.6.0 | 6 Dec 2026 | shared patterns across an app, page templates, `--checks`, pages behind a sign-in |
| 0.7.0, 0.7.1 | 10 Dec 2026 | GitHub Action, `--consistency`; measured on 12 screens; printed documents corrected after the measurement showed a weakness |
| 0.8.0 | 23 Dec 2026 | icons, Angular Material, locale profiles by contributors, a Codex plugin that installs |
| Unreleased | 27 Dec 2026 | the source scan, report formats, faster CI, corrections in recipes, templates and audit |

## 7. Operation

### 7.1 Ways to the user

| Channel | Source of the files | Update |
|---|---|---|
| `npx skills add` | default branch | `npx skills update` |
| Claude Code and Codex plugins | the repository as a marketplace | with a new plugin version |
| Copy of the folder | any commit | copy again |
| GitHub Action | a tag such as `@v0.8.0`, or `@main` | change the tag |
| Snippets | `adapters/` | paste again |

Nothing runs on a server of the project, so there is nothing to keep online. The gallery of the benchmark is a static site on GitHub Pages.

### 7.2 Watching and maintaining

- **Signals:** CI on `main`, the weekly Next.js build, issues and pull requests. There is no telemetry, so the project does not know how many people use the skill or what goes wrong in private.
- **Reports from users:** forms for bugs, false positives, rule proposals and tool compatibility. A false positive in the audit or the scan counts as a bug.
- **Outside contributions:** [CONTRIBUTING.md](../CONTRIBUTING.md) says what each kind of change needs. Every changed line is read before its code runs.
- **Recovery:** a merge that breaks `main` is reverted. Users of the Action who pin a tag are not affected.

## 8. Risks and known limits

| Risk or limit | Effect | What is done about it |
|---|---|---|
| Models improve without the skill | the difference between both sides shrinks. In the comparison of 27 December the unaided pages were much better than in earlier runs | measure again with newer models and move effort to what they still miss |
| The skill does not know the user's business | rules nobody stated are missing | `DESIGN.md` has a place for them, and the reply names assumptions |
| Agents may not load the skill or skip a reference | rules are not applied | the main rules stand in `SKILL.md`; naming the skill in the prompt is the safe way |
| The scan cannot follow values across files | it misses some mistakes | the browser audit looks at the result |
| Cursor and Copilot are not measured | unknown results there | open issues ask for reports |
| One maintainer | slow answers, single point of failure | documentation, tests and small, reviewable changes |

## 9. Glossary

| Term | Meaning |
|---|---|
| Agent Skill | a folder with a `SKILL.md` that a coding agent loads when a task matches its description |
| Reference | a file of the skill on one subject, read only when needed |
| Recipe | the parts of a page type, in order |
| Tell | a detail that shows a screen was generated from a template, and that usually costs the user something |
| Audit | the measurement of a page in a real browser |
| Scan | the search for mistakes in source files |
| Fixture | a small page that declares which rules it breaks |
| Blind review | a review by somebody who does not know how a page was made |
| Brief | a request for one screen with its acceptance checklist |
