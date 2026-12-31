// The numbers and names the READMEs, manifests and CHANGELOG state must match the files they describe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, posix } from 'node:path';
import { ROOT } from '../tools/build-adapters.mjs';

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(join(ROOT, path), 'utf8').replace(/\r\n?/g, '\n');
const json = (path) => JSON.parse(read(path));
const all = (text, re) => Array.from(text.matchAll(re), (m) => m[1]);

const SKILL_DIR = 'skills/enterprise-admin-ui';
const skill = read(`${SKILL_DIR}/SKILL.md`);
require(join(ROOT, SKILL_DIR, 'scripts/audit.js'));
const { RULES: scanRules } = await import('../skills/enterprise-admin-ui/scripts/scan.mjs');

// The .md files of a folder of the skill, without the folders in it.
const markdown = (dir) => readdirSync(join(ROOT, SKILL_DIR, dir)).filter((f) => f.endsWith('.md')).sort();
// One file per market and one per component library. The READMEs do not count them, so two pull requests that each add
// a locale do not change the same number.
const LOCALES = markdown('references/locales').map((f) => f.slice(0, -3));
const LIBRARIES = markdown('references/libraries').map((f) => f.slice(0, -3));

const facts = {
  references: markdown('references'),
  skillLines: skill.split('\n').length - (skill.endsWith('\n') ? 1 : 0),
  rules: globalThis.enterpriseAdminAudit.rules.length,
  scanRules: scanRules.length,
  antiPatterns: (() => {
    const text = read(`${SKILL_DIR}/references/anti-patterns.md`);
    const entries = text.slice(text.indexOf('\n## Entries'), text.indexOf('\n## ', text.indexOf('\n## Entries') + 1));
    return all(entries, /^### (\S+)/gm).length;
  })(),
  version: all(read('CHANGELOG.md'), /^## \[(\d+\.\d+\.\d+)\]/gm)[0],
};

// Per README: where it states each number. Every pattern must match at least once, and every match must agree.
const READMES = {
  'README.md': {
    skillLines: /SKILL\.md`?\s+(?:is\s+)?(\d+) lines/g,
    references: /references\/\s+(\d+) files/g,
    rules: /audit\.js`?\s+.*?(\d+) rules/g,
    scanRules: /scan\.mjs\s+.*?(\d+) rules/g,
    antiPatterns: /(\d+) "AI template" tells/g,
  },
  'README.vi.md': {
    skillLines: /SKILL\.md`?\s+(?:dài\s+)?(\d+) dòng/g,
    references: /references\/\s+(\d+) file/g,
    rules: /audit\.js`?\s+.*?(\d+) quy tắc/g,
    scanRules: /scan\.mjs\s+.*?(\d+) quy tắc/g,
    antiPatterns: /(\d+) dấu hiệu "template AI"/g,
  },
  'README.zh-CN.md': {
    skillLines: /SKILL\.md`?\s+(?:共\s+)?(\d+) 行/g,
    references: /references\/\s+(\d+) 个文件/g,
    rules: /audit\.js`?\s+.*?(\d+) 条规则/g,
    scanRules: /scan\.mjs\s+.*?(\d+) 条规则/g,
    antiPatterns: /(\d+) 个“AI 模板”痕迹/g,
  },
};
const BADGES = {
  version: /badge\/version-(\d+\.\d+\.\d+)-/g,
};
const DOCS_PAGES = ['docs/audit.md', 'docs/results.md', 'docs/scan.md', 'docs/troubleshooting.md'];
const COMMUNITY = ['CONTRIBUTING.md', 'SUPPORT.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md'];

test('the measured facts look sane', () => {
  assert.ok(facts.references.length > 0 && facts.skillLines > 0 && facts.rules > 0 && facts.antiPatterns > 0, JSON.stringify(facts));
  assert.ok(LOCALES.length >= 10 && LIBRARIES.length >= 4, `${LOCALES} · ${LIBRARIES}`);
  assert.ok(facts.version, 'CHANGELOG has a released version');
});

for (const [file, patterns] of Object.entries(READMES)) {
  test(`${file} states the current numbers`, () => {
    const text = read(file);
    const expected = { skillLines: facts.skillLines, references: facts.references.length, rules: facts.rules, scanRules: facts.scanRules, antiPatterns: facts.antiPatterns, version: facts.version };
    for (const [fact, re] of Object.entries({ ...patterns, ...BADGES })) {
      const found = all(text, re);
      assert.ok(found.length > 0, `${file}: no match for ${fact} (${re})`);
      for (const value of found) assert.equal(value, String(expected[fact]), `${file}: ${fact} says ${value}, the files say ${expected[fact]}`);
    }
  });

  test(`${file} lists every reference file, and the folders with one file per locale and library`, () => {
    assert.deepEqual(all(read(file), /^\| `([a-z-]+(?:\.md|\/))` \|/gm).sort(), [...facts.references, 'libraries/', 'locales/'].sort());
  });
}

test('SKILL.md: front matter follows the Agent Skills format', () => {
  const front = skill.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(front, 'front matter');
  const name = front[1].match(/^name: (.+)$/m)?.[1];
  const description = front[1].match(/^description: (.+)$/m)?.[1];
  assert.equal(name, 'enterprise-admin-ui', 'name matches the folder');
  assert.match(name, /^[a-z0-9-]{1,64}$/);
  assert.ok(description && description.length <= 1024, `description is 1–1024 characters (${description?.length})`);
});

test('SKILL.md: a task on one screen leaves DESIGN.md alone unless the user asks', () => {
  const step = skill.split('\n').find((l) => l.startsWith('1. **Read `DESIGN.md`**'));
  assert.ok(step, 'workflow step 1');
  assert.ok(step.includes('A task on one screen reads DESIGN.md but never changes it unless the user asks'), 'step 1 carries the guard');
  assert.ok(step.includes('put anything worth recording in the reply'), 'step 1 says where the information goes');
});

test('SKILL.md: the References table lists every reference file, locale and library', () => {
  assert.deepEqual(all(skill, /^\| `references\/([a-z-]+\.md)`/gm).sort(), facts.references);
  const named = (folder) => all(skill.split('\n').find((line) => line.includes(`\`references/${folder}/<`)) ?? '', /`([A-Za-z-]+)`/g).sort();
  assert.deepEqual(named('locales'), LOCALES);
  assert.deepEqual(named('libraries'), LIBRARIES);
});

// Without this line, agents opened the file of the market or library and skipped the rules both go with.
test('every locale and library file says which file it goes with', () => {
  for (const [folder, names, shared] of [['locales', LOCALES, 'data-formatting.md'], ['libraries', LIBRARIES, 'component-libraries.md']]) {
    for (const name of names) assert.match(read(`${SKILL_DIR}/references/${folder}/${name}.md`).split('\n')[2], new RegExp(`\`${shared}\`: read both\\.`), `${folder}/${name}.md, line 3`);
  }
});

// An agent often prints a file with one shell command, and Claude Code cuts the output of a command at 30,000
// characters: it then shows the first 2,000 and saves the rest to a file that many agents never open. So every file has
// to fit into one output, counted with the CRLF line ends Git writes on Windows.
test('every Markdown file of the skill fits into the output of one shell command', () => {
  const files = ['', 'assets/', 'references/', 'references/locales/', 'references/libraries/'].flatMap((dir) => markdown(dir).map((f) => dir + f));
  const size = (file) => read(`${SKILL_DIR}/${file}`).replaceAll('\n', '\r\n').length;
  const tooLong = files.filter((file) => size(file) > 29_500).map((file) => `${file}: ${size(file)} characters`);
  assert.deepEqual(tooLong, [], 'split these files, or say it in fewer words');
});

test('SKILL.md: every file it names under references/, assets/ or scripts/ exists', () => {
  const names = new Set(all(skill, /`((?:references|assets|scripts)\/[\w.-]+\.\w+)`/g));
  for (const name of names) assert.doesNotThrow(() => readFileSync(join(ROOT, SKILL_DIR, name)), name);
});

test('SKILL.md and every README name each file in scripts/ and assets/', () => {
  const shipped = ['scripts', 'assets'].flatMap((dir) => readdirSync(join(ROOT, SKILL_DIR, dir)).map((f) => `${dir}/${f}`));
  for (const file of ['SKILL.md', ...Object.keys(READMES)]) {
    const text = file === 'SKILL.md' ? skill : read(file);
    for (const path of shipped) {
      const name = path.startsWith('assets/') && file !== 'SKILL.md' ? path.slice('assets/'.length) : path; // README trees nest assets
      assert.ok(text.includes(name), `${file} does not mention ${name}`);
    }
  }
});

test('docs show the audit CLI with its skill folder, since it runs from the project, not from the skill', () => {
  const docs = ['README.md', 'README.vi.md', 'README.zh-CN.md', ...DOCS_PAGES, 'CHANGELOG.md', `${SKILL_DIR}/SKILL.md`, ...['', 'locales/', 'libraries/'].flatMap((dir) => markdown(`references/${dir}`).map((f) => `${SKILL_DIR}/references/${dir}${f}`))];
  for (const file of docs) assert.doesNotMatch(read(file), /node scripts\/(?:audit-cli|scan)\.mjs/, `${file}: write node <skill folder>/scripts/…`);
});

test('docs/audit.md has one entry per audit rule, with its severity, and states the weights the score uses', () => {
  const source = read(`${SKILL_DIR}/scripts/audit.js`);
  const entries = new Map(Array.from(read('docs/audit.md').matchAll(/^#### (\S+)\n(✗ or !|✗|!) \S/gm), (m) => [m[1], m[2]]));
  assert.deepEqual([...entries.keys()].sort(), [...globalThis.enterpriseAdminAudit.rules].sort());
  for (const [rule, mark] of entries) {
    // A severity is 'error', 'warn' or a choice between the two.
    const calls = all(source, new RegExp(`report\\(\\s*ctx,\\s*'${rule}',\\s*([^,]+),`, 'g'));
    const has = (severity) => calls.some((c) => c.includes(`'${severity}'`));
    assert.ok(calls.length, `${rule}: no report() call`);
    if (rule === 'table-above-fold') continue; // an error with --type list, a warning without a type: the entry says so
    assert.equal(mark, [has('error') && '✗', has('warn') && '!'].filter(Boolean).join(' or '), rule);
  }
  const [, error, warn] = source.match(/const WEIGHTS = \{ error: (\d+), warn: (\d+) \}/);
  assert.ok(read('docs/audit.md').includes(`A broken ✗ rule takes off ${error} points and a broken ! rule ${warn}`), 'the weights');
  assert.ok(read('docs/audit.md').includes(`The audit has ${facts.rules} rules.`), 'the number of rules');
});

// The lines of a Markdown file outside fenced code blocks.
const prose = (text) => {
  let fence = null;
  return text.split('\n').filter((line) => {
    const open = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (open && (!fence || (open[1][0] === fence[0] && open[1].length >= fence.length))) {
      fence = fence ? null : open[1];
      return false;
    }
    return !fence;
  });
};

// GitHub's heading anchors: inline code and link syntax stripped, lower-case, letters, marks, digits, spaces,
// hyphens and underscores kept, each space a hyphen; a repeated slug gets -1, -2 and so on.
const anchors = (text) => {
  const seen = new Map();
  const slugs = new Set();
  for (const line of prose(text)) {
    const heading = line.match(/^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/);
    if (!heading) continue;
    const base = heading[1]
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/`/g, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N} _-]/gu, '')
      .replace(/ /g, '-');
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    slugs.add(count ? `${base}-${count}` : base);
  }
  return slugs;
};

test('relative links and in-page anchors in the READMEs, docs and community pages resolve', () => {
  for (const doc of [...Object.keys(READMES), ...DOCS_PAGES, ...COMMUNITY]) {
    const text = prose(read(doc)).join('\n').replace(/`[^`\n]*`/g, '');
    for (const target of all(text, /\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
      if (/^(?:https?|mailto):/i.test(target)) continue;
      const hash = target.indexOf('#');
      const path = decodeURIComponent(hash < 0 ? target : target.slice(0, hash));
      const anchor = hash < 0 ? null : decodeURIComponent(target.slice(hash + 1));
      const file = path ? posix.join(posix.dirname(doc), path) : doc;
      assert.ok(existsSync(join(ROOT, file)), `${doc}: ${target} points at ${file}, which does not exist`);
      if (anchor === null) continue;
      assert.match(file, /\.md$/, `${doc}: ${target} has an anchor into a file that is not Markdown`);
      assert.ok(anchors(read(file)).has(anchor), `${doc}: ${target} names no heading in ${file}`);
    }
  }
});

// A number in a README without a line in docs/results.md is a claim nobody can check.
test('every percentage the READMEs state is in docs/results.md', () => {
  // "57–63%" is two numbers, and the %22 in a link's address is none.
  const percentages = (file) => new Set(all(prose(read(file)).join('\n').replace(/\]\([^)]*\)/g, ']').replace(/(\d+)%?[–-](\d+)%/g, '$1% $2%'), /(\d+)%/g));
  const results = percentages('docs/results.md');
  for (const file of Object.keys(READMES)) assert.deepEqual([...percentages(file)].filter((n) => !results.has(n)), [], `${file}: not in docs/results.md`);
});

test('the scan output in the READMEs is what the scan prints', () => {
  const sample = new Set(read('docs/scan.md').split('\n')); // tests/scan.test.mjs holds this page to the real output
  for (const file of Object.keys(READMES)) {
    const lines = read(file).split('\n').filter((line) => /^ {2}[✗!] \S+:\d+ — /.test(line));
    assert.ok(lines.length >= 3, `${file}: shows ${lines.length} findings`);
    for (const line of lines) assert.ok(sample.has(line), `${file}: "${line.trim()}" is not in docs/scan.md`);
  }
});

test('the READMEs name every locale profile', () => {
  for (const file of Object.keys(READMES)) for (const locale of LOCALES) assert.ok(read(file).includes(locale), `${file} does not name ${locale}`);
});

test('the installed skill carries the licence text', () => {
  assert.equal(read(`${SKILL_DIR}/LICENSE`), read('LICENSE'));
});

test('CONTRIBUTING describes every test file', () => {
  const text = read('CONTRIBUTING.md');
  for (const file of readdirSync(join(ROOT, 'tests')).filter((f) => f.endsWith('.test.mjs'))) assert.ok(text.includes(`tests/${file}`), `CONTRIBUTING.md does not list tests/${file}`);
});

test('plugin manifests agree on name and version', () => {
  const agentPlugin = json('plugin.json');
  const claudePlugin = json('.claude-plugin/plugin.json');
  const claudeMarket = json('.claude-plugin/marketplace.json');
  const codexMarket = json('.agents/plugins/marketplace.json');
  const codexRoot = posix.normalize(codexMarket.plugins[0].source.path).replace(/\/$/, '');
  const codexPlugin = json(`${codexRoot}/.codex-plugin/plugin.json`);
  assert.equal(agentPlugin.version, facts.version, 'plugin.json version is the latest CHANGELOG release');
  assert.equal(claudePlugin.version, facts.version, '.claude-plugin/plugin.json version is the latest CHANGELOG release');
  assert.equal(codexPlugin.version, facts.version, `${codexRoot}/.codex-plugin/plugin.json version is the latest CHANGELOG release`);
  for (const name of [agentPlugin.name, claudePlugin.name, claudeMarket.plugins[0].name, codexMarket.plugins[0].name, codexPlugin.name]) assert.equal(name, 'enterprise-admin-ui');
});

// Codex installs only what is inside the plugin folder: the marketplace entry must name a subfolder (Codex lists no
// plugin at "./"), and the manifest's skills path must reach SKILL.md inside it.
test('the Codex plugin folder holds its manifest and the skill', () => {
  const codexRoot = posix.normalize(json('.agents/plugins/marketplace.json').plugins[0].source.path).replace(/\/$/, '');
  assert.notEqual(codexRoot, '.', 'the Codex marketplace entry names a subfolder, not the repository root');
  const skills = posix.join(codexRoot, json(`${codexRoot}/.codex-plugin/plugin.json`).skills);
  assert.ok(skills.startsWith(`${codexRoot}/`), `the Codex skills path ${skills} stays inside ${codexRoot}`);
  assert.ok(existsSync(join(ROOT, skills, 'SKILL.md')), `${skills}/SKILL.md exists`);
});

// audit.js reports its VERSION in every result, so a result says which rule set ran. It names the release that ships
// those rules: the latest release, or the next one while [Unreleased] describes an audit.js change not yet released.
test('audit.js VERSION names the release that ships its rules', () => {
  const version = globalThis.enterpriseAdminAudit.version;
  if (version === facts.version) return;
  const order = (v) => v.split('.').map(Number);
  const [a, b] = [order(version), order(facts.version)];
  const later = a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  assert.ok(later > 0, `audit.js VERSION ${version} is older than the latest release ${facts.version}`);
  const changelog = read('CHANGELOG.md');
  const start = changelog.indexOf('## [Unreleased]');
  const unreleased = changelog.slice(start, changelog.indexOf('\n## [', start + 1));
  assert.match(unreleased, /audit\.js/, `audit.js VERSION ${version} is ahead of the latest release ${facts.version}, so [Unreleased] must describe the audit.js change`);
});

test('CHANGELOG: every release has a link to its tag', () => {
  const text = read('CHANGELOG.md');
  for (const version of all(text, /^## \[(\d+\.\d+\.\d+)\]/gm)) {
    assert.match(text, new RegExp(`^\\[${version.replace(/\./g, '\\.')}\\]: https://github\\.com/vietIT2002/enterprise-admin-ui/releases/tag/v${version.replace(/\./g, '\\.')}$`, 'm'), version);
  }
});
