#!/usr/bin/env node
// A stand-in for Chrome in the CLI tests, on Linux and macOS: it accepts the launch flags, reads the DevTools pipe on
// fd 3 and never answers. FAKE_BROWSER_MODE picks how it misbehaves:
//   garbage    writes a message that is not JSON to fd 4
//   stubborn   ignores SIGTERM, so only SIGKILL stops it
//   slow       answers its first call after FAKE_BROWSER_DELAY_MS, as Chrome does on a cold machine, and refuses the rest
// FAKE_BROWSER_PID_FILE, when set, receives its process id.
import { createReadStream, createWriteStream, writeFileSync } from 'node:fs';

if (process.env.FAKE_BROWSER_PID_FILE) writeFileSync(process.env.FAKE_BROWSER_PID_FILE, String(process.pid));
const mode = process.env.FAKE_BROWSER_MODE;
const out = createWriteStream(null, { fd: 4 });
out.on('error', () => {});
if (mode === 'garbage') out.write('this is not json\0');
if (mode === 'stubborn') process.on('SIGTERM', () => {});
let input = '';
createReadStream(null, { fd: 3 })
  .on('data', (chunk) => {
    if (mode !== 'slow') return;
    input += chunk;
    const messages = input.split('\0');
    input = messages.pop();
    for (const { id, method } of messages.map((text) => JSON.parse(text))) {
      if (method === 'Browser.close') process.exit(0);
      const answer = method === 'Browser.getVersion' ? { id, result: {} } : { id, error: { message: 'the fake browser has no tabs' } };
      setTimeout(() => out.write(JSON.stringify(answer) + '\0'), answer.result ? Number(process.env.FAKE_BROWSER_DELAY_MS) : 0);
    }
  })
  .on('error', () => {})
  // A real browser exits when its pipe closes; a stubborn one does not.
  .on('end', () => mode !== 'stubborn' && process.exit(0));
// Never outlive a failed test by long.
setTimeout(() => process.exit(0), 120000);
