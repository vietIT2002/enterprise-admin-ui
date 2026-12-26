#!/usr/bin/env node
// Try the skill's tools without installing it: npx github:vietIT2002/enterprise-admin-ui scan src
// package.json names this file as the package's command. It passes the arguments on and exits as the script does.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = { scan: 'scan.mjs', audit: 'audit-cli.mjs' };
const HELP = `Usage: enterprise-admin-ui scan <folder | file>...     find mistakes in the source of admin screens, by file and line
       enterprise-admin-ui audit <url | file.html>...  measure a page in headless Chrome or Edge

Add --help after scan or audit for its options. To install the skill for your coding agent:
npx skills add vietIT2002/enterprise-admin-ui
`;

const [command, ...args] = process.argv.slice(2);
if (!Object.hasOwn(SCRIPTS, command ?? '')) {
  const asked = command === undefined || command === '--help' || command === '-h';
  (asked ? process.stdout : process.stderr).write(asked ? HELP : `Unknown command "${command}".\n\n${HELP}`);
  process.exitCode = asked ? 0 : 2;
} else {
  const script = fileURLToPath(new URL(`../skills/enterprise-admin-ui/scripts/${SCRIPTS[command]}`, import.meta.url));
  const { status, error } = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' });
  if (error) process.stderr.write(`${error.message}\n`);
  process.exitCode = status ?? 2;
}
