# Results

[README](../README.md) · [The audit](audit.md)

Every number on this page comes with its scope: how many screens, which model, and who reviewed the pages. The benchmark's pages, screenshots, audits and reviews are public, so you can check any benchmark number yourself.

## Two kinds of numbers

The benchmark gives two kinds of numbers. They answer different questions, so read them apart:

| Question | How it is measured | Without | With the skill |
|---|---|---|---|
| **Does the page do what the screen needs?** | An acceptance checklist per screen, written by an agent that never read the skill. One reviewer per page, who does not know which setup built it. 12 screens, three pages per screen and side (108 items per page set), Claude Sonnet 5.5 with skill v0.7.0 | 27% | **60%** (57–63% by page set) |
| Does the page follow the skill's own rules? | The skill's audit (`audit.js`, 25 rules): text size, contrast, alignment, row height and template tells, scored 0–100. Same 12 screens, median score | 73 | 90 |

A page can score 100 on the audit and still miss much of what its screen needs. The audit checks the rules a browser can measure; the checklist checks whether the screen does its job. Judge the skill by the first row: it more than doubles what agents get right and still leaves about 40% for your review.

**Against the earlier version.** v0.5.8 reached 44% (47 of 108 items) on the same 12 screens, one page each. Its pages, reviewed again with the 0.7.0 run's reviewer, scored 45 of 108. Each 0.7.0 page set scored 62–68. The reviewer is not more lenient: the gain is the skill's. The side without the skill also rose, from 19% to 27%. Those pages were built fresh with a newer Claude Code.

## Where it helps, and where it cannot

On the same 12 screens (Claude Sonnet 5.5, skill v0.7.0, three page sets):
- **UI behaviour** (states, filters and counts, formatting, confirmations, keyboard access, print, export): 24% → **70%**. With v0.5.8 it was 51%.
- **Business rules the prompt did not state** (statutory payroll deductions, masking secrets in an audit log): 33% → 46%. The skill does not know your business.
- **Business rules the prompt states** (two of the screens, with three rules each in the prompt: the insurance base and rates, tax deductions and the overtime rate on a payslip; the aging basis, a credit hold limit and hidden small balances on an aging report): every rule appeared on 3 of 3 pages, and no page used a different value. Put your rules in your prompt or in the Business rules section of `DESIGN.md`.

With v0.5.8, by theme: empty, loading and error states 12% → 59%; search, filters and counts 16% → 54%; a confirmation before deleting 25% → 63%.

**Printed documents (v0.7.1).** In v0.7.0 the delivery note was the one screen of twelve where pages with the skill scored lower: 30% against 41% without it. The skill placed the status in the page header, which its print stylesheet hides. Signature boxes had no line for the printed name or the date, and a note that failed to load offered no way back. Version 0.7.1 fixes these.

An agent that never read the skill then wrote three new document screens: a goods receipt note, an asset handover record and a purchase order. They were measured the same way: Claude Sonnet 5.5, three pages per screen and side, blind review.
- **The three new screens:** 23% → **49%**. UI behaviour items went from 33% to 82%, domain content from 14% to 19%.
- **Status on paper:** a printed DRAFT or CANCELLED mark appeared on 0 of 6 pages without the skill and on 6 of 6 with it.
- **Not-found and error states with a way back to the list:** 0 of 6 → 6 of 6.
- **Signature blocks** that reviewers accepted stayed at 1 of 6. Reviewers wanted the printed name filled in when the person is known.
- **The delivery note:** 59% with v0.7.1.
- **The payslip:** 59%, against 67% with v0.7.0. That is two items of 27, within the spread between page sets.

## A small check on a newer model

A result on one model says little about the next one. On 2026-12-27, Claude Sonnet 5.6 built seven new screens, once without and once with the skill. An agent that had not read the skill wrote each brief with a checklist of ten items. One reviewer per screen used both pages without knowing which was which.

| | Without | With the skill |
|---|---|---|
| Three screens that no change to the skill was based on (30 items) | 60% | **80%** |
| Four screens whose first round was used to improve the skill (40 items) | 65% | 85% |
| All seven (70 items) | 63% (44) | 83% (58) |

- **Newer models need less help.** They get more right on their own, so there is less for the skill to add. Do not compare these percentages with the 27% and 60% above: the screens and the checklists are different.
- **Version 0.8.0 helped little here.** In the first round it passed 30 of 40 items against 28 without the skill, and the reviewer preferred two pages of each. The misses led to the rules that are on `main` since then ([CHANGELOG](../CHANGELOG.md)). With them the same four screens pass 34 of 40.
- **What it still gets wrong.** 12 of 70 items, among them an approval without a question, two changes that a screen reader does not hear about, and figures without a definition. The list is in the run's README.
- **Three list pages by three agents.** Orders, customers and invoices, each built by an agent that did not know about the other two. With the skill, `--consistency` finds no page that differs, and all three score 100 on the audit. Without it, one page of three differs in its filter bar and header, and the scores are 100, 92 and 82. With the skill a page took about twice as long and used 88,000 to 116,000 tokens instead of about 50,000.

**Limits:** one page per screen and side, so another run gives other numbers, and a difference of one or two items on one screen means little. One reviewer per screen, which is a language model. The project's own agent changed the skill and set up the review; the reviewers did not know which page was which. Pages, prompts, reviews and tool output are in the benchmark repository under [`2026-12-27-sonnet56-check`](https://github.com/vietIT2002/enterprise-admin-ui-benchmark/tree/main/benchmark/runs/2026-12-27-sonnet56-check).

## The benchmark data

Every page, screenshot, audit and review, with the briefs, prompts and tools, is in [enterprise-admin-ui-benchmark](https://github.com/vietIT2002/enterprise-admin-ui-benchmark), and the [gallery](https://vietit2002.github.io/enterprise-admin-ui-benchmark/) shows the pages side by side. The suite behind the numbers above is [V070](https://github.com/vietIT2002/enterprise-admin-ui-benchmark/blob/main/benchmark/runs/2026-12-10-v070-claude-green/V070.md), and the printed documents run is [V071](https://github.com/vietIT2002/enterprise-admin-ui-benchmark/blob/main/benchmark/runs/2026-12-10-v071-docs-claude-green/V071.md). The v0.5.8 suites are [HELDOUT3](https://github.com/vietIT2002/enterprise-admin-ui-benchmark/blob/main/benchmark/runs/2026-11-06-heldout3-claude-green/HELDOUT3.md) and [HELDOUT4](https://github.com/vietIT2002/enterprise-admin-ui-benchmark/blob/main/benchmark/runs/2026-11-06-heldout4-new-claude-green/HELDOUT4.md).

## Consistency across pages

When an agent builds or redesigns several pages, each page can end up with its own pager, filter bar and page header. The skill's Shared patterns step addresses this: when a task covers two or more screens, the agent chooses one implementation of each pattern, builds it once and moves every screen to it, and records the choice in `DESIGN.md`.

**The test:** one five-page attendance admin whose pages handle pagination, filters, the page header and status colours in different ways ([the test app](../tests/agent-eval/consistency/FIXTURE.md)). The agent was asked to apply the skill to the whole app, or to redesign it. Measured on 2026-12-09 with Sonnet, on v0.7.0. Version 0.7.0 also runs `audit-cli.mjs --consistency` on the pages before it replies.

- **Pagination and filter bar the same on every page:** 8 of 8 runs. Four were on the base app, against 0 of 4 for the skill before the Shared patterns step (release 0.5.10 plus later changes on `main`).
- **All six shared patterns** (pagination, filter bar, page header, status badges, dates, table rows): 7 of 8 runs. In the eighth, the report page's header had no action on the right, unlike the other four pages.
- **A variant with a shared AI theme** ([the theme variant](../tests/agent-eval/consistency/FIXTURE-THEME.md)): the template-tell theme values were replaced and the accent kept in 4 of 4 runs.
- Every page scored 100 on the audit, and every page kept its function.
- v0.6.0, measured on 2026-12-02 in the same way, matched the filter bar in 6 of 8 runs and pagination in 7 of 8.

**Limits:** one test app and its variant, one model and a self-built grader ([`grade.mjs`](../tests/agent-eval/consistency/grade.mjs)). The 0.7.0 runs (pages, screenshots and grades) are in the benchmark repository under [`2026-12-10-v070-consistency`](https://github.com/vietIT2002/enterprise-admin-ui-benchmark/tree/main/benchmark/runs/2026-12-10-v070-consistency). Read these numbers as a signal on one kind of app, not as a general rate.

## How it compares

**Measured on management screens** (blind, the same 12 independently written briefs, one page each, Claude Sonnet 5.5): enterprise-admin-ui v0.5.8 passed **44%** of the acceptance checklist, ui-ux-pro-max 30%, impeccable 19%, frontend-design 18% and no skill 19%. These are this skill's home ground, and the other skills ran without their scripts. See [COMPARE](https://github.com/vietIT2002/enterprise-admin-ui-benchmark/blob/main/benchmark/runs/2026-11-07-compare-blind/COMPARE.md).

Each of those skills is built for different goals; the README's [comparison table](../README.md#how-it-compares) shows what each one focuses on.

## Triggering on its own

Claude Code, Sonnet 5.5, 2026-11-05: without being named, the skill loaded for 20/20 management-screen prompts (10 EN, 10 VI) and for 0/10 landing-page prompts.

**Codex CLI 0.175, gpt-6.1-sol (medium effort), 2026-12-10.** The skill was installed in the project with `npx skills add -a codex`, and Codex got the same 30 prompts.
- **Loading on its own:** Codex read the skill's `SKILL.md` for 20/20 management-screen prompts, in its first or second command, and for 0/10 landing-page prompts.
- **How the runs were set up:** a read-only sandbox. Each run stopped when Codex read the skill, or when it first tried to write a file. The tester's other Codex plugins stayed installed, among them Sites, which Codex chose for the landing pages.
- **Building a screen:** with the skill named (`$enterprise-admin-ui`), Codex built an orders list and ran the audit. It fixed the two checks that failed, Export and Print, and reached 100.
- **Reviewing a page:** asked to review an audit log page that scored 84, Codex listed its findings in the skill's Review format, fixed them and reached 100.
- **The audit in Codex's sandbox:** in Codex's Windows sandbox, the audit's browser exited on the first try in both review runs. In one run a second try worked. In the other, Codex could not get approval to run it outside the sandbox.
- **Installing as a plugin:** `codex plugin marketplace add vietIT2002/enterprise-admin-ui`, then `codex plugin add enterprise-admin-ui@enterprise-admin-ui`, installs the skill, and Codex lists it as `enterprise-admin-ui:enterprise-admin-ui`.
- **The data:** the prompts, each run's result, the built page and Codex's replies are in the benchmark's [COMPAT.md](https://github.com/vietIT2002/enterprise-admin-ui-benchmark/blob/main/benchmark/runs/2026-12-10-codex-compat/COMPAT.md).

**Not measured yet:** Cursor and GitHub Copilot.

## Earlier measurements, and why they look higher

These came first. Their checklists were written by the skill's author, who knew its rules, and most reviews knew which setup built each page. The independent numbers above are lower and fairer.

- **Version:** measured on 2026-11-04 with v0.1.0 (8 references). The v0.5.0 changes were re-checked on 3 new pages (median audit score 100, checklist 22/22) and on 9 fix-round pages, not on the full suite.
- **Generation:** the same model (Claude Sonnet 5.5) built the same screens from the same briefs, in English and Vietnamese, once as usual and once told to read `SKILL.md` first. Output was single-file HTML with the Tailwind CDN.
- **Scoring:** the skill's own audit and an acceptance checklist. One reviewer agent judged each page and knew the condition; a blind re-review of 12 pages agreed on 97% of items. Checklist reviews cover runs 1–2 of each brief.

| | Without | With the skill |
|---|---|---|
| Median score on the skill's own audit (40 pages each) | 82 | 100 |
| Pages with low-contrast text | 68% | 0% |
| Pages with ALL-CAPS labels | 73% | 0% |
| Acceptance checklist, 3 screens the skill was never written against (6 pages each) | 35% | 72% |
| Acceptance checklist, 3 more new screens, with v0.5.2 (6 pages each)† | 39% | 89% |
| Acceptance checklist, 8 main screens (16 reviews each)\* | 56% | 100% |

\* The skill's recipes were written from the failures on these 8 screens, so this row overstates how it does on new screens. The held-out rows are the fairer numbers.

† These screens were written after the v0.5.2 rules. 4 of their 27 checklist items test those rules (5/8 → 8/8); the other 23 went from 35% to 87%.

![The same prompt built by Codex CLI and by Claude Code, without and with the skill, with audit and checklist scores](img/demo.gif)

![Operations dashboard without and with the skill](img/before-after-07-ops-dashboard.png)

![Invoice form without and with the skill](img/before-after-03-invoice-form.png)

**Other settings** (2026-11-05, the same 3 new screens, 1 page per side each):
- Codex CLI (`gpt-6.1-sol`): checklist 33% → 96%, median audit score 62 → 100.
- A Next.js 16 + shadcn/ui app (Sonnet 5.5): checklist 44% → 93%.
