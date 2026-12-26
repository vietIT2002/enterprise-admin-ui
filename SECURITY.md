# Security policy

## Supported versions

Fixes go into the latest release and `main`. `npx skills add` installs from `main`, so update to get a fix.

## What to report

The skill is Markdown plus three scripts that run on your machine: `scripts/scan.mjs` reads source files, `scripts/audit-cli.mjs` starts a headless browser, and `scripts/audit.js` runs inside the audited page. The GitHub Action (`action.yml`) runs the same scripts in CI, and `npx github:vietIT2002/enterprise-admin-ui` runs them from a copy of this repository. Report anything that makes them do more than [the audit documentation](docs/audit.md#what-runs-on-your-machine) says, for example:

- a way for an audited page, a scanned file or an input to run commands on the machine or in the CI job;
- a page template or a code example that lets a value from the URL or from a record run as script;
- a cookie or other secret that ends up on a command line, in the output or in a file;
- `--checks` changing data without `--disposable`, or a request with a method other than GET, HEAD or OPTIONS that gets past the block during the Delete check;
- instructions in `SKILL.md` or a reference that lead an agent to do something unsafe, such as running a command it was not asked to run or sending data somewhere.

A wrong audit result is not a security issue: open a [false-positive report](https://github.com/vietIT2002/enterprise-admin-ui/issues/new/choose) instead.

## How to report

Use **Report a vulnerability** on the repository's [Security tab](https://github.com/vietIT2002/enterprise-admin-ui/security). Do not open a public issue. Include the version or commit, the command or input, and what happened. The conversation stays private until a fix is released, and the release notes credit you unless you ask otherwise.
