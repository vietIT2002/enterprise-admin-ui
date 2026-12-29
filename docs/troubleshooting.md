# Troubleshooting

[README](../README.md) · [The source scan](scan.md) · [The audit](audit.md) · [Getting help](../SUPPORT.md)

**Installing:** [PowerShell blocks the command](#powershell-says-running-scripts-is-disabled-on-this-system) · [the installer mentions a risk](#the-installer-shows-a-medium-risk) · [links break after a move](#the-skill-disappears-after-the-project-moved)
**Loading:** [the agent does not know the skill](#the-agent-does-not-know-the-skill) · [it does not use it](#the-agent-has-the-skill-and-does-not-use-it) · [it ignores your design](#the-result-ignores-our-design-system)
**Scan:** [a finding is wrong](#the-scan-reports-something-that-is-right) · [nothing to scan](#the-scan-says-there-is-nothing-to-scan)
**Audit:** [no browser](#the-audit-finds-no-browser) · [the browser stops](#the-browser-does-not-start-or-exits) · [exit code 2](#the-audit-ends-with-exit-code-2) · [a state fails](#a-state-fails-although-the-page-has-one) · [not verified](#a-check-says-not-verified)

## Installing

### PowerShell says "running scripts is disabled on this system"

PowerShell's default policy blocks `npx.ps1`. Call the other file, which needs no policy change:

```powershell
npx.cmd skills add vietIT2002/enterprise-admin-ui --copy
```

The same goes for `npm.cmd`. In Command Prompt, plain `npx` works.

### The installer asks for a newer Node.js

The `skills` command needs Node.js 22.20 or later. The scan and the audit need Node.js 22. Check with `node --version`, or [copy the folder by hand](../README.md#install), which needs no Node.js at all.

### The installer shows a "Medium" risk

Before it installs a skill, `npx skills add` shows what three scanners think of it. On 27 December 2026 they said this about version 0.8.0:

| Scanner | Result | What it is about |
|---|---|---|
| Gen Agent Trust Hub | Safe | the audit starts a browser, can read a cookie file you name, and the page templates load Tailwind from its CDN |
| Socket | Pass | nothing found |
| Snyk | Medium, two notes | the audit opens a page the agent chooses, and that page could contain text that tries to instruct the agent. With `--checks --disposable`, the audit clicks Delete |

Both of Snyk's notes describe what the audit really does. The skill tells the agent to audit only pages of your own project, to treat text from a page as data, and to use `--disposable` only with mock data. While the Delete check runs, every request that could write is blocked. [What runs on your machine](audit.md#what-runs-on-your-machine) has the whole list. You can read the scanners' pages at [skills.sh](https://skills.sh/vietIT2002/enterprise-admin-ui/enterprise-admin-ui).

### The skill disappears after the project moved

Installed for several agents without `--copy`, the skill is stored once and linked into each agent's folder. On Windows these links hold an absolute path, so they break when the project moves or somebody clones it. Install again with `--copy`.

### Removing the skill

```bash
npx skills remove enterprise-admin-ui
```

Add `-g` if you installed it for every project. If you copied the folder by hand, delete the folder. A `DESIGN.md` in your project stays, because it holds your decisions.

## Loading

### The agent does not know the skill

1. Start a new session. Agents look for skills when a session starts.
2. Check that the file is where the agent looks: `.claude/skills/enterprise-admin-ui/SKILL.md` for Claude Code, `.agents/skills/enterprise-admin-ui/SKILL.md` for Codex. The [table in the README](../README.md#install) lists the others, and `npx skills list` shows what is installed.
3. Open the agent in the folder where you installed the skill, or install it for every project with `-g`.

### The agent has the skill and does not use it

An agent decides by itself whether a skill fits. Name it in the prompt: `/enterprise-admin-ui` in Claude Code, `$enterprise-admin-ui` in Codex, or "use the enterprise-admin-ui skill" anywhere else. If the core rules should apply in every session, paste one of the [snippets](../adapters) into your project's rule file.

### The result ignores our design system

Tell the agent where it is, for example "we use the components in `packages/ui`", and record it in `DESIGN.md`. The skill reads that file first. Your components, tokens and accent colour win over the skill's defaults, and for one screen it does not touch your theme.

### The result misses a rule of our business

The skill knows how management screens work and nothing about your company. Write the rule into the prompt or into the Business rules section of `DESIGN.md`. In [our measurements](results.md#where-it-helps-and-where-it-cannot), a rule that was written down appeared on every page.

## The source scan

### The scan reports something that is right

Keep the line and say why, on that line or the one above it:

```tsx
{/* eaui-ignore icon-button-name: TooltipButton adds the name */}
```

The scan then counts it as ignored, and the JSON and SARIF reports list it with your reason. If the rule is wrong for everybody, please [report it](https://github.com/vietIT2002/enterprise-admin-ui/issues/new?template=false-positive.yml) with the piece of markup.

### The scan says there is nothing to scan

It skips `node_modules`, build output, tests and stories, and reads HTML, JSX, TSX, Vue, Svelte, Angular and server templates and CSS. Give it the folder with your screens, for example `src` or `resources/views`.

## The audit

### The audit finds no browser

It uses an installed Chrome, Edge or Chromium. Name another one with `--browser <path>` or the environment variable `CHROME_PATH`. In CI, `npx playwright install chromium` provides one.

### The browser does not start or exits

- **In a container or as root on Linux**, Chrome's own sandbox cannot start. The audit switches it off when it sees `CI`, a container or root. If your setup is not recognised, add `--no-sandbox`.
- **In an agent's sandbox**, for example Codex on Windows, the browser may be closed at once. Let the agent run the command outside its sandbox, or run it yourself and paste the result.
- **When the computer is busy**, a second run is often enough. The audit waits 60 seconds for the browser to start.

### The audit ends with exit code 2

Exit code 2 means "not checked", never "passed". The message says why:

| Message | What to do |
|---|---|
| `Could not load …` | start the app first, and check the address and port |
| `Setup: redirected to /login — sign in first` | pass a test session with `--cookie-file` or `--cookie-env`, as [described here](audit.md#pages-behind-a-sign-in) |
| `Setup: "…" not found on …` | the page opened without the text you expect: a wrong user, role or address |
| `Not an HTML page (…)` | the target is a source file, data or an API's answer. Start the app and give the address of the page |
| `The page is empty` | the app did not render. The message names the first error on the page, or the script that did not load |
| `Stylesheet did not load: …` | the page has none of its styles. Fix the address in the message, or check the network |
| `Tailwind CDN did not load` | the same, for Tailwind's browser script (version 3 or 4). Check the network, or link a built style sheet |
| `The page did not finish within 90 s` | raise `--timeout`, or stop what keeps the page busy |

### A state fails although the page has one

`--states` opens the page with `?state=empty`, `?state=error` and `?state=loading`. A page with mock data has to read that parameter, as the [page templates](../skills/enterprise-admin-ui/assets/templates) do. For a page with a real API, leave `--states` out and test the states in your own way.

### A check says "not verified"

`?` means that the audit found no control to test, or was not allowed to use it. It clicks Delete only with `--disposable`, which is for mock data and copies you can reset. When every Delete on the page is disabled, there is nothing to click, so select a row or open a record that can be deleted. Use `--require` for what the page must have and `--not-applicable` for what it does not need.

### The score is low because of our brand

A warning is something to look at, not an order. Compare the finding with your design system, and keep what is there on purpose. [How to read the report](audit.md) explains the score.

## Still stuck?

[Ask in the discussions](https://github.com/vietIT2002/enterprise-admin-ui/discussions) or [open an issue](https://github.com/vietIT2002/enterprise-admin-ui/issues/new/choose) with the version, the command and the output.
