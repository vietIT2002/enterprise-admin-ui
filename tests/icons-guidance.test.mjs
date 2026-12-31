// The icon guidance: SKILL.md routes to references/icons.md, and the skill, icons.md and DESIGN.template agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../tools/build-adapters.mjs';

const SKILL_DIR = 'skills/enterprise-admin-ui';
const read = (path) => readFileSync(join(ROOT, SKILL_DIR, path), 'utf8').replace(/\r\n?/g, '\n');

// The text of a `## ` section, up to the next `## ` heading.
const section = (text, heading) => {
  const start = text.indexOf(`\n${heading}\n`);
  assert.ok(start >= 0, `missing section ${heading}`);
  const next = text.indexOf('\n## ', start + heading.length + 2);
  return text.slice(start, next < 0 ? undefined : next);
};

const ICONS_HEADINGS = [
  "## Find the project's icon set",
  '## Which controls carry an icon',
  '## Action and icon map',
  '## Size, colour and placement',
  '## Icons in empty, error and not-found states',
  '## Icon fonts',
  '## A single HTML file',
  '## What not to do',
];
const MAP_HEADER = '| Action | lucide | Ant Design | MUI | Element Plus | Font Awesome | Material Symbols |';
const MAP_ACTIONS = [
  'Create', 'Edit', 'View', 'Delete', 'Export', 'Import', 'Download', 'Upload', 'Print', 'Filter', 'Refresh', 'Search',
  'More actions', 'Close', 'Previous', 'Next', 'Copy', 'Settings', 'Error', 'No results', 'Not found', 'No permission', 'Success',
];
const DEPRECATED_LUCIDE = ['alert-circle', 'check-circle', 'more-horizontal', 'more-vertical', 'x-circle', 'edit-2', 'edit-3', 'help-circle'];
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('SKILL.md routes icon work to references/icons.md', () => {
  const skill = read('SKILL.md');
  assert.match(skill, /^\| `references\/icons\.md` \|/m, 'references table row');
  const row = skill.match(/^\| Icons \| The project's icon set.*$/m);
  assert.ok(row, 'Foundations Icons row starts with "The project\'s icon set"');
  assert.ok(row[0].includes('`references/icons.md`'), 'Foundations row points to references/icons.md');
  assert.ok(!skill.includes('One icon set (lucide with shadcn), 16px'), 'old Foundations row is gone');
});

test('SKILL.md: workflow step 1 and Every screen ships with cover icons', () => {
  const skill = read('SKILL.md');
  const step1 = skill.match(/^1\. \*\*Read `DESIGN\.md`\*\*.*$/m);
  assert.ok(step1, 'workflow step 1');
  assert.ok(step1[0].includes('icon set'), 'workflow step 1 mentions the icon set');
  const ships = section(skill, '## Every screen ships with');
  const bullet = ships.match(/^- \*\*Icons:\*\*.*$/m);
  assert.ok(bullet, 'Every screen ships with has an Icons bullet');
  assert.ok(bullet[0].includes('other screens'), 'Icons bullet states the scope rule');
  assert.ok(bullet[0].includes('references/icons.md'), 'Icons bullet points to references/icons.md');
  assert.match(skill, /^ {2}- \[ \] Actions use the project's icon set/m, 'manual checklist item');
});

test('icons.md has the sections the skill points to', () => {
  const icons = read('references/icons.md');
  // Every reference opens with "## Contents"; the sections follow it.
  assert.deepEqual(icons.match(/^## .*$/gm), ['## Contents', ...ICONS_HEADINGS]);
});

test('icons.md: the map covers the common actions in every library', () => {
  const icons = read('references/icons.md');
  const map = section(icons, '## Action and icon map');
  assert.ok(map.split('\n').includes(MAP_HEADER), 'map header');
  for (const action of MAP_ACTIONS) assert.match(map, new RegExp(`^\\| ${escape(action)} \\|`, 'm'), `map row ${action}`);
  const cells = map.split('\n').filter((l) => l.startsWith('|')).flatMap((l) => l.split('|').map((c) => c.trim()));
  for (const name of DEPRECATED_LUCIDE) {
    assert.ok(!cells.some((c) => new RegExp(`(^|[\`\\s])${escape(name)}($|[\`\\s,])`).test(c)), `deprecated lucide name ${name}`);
  }
});

test('icons.md: icon fonts are hidden from screen readers', () => {
  const fonts = section(read('references/icons.md'), '## Icon fonts');
  for (const s of ['aria-hidden="true"', 'fa-solid', 'material-symbols-outlined']) assert.ok(fonts.includes(s), s);
});

test('the scope rule is stated in SKILL.md, icons.md and DESIGN.template', () => {
  for (const path of ['SKILL.md', 'references/icons.md', 'assets/DESIGN.template.md']) {
    assert.ok(read(path).includes('other screens'), `${path} says "other screens"`);
  }
  assert.ok(read('references/icons.md').includes('whole-app'), 'icons.md says "whole-app"');
});

test('DESIGN.template.md records the icon set', () => {
  const template = read('assets/DESIGN.template.md');
  const icons = section(template, '## Icons');
  assert.match(icons, /^\| Icon set \|/m, 'Icon set row');
  assert.match(icons, /^\| Action \| Icon \|/m, 'action table header');
  assert.ok(!section(template, '## Components').includes('(lucide)'), 'Components no longer hard-codes lucide');
});

test('feedback-states: states carry the right icon', () => {
  const states = read('references/feedback-states.md');
  assert.ok(!states.includes('No illustration larger than 64px'), 'the 64px line is gone');
  assert.ok(states.includes('32–40px'), 'illustration size');
  const props = states.match(/type EmptyStateProps[\s\S]*?\n\n/);
  assert.ok(props, 'EmptyStateProps type');
  assert.ok(props[0].includes('icon: ComponentType'), 'EmptyStateProps takes an icon');
  assert.ok(states.includes('danger tone'), 'errors keep the danger tone');
});

test('tables: visible row actions and the row menu', () => {
  const tables = read('references/tables.md');
  assert.ok(tables.includes('Edit (pencil)'), 'unambiguous visible row icons');
  assert.match(tables, /Delete[^.\n]*menu/, 'Delete stays in the menu');
  assert.ok(tables.includes('icons.md'), 'links icons.md');
});

test('component-libraries: each library keeps its icon package', () => {
  const libs = read('references/component-libraries.md');
  for (const pkg of ['@ant-design/icons', '@mui/icons-material', '@element-plus/icons-vue']) assert.ok(libs.includes(pkg), pkg);
});

test('anti-patterns: icon-soup is a tell and is indexed', () => {
  const anti = read('references/anti-patterns.md');
  assert.match(anti, /^### icon-soup$/m, 'entry heading');
  const index = anti.split('\n').find((l) => l.includes('[emoji-icon](#emoji-icon)'));
  assert.ok(index && index.includes('[icon-soup](#icon-soup)'), 'indexed next to emoji-icon');
  const entry = anti.slice(anti.indexOf('### icon-soup'), anti.indexOf('\n### ', anti.indexOf('### icon-soup') + 1));
  assert.ok(entry.includes('icons.md'), 'entry links icons.md');
});

test('navigation and filters point to icons.md', () => {
  for (const path of ['references/navigation-layout.md', 'references/filters-search.md']) {
    assert.ok(read(path).includes('icons.md'), `${path} links icons.md`);
  }
});

// Review fixes: names that compile on the lucide-react a project has installed, icons in the copied menu examples,
// older icon-font names, the scope qualifier beside every default, a working icon-soup check.
const REFERENCES = readdirSync(join(ROOT, SKILL_DIR, 'references')).filter((f) => f.endsWith('.md')); // libraries/ has its own icon packages

test('reference code imports lucide names that exist from lucide 0.400 to 1.91', () => {
  // Too new (lucide 1.68 and later only) or old aliases the map replaces.
  const BAD = /\b(CircleExclamationPoint|TriangleExclamationPoint|CircleQuestionMark|FileQuestionMark|AlertCircle|AlertTriangle|MoreHorizontal|MoreVertical|Loader2|CheckCircle2|XCircle|HelpCircle|Edit2|Edit3)\b/;
  for (const f of REFERENCES.filter((f) => !['icons.md', 'component-libraries.md'].includes(f))) {
    const hit = read(`references/${f}`).split('\n').find((l) => BAD.test(l));
    assert.equal(hit, undefined, `${f}: ${hit}`);
  }
});

test('icons.md says when lucide renamed its icons and to import what the installed version exports', () => {
  const map = section(read('references/icons.md'), '## Action and icon map');
  assert.ok(map.includes('1.68'), 'the 1.68 rename');
  assert.ok(map.includes('.d.ts'), 'check the installed version');
});

test('the copied menu examples put an icon on every item', () => {
  const shadcn = read('references/react-shadcn-list.md');
  assert.ok(shadcn.includes('<Pencil aria-hidden="true" />Edit'), 'row menu Edit');
  assert.ok(shadcn.includes('<Ban aria-hidden="true" />Cancel order'), 'row menu Cancel order');
  const nav = read('references/navigation-layout.md');
  assert.match(nav, /type Action = \{[^}]*icon\?: LucideIcon/, 'PageHeader actions take an icon');
  assert.ok(nav.includes('<a.icon aria-hidden="true" />'), 'PageHeader renders the icon');
});

test('icons.md gives the older Font Awesome and Material Icons names', () => {
  const map = section(read('references/icons.md'), '## Action and icon map');
  for (const s of ['Font Awesome 5', 'fa-times', 'fa-ellipsis-h', 'Material Icons', 'find_in_page']) assert.ok(map.includes(s), s);
});

test('every default in the related references carries the scope qualifier', () => {
  const PHRASES = {
    'references/tables.md': ['carry an icon and a label', 'icon-only button only when'],
    'references/navigation-layout.md': ['Header buttons carry an icon and a label'],
    'references/filters-search.md': ['leading 16px search icon', 'carries the filter icon'],
    'references/feedback-states.md': ["has one icon from the project's set"],
  };
  for (const [path, phrases] of Object.entries(PHRASES)) {
    const lines = read(path).split('\n');
    for (const p of phrases) {
      const found = lines.filter((l) => l.includes(p));
      assert.ok(found.length > 0, `${path}: ${p}`);
      for (const l of found) assert.match(l, /by default/i, `${path}: "${p}" without "by default"`);
    }
  }
  const rule2 = read('references/icons.md').split('\n').find((l) => l.startsWith('2. **A task on one or a few screens**'));
  assert.ok(rule2 && rule2.includes('empty'), 'rule 2 says state icons follow the other screens too');
});

test('icon-soup Detect handles both quote styles and prints one line per package', () => {
  const anti = read('references/anti-patterns.md');
  const entry = anti.slice(anti.indexOf('### icon-soup'), anti.indexOf('\n### ', anti.indexOf('### icon-soup') + 1));
  const detect = entry.split('\n').find((l) => l.startsWith('- **Detect:**'));
  assert.ok(detect.includes(`from ['\\"]`), 'single and double quotes');
  assert.ok(detect.includes("-r '$1'"), 'prints the package, not the deep import');
});

test('the shadcn list error does not announce twice', () => {
  const line = read('references/react-shadcn-list.md').split('\n').find((l) => l.includes("Couldn't load orders. Check your connection"));
  assert.ok(line.includes('bg-danger-subtle'), 'danger tint');
  assert.ok(!line.includes('role="alert"'), 'the result-count status region already announces it');
});

test('Ant icons in the examples are hidden from screen readers', () => {
  const tags = read('references/libraries/ant-design.md').match(/<[A-Z]\w*Outlined\b[^>]*>/g) ?? [];
  assert.ok(tags.length >= 4, 'Ant icons in the examples');
  for (const t of tags) assert.ok(t.includes('aria-hidden'), t);
});

test('DESIGN.template marks the icon defaults to replace', () => {
  const icons = section(read('assets/DESIGN.template.md'), '## Icons');
  for (const row of ['| In code |', '| Buttons |']) {
    const line = icons.split('\n').find((l) => l.startsWith(row));
    assert.match(line, /replace/i, row);
  }
  const intro = icons.split('\n').find((l) => l.startsWith('The same action always uses the same icon'));
  assert.match(intro, /replace/i, 'action table intro');
});
