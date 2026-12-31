// The source scan (skills/enterprise-admin-ui/scripts/scan.mjs): every rule reports its mistake and stays quiet on the
// correct form beside it, ignore comments need a reason, and the output formats and exit codes are what docs/scan.md says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FORMATS, LEVELS, RULES, collectFiles, cssDeclarations, exitCode, formatGithub, formatMarkdown, formatSarif, formatText, maskComments, parseCli, parseMarkup, readSource, scan, scanSources } from '../skills/enterprise-admin-ui/scripts/scan.mjs';
import { ROOT } from '../tools/build-adapters.mjs';

const SCAN = join(ROOT, 'skills/enterprise-admin-ui/scripts/scan.mjs');
const run = (path, text, options) => scanSources([readSource(path, text)], options);
const rulesIn = (path, text, options) => [...new Set(run(path, text, options).filter((f) => f.ignored === null).map((f) => f.rule))];

// Per rule: sources that make the mistake, and sources close to it that do not. [file name, source]
const CASES = {
  'delete-without-confirm': {
    bad: [
      ['a.tsx', '<Button onClick={() => deleteOrder(order.id)}>Delete</Button>'],
      ['a.tsx', '<Button onClick={handleDelete}>Delete</Button>'],
      ['a.vue', '<template><button @click="orderApi.delete(row.id)">Delete</button></template>'],
    ],
    good: [
      ['a.tsx', '<><Button onClick={() => setPending(order)}>Delete</Button><AlertDialog open={!!pending} /></>'],
      ['a.tsx', '<Button onClick={() => { if (confirm(`Delete ${order.number}?`)) deleteOrder(order.id) }}>Delete</Button>'],
      ['a.tsx', '<Button onClick={() => onDelete(order.id)}>Delete</Button>'], // the parent decides
      ['a.tsx', '<Button onClick={() => removeFilter(key)}>Remove filter</Button>'],
    ],
  },
  'vague-confirm': {
    bad: [
      ['a.ts', 'if (confirm("Are you sure?")) remove(id)'],
      ['a.tsx', '<AlertDialogTitle>Are you sure you want to delete this item?</AlertDialogTitle>'],
      ['a.html', '<h2>Bạn có chắc chắn muốn xóa mục này không?</h2>'],
    ],
    good: [
      ['a.tsx', '<AlertDialogTitle>Delete order {order.number}?</AlertDialogTitle>'],
      ['a.tsx', '<p>Are you sure you want to delete order {order.number}? Its 3 shipments are cancelled too.</p>'],
    ],
  },
  'save-disabled-before-submit': {
    bad: [
      ['a.tsx', '<Button type="submit" disabled={!form.formState.isValid}>Save</Button>'],
      ['a.tsx', '<button disabled={isSubmitting || !isDirty}>Save changes</button>'],
      ['a.component.html', '<button type="submit" [disabled]="form.invalid">Save</button>'],
      ['a.js', 'save.disabled = !form.checkValidity();'],
    ],
    good: [
      ['a.tsx', '<Button type="submit" disabled={isSubmitting}>Save</Button>'],
      ['a.tsx', '<Button variant="ghost" disabled={!isDirty}>Reset</Button>'],
    ],
  },
  'csv-escaping': {
    bad: [
      ['a.ts', 'const csv = rows.map((r) => [r.name, r.total].join(",")).join("\\n"); new Blob([csv], { type: "text/csv" })'],
      ['a.ts', 'const q = (v) => `"${String(v).replace(/"/g, \'""\')}"`; const csv = rows.map((r) => r.map(q).join(",")); new Blob([csv], { type: "text/csv" })'],
    ],
    good: [
      ['a.ts', 'const q = (v) => { const t = /^[=+\\-@]/.test(v) ? "\'" + v : v; return `"${t.replace(/"/g, \'""\')}"` }; const csv = rows.map((r) => r.map(q).join(",")); new Blob([csv], { type: "text/csv" })'],
      ['a.ts', 'const names = people.map((p) => p.name).join(",")'],
    ],
  },
  'format-without-locale': {
    bad: [
      ['a.tsx', '<td className="text-right">{order.total.toLocaleString()}</td>'],
      ['a.tsx', '<span>{date.toLocaleDateString(undefined, { month: "short" })}</span>'],
      ['a.ts', 'const f = new Intl.NumberFormat()'],
      ['a.tsx', 'const label = `$${total.toFixed(2)}`'],
      ['a.tsx', '<p>${total.toFixed(2)}</p>'],
      ['a.js', "cell.textContent = '€' + total.toFixed(2)"],
    ],
    good: [
      ['a.tsx', '<td className="text-right">{order.total.toLocaleString(locale)}</td>'],
      ['a.ts', 'const f = new Intl.NumberFormat(locale, { style: "currency", currency })'],
      ['a.ts', 'const size = `${(bytes / 1024).toFixed(1)} KB`'],
      ['a.tsx', '<button data-day={day.toLocaleDateString()}>{label}</button>'],
    ],
  },
  'missing-state': {
    bad: [
      ['a.tsx', 'const { data = [] } = useQuery({ queryKey }); return <Table>{data.map((o) => <TableRow key={o.id} />)}</Table>'],
      ['a.tsx', 'const { data, isLoading } = useSWR("/orders"); if (isLoading) return <Skeleton />; return <table>{data.length === 0 ? <Empty /> : rows}</table>'],
    ],
    good: [
      ['a.tsx', 'const { data = [], isPending, isError, refetch } = useQuery({ queryKey }); return <Table>{isPending ? <SkeletonRows /> : isError ? <Failed onRetry={refetch} /> : data.length === 0 ? <EmptyOrders /> : rows}</Table>'],
      ['use-orders.ts', 'export const useOrders = () => useQuery({ queryKey, queryFn })'], // the page that renders it decides
    ],
  },
  'hidden-overridden': {
    bad: [
      ['a.html', '<div id="bulk" hidden class="flex gap-2">3 selected</div>'],
      ['a.tsx', '<div hidden={!open} className="grid gap-2">…</div>'],
    ],
    good: [
      ['a.html', '<style>[hidden] { display: none !important; }</style><div hidden class="flex">3 selected</div>'],
      ['a.html', '<div hidden class="md:flex">3 selected</div>'],
      ['a.html', '<div hidden="until-found" class="flex">3 selected</div>'],
    ],
  },
  'icon-button-name': {
    bad: [
      ['a.tsx', "import { Trash2 } from 'lucide-react'\n<Button size=\"icon\" onClick={ask}><Trash2 className=\"size-4\" /></Button>"],
      ['a.html', '<button type="button"><svg aria-hidden="true"><path d="M0 0"/></svg></button>'],
      ['a.vue', '<template><el-button :icon="Edit" circle></el-button></template>'],
      ['a.tsx', '<a href="/help"><HelpIcon /></a>'],
    ],
    good: [
      ['a.tsx', '<Button size="icon" aria-label={`Delete order ${o.number}`}><TrashIcon /></Button>'],
      ['a.tsx', '<Button><PlusIcon /> Create order</Button>'],
      ['a.tsx', '<Button><TrashIcon /><span className="sr-only">Delete order</span></Button>'],
      ['a.tsx', '<Button {...props}><TrashIcon /></Button>'],
      ['a.tsx', '<Button><Icon />{label}</Button>'],
      ['a.tsx', '<Tooltip title="Edit"><IconButton><EditIcon /></IconButton></Tooltip>'],
      ['a.tsx', "import { EditOutlined } from '@ant-design/icons'\n<Button><EditOutlined /></Button>"], // names itself "edit"
      ['a.html', '<button><svg role="img"><title>Edit order</title></svg></button>'],
      ['a.tsx', '<button><OrderTotal /></button>'], // renders text, as far as the scan can tell
    ],
  },
  'click-without-keyboard': {
    bad: [
      ['a.tsx', '<div onClick={() => open(order)}>Order DH-1043</div>'],
      ['a.tsx', '<TableRow onClick={() => router.push(url)}><TableCell>DH-1043</TableCell></TableRow>'],
      ['a.vue', '<template><span @click="toggle">More</span></template>'],
      ['a.html', '<div @click.stop="toggle()">Menu</div>'],
      ['a.html', '<div @click.prevent="toggle()">Menu</div>'],
      ['a.component.html', '<li (click)="select(item)">Item</li>'],
    ],
    good: [
      ['a.tsx', '<TableRow onClick={() => router.push(url)}><TableCell><Link href={url}>DH-1043</Link></TableCell></TableRow>'],
      ['a.tsx', '<div role="button" tabIndex={0} onKeyDown={onKey} onClick={open}>Order</div>'],
      ['a.tsx', '<div onClick={(e) => e.stopPropagation()}>Menu</div>'],
      ['a.tsx', '<div className="fixed inset-0 bg-black/50" onClick={close} />'],
      ['a.tsx', '<button onClick={open}>Open</button>'],
      ['a.html', '<div @click.outside="toggle()">Menu</div>'],
      ['a.html', '<div @click.away="toggle()">Menu</div>'],
      ['a.html', '<div @click.window="toggle()">Menu</div>'],
      ['a.html', '<div @click.document="toggle()">Menu</div>'],
      ['a.html', '<div @click.stop.outside.once="toggle()">Menu</div>'],
      ['a.vue', '<template><div @click.stop>Menu</div></template>'],
    ],
  },
  'img-alt': {
    bad: [['a.html', '<img src="/logo.svg">'], ['a.tsx', '<img src={logo} className="size-6" />']],
    good: [['a.html', '<img src="/logo.svg" alt="">'], ['a.vue', '<template><img :src="src" :alt="name"></template>'], ['a.tsx', '<img {...props} />']],
  },
  'placeholder-label': {
    bad: [
      ['a.html', '<input placeholder="Customer name">'],
      ['a.tsx', '<Input placeholder="Search orders" value={q} onChange={onChange} />'],
      ['a.html', '<label for="name">Name</label><input id="email" placeholder="name@company.com">'],
    ],
    good: [
      ['a.html', '<label for="name">Name</label><input id="name" placeholder="Minh Phát">'],
      ['a.tsx', '<label>Name <input placeholder="Minh Phát" /></label>'],
      ['a.tsx', '<FormItem><FormLabel>Email</FormLabel><FormControl><Input type="email" placeholder="name@company.com" {...field} /></FormControl></FormItem>'],
      ['a.html', '<input type="search" aria-label="Search orders" placeholder="Search orders">'],
      ['a.tsx', '<Label htmlFor={id}>Name</Label><Input id={id} placeholder="Minh Phát" />'],
    ],
  },
  'input-type': {
    bad: [
      ['a.html', '<label>Email <input name="email"></label>'],
      ['a.tsx', '<Input id="contactEmail" type="text" />'],
      ['a.tsx', '<input {...register("contact.phone")} />'],
      ['a.tsx', '<FormField name="email" render={({ field }) => (<FormItem><FormControl><Input {...field} /></FormControl></FormItem>)} />'],
    ],
    good: [
      ['a.html', '<label>Email <input type="email" name="email"></label>'],
      ['a.tsx', '<Input name="emailSubject" />'],
      ['a.tsx', '<Input name="email" type={type} />'],
    ],
  },
  'focus-ring-removed': {
    bad: [['a.tsx', '<button className="rounded px-3 outline-none">Save</button>'], ['a.css', 'input:focus { outline: none; }']],
    good: [
      ['a.tsx', '<button className="outline-none focus-visible:ring-2 focus-visible:ring-ring">Save</button>'],
      ['a.css', 'input:focus { outline: none; box-shadow: 0 0 0 2px var(--ring); }'],
      ['a.css', 'button:focus:not(:focus-visible) { outline: none; }'],
      ['a.tsx', '<main tabIndex={-1} className="outline-none">…</main>'],
    ],
  },
  'dialog-name': {
    bad: [['a.html', '<dialog id="confirm"><h2>Delete order?</h2></dialog>'], ['a.tsx', '<div role="dialog" className="fixed">…</div>']],
    good: [['a.html', '<dialog aria-labelledby="t"><h2 id="t">Delete order DH-1043?</h2></dialog>'], ['a.tsx', '<div role="dialog" aria-label="Filters">…</div>']],
  },
  'positive-tabindex': {
    bad: [['a.html', '<div tabindex="3">…</div>'], ['a.tsx', '<div tabIndex={1}>…</div>']],
    good: [['a.html', '<div tabindex="0">…</div>'], ['a.tsx', '<div tabIndex={-1}>…</div>']],
  },
  'numeric-align': {
    bad: [['a.tsx', '<TableCell className="px-3">{formatMoney(order.total)}</TableCell>'], ['a.tsx', '<td>{formatCurrency(o.total)}</td>'], ['a.tsx', '<td>{order.total.toLocaleString("vi-VN")}</td>'], ['a.tsx', '<td>{row.net} €</td>']],
    good: [
      ['a.tsx', '<TableCell className="px-3 text-right tabular-nums">{formatMoney(order.total)}</TableCell>'],
      ['a.tsx', '<td className="text-right">{row.net} €</td>'],
      ['a.tsx', '<td>{order.createdAt.toLocaleString("vi-VN")}</td>'],
      ['a.tsx', '<td className={cellClass}>{formatMoney(order.total)}</td>'],
      ['a.tsx', '<td>{formatDate(order.date)}</td>'],
      ['a.html', '<td class="num">${formatMoney(o.total)}</td>'],
    ],
  },
  'table-row-two-line': {
    bad: [['a.tsx', '<td><div className="font-medium">{c.name}</div><div className="text-xs">{c.email}</div></td>']],
    good: [
      ['a.tsx', '<td>{c.name}</td>'],
      ['a.tsx', '<td><Input value={v} /><p>{error}</p></td>'],
      ['a.tsx', '<td className="flex"><div>{c.name}</div><div>{c.code}</div></td>'],
    ],
  },
  'sticky-inert': {
    bad: [
      ['a.tsx', '<main className="min-h-screen overflow-y-auto">…</main>'],
      ['a.html', '<div class="overflow-x-auto"><table><thead class="sticky top-0"><tr><th>No.</th></tr></thead></table></div>'],
    ],
    good: [
      ['a.tsx', '<main className="h-screen overflow-y-auto">…</main>'],
      ['a.html', '<div class="max-h-96 overflow-auto"><table><thead class="sticky top-0"><tr><th>No.</th></tr></thead></table></div>'],
    ],
  },
  pagination: {
    bad: [['a.html', '<table></table><button>Load more</button>'], ['a.tsx', '<><DataTable data={rows} /><Button onClick={next}>Load 20 more</Button></>']],
    good: [['a.html', '<table></table><button>Next</button>'], ['a.html', '<p>Comments</p><button>Load more</button>']],
  },
  'uppercase-text': {
    bad: [
      ['a.tsx', '<th className="text-xs uppercase tracking-wider">Customer</th>'],
      ['a.css', 'th { text-transform: uppercase; }'],
      ['a.tsx', "<span style={{ textTransform: 'uppercase' }}>Customer</span>"],
      ['a.tsx', '<th className={cn("px-3", "uppercase")}>{label}</th>'],
    ],
    good: [['a.tsx', '<th className="text-sm font-medium">Customer</th>'], ['a.tsx', '<span className="uppercase">VND</span>'], ['a.css', 'th { text-transform: none; }']],
  },
  'no-gradient': {
    bad: [['a.tsx', '<header className="bg-gradient-to-r from-indigo-500 to-purple-600">…</header>'], ['a.css', '.hero { background: linear-gradient(90deg, #4f46e5, #9333ea); }']],
    good: [
      ['a.tsx', '<header className="bg-card">…</header>'],
      ['a.css', '.skeleton { background: linear-gradient(90deg, #eee, #ddd, #eee); }'],
      ['a.css', '.bar { background: linear-gradient(90deg, #1d4ed8 60%, #e2e8f0 60%); }'],
    ],
  },
  'no-backdrop-blur': {
    bad: [['a.tsx', '<header className="bg-white/70 backdrop-blur-md">…</header>'], ['a.css', '.bar { backdrop-filter: blur(8px); }']],
    good: [['a.tsx', '<header className="bg-background backdrop-blur-none">…</header>'], ['a.css', '.bar { backdrop-filter: none; }']],
  },
  'surface-shadow': {
    bad: [['a.tsx', '<div className="rounded-lg border bg-white p-4 shadow-sm">…</div>'], ['a.tsx', '<Card className="shadow-md">…</Card>']],
    good: [
      ['a.tsx', '<div className="rounded-md border bg-card p-4">…</div>'],
      ['a.tsx', '<DropdownMenuContent className="rounded-md border shadow-md">…</DropdownMenuContent>'],
      ['a.tsx', '<div role="dialog" aria-label="Filters"><div className="rounded border shadow-lg">…</div></div>'],
      ['a.html', "<div id=\"toast\"></div><script>toast.innerHTML = `<div class=\"rounded border bg-white shadow-lg\">${text}</div>`</script>"],
      ['a.tsx', '<CheckboxPrimitive.Root className="size-4 rounded-[4px] border shadow-xs" />'],
      ['a.tsx', '<button className="rounded border shadow-sm">Save</button>'],
    ],
  },
  'hover-lift': {
    bad: [['a.tsx', '<div className="transition hover:-translate-y-1">…</div>'], ['a.tsx', '<div className="hover:shadow-lg">…</div>'], ['a.tsx', '<div className="hover:scale-105">…</div>']],
    good: [['a.tsx', '<div className="hover:bg-muted">…</div>'], ['a.tsx', '<div className="data-[state=open]:scale-100">…</div>']],
  },
  'radius-scale': {
    bad: [['a.tsx', '<div className="rounded-2xl border">…</div>'], ['a.css', '.card { border-radius: 16px; }'], ['a.tsx', '<div className="rounded-[12px]">…</div>']],
    good: [
      ['a.tsx', '<div className="rounded-md border">…</div>'],
      ['a.css', '.badge { border-radius: 999px; }'],
      ['a.css', '.dialog { border-radius: 0.5rem; }'],
      ['a.vue', '<template><div class="rounded-xl">…</div></template><style>:root { --radius-xl: 8px; }</style>'],
    ],
  },
  'emoji-icon': {
    bad: [['a.html', '<nav><a href="/orders">📦 Orders</a></nav>'], ['a.ts', "const nav = [{ title: 'Orders', icon: '📦' }]"], ['a.tsx', '<PageHeader title="🚀 Launch" />']],
    good: [['a.html', '<nav><a href="/orders">Orders</a></nav>'], ['a.html', '<button>© 2026</button>'], ['a.html', '<p>Thanks 🎉</p>']],
  },
  'greeting-header': {
    bad: [['a.tsx', '<h1>{`Good morning, ${user.name}`}</h1>'], ['a.tsx', '<PageHeader title="Welcome back, Hoa" />'], ['a.html', '<h1>Xin chào, Hoa</h1>']],
    good: [['a.tsx', '<h1>Dashboard</h1>'], ['a.ts', "const mail = 'Good morning'"]],
  },
  'pie-donut-gauge': {
    bad: [['a.tsx', '<PieChart><Pie data={d} /></PieChart>'], ['a.ts', "new Chart(ctx, { type: 'doughnut', data })"], ['a.css', '.ring { background: conic-gradient(#1d4ed8 62%, #e2e8f0 0); }']],
    good: [['a.tsx', '<BarChart data={d}><Bar dataKey="v" /></BarChart>'], ['a.ts', "const pie = { type: 'pie', price: 4 }"]],
  },
  'decorative-chart': {
    bad: [['a.tsx', '<AreaChart data={d}><YAxis hide /><Area dataKey="v" /></AreaChart>']],
    good: [['a.tsx', '<AreaChart data={d}><YAxis label="Orders" /><Area dataKey="v" /></AreaChart>'], ['a.tsx', '<YAxis hide={false} label="Orders" />']],
  },
  'navy-sidebar-indigo-accent': {
    bad: [['a.tsx', '<aside className="w-64 bg-slate-900 text-slate-300">…</aside>']],
    good: [['a.tsx', '<aside className="w-64 bg-sidebar dark:bg-slate-900">…</aside>'], ['a.tsx', '<div className="bg-slate-900">…</div>']],
  },
  'rainbow-status': {
    bad: [['a.ts', "const c = { a: 'bg-yellow-100 text-yellow-800', b: 'bg-purple-100 text-purple-700', c: 'bg-blue-100 text-blue-700', d: 'bg-green-100 text-green-700', e: 'bg-pink-100 text-pink-700' }"]],
    good: [['a.ts', "const c = { info: 'bg-blue-50 text-blue-700', ok: 'bg-green-50 text-green-700', warn: 'bg-amber-50 text-amber-800', bad: 'bg-red-50 text-red-700', n: 'bg-slate-100 text-slate-700' }"]],
  },
  'icon-soup': {
    bad: [['a.tsx', "import { Trash2 } from 'lucide-react'\nimport { PencilIcon } from '@heroicons/react/24/outline'"]],
    good: [['a.tsx', "import { Trash2 } from 'lucide-react'\nimport { Pencil } from 'lucide-react'"]],
  },
  'demo-state-switcher': {
    bad: [['a.html', '<div><button>Data</button><button>Empty</button><button>Loading</button><button>Error</button></div>']],
    good: [['a.html', '<div><button>All</button><button>Pending</button><button>Error</button></div>']],
  },
  'ignore-without-reason': {
    bad: [['a.tsx', '{/* eaui-ignore no-gradient */}'], ['a.tsx', '{/* eaui-ignore no-such-rule: because */}']],
    good: [['a.tsx', '{/* eaui-ignore no-gradient: brand header, agreed with design */}']],
  },
};

test('every rule has a failing and a passing source', () => {
  assert.deepEqual(Object.keys(CASES).sort(), RULES.map((r) => r.id).sort());
  for (const rule of RULES) {
    assert.ok(LEVELS.includes(rule.level) && ['error', 'warn'].includes(rule.severity), rule.id);
    assert.ok(rule.what && rule.fix, `${rule.id} says what is wrong and how to fix it`);
  }
});

for (const [rule, { bad, good }] of Object.entries(CASES)) {
  test(`${rule}: reported on the mistake, quiet beside it`, () => {
    for (const [path, text] of bad) assert.ok(rulesIn(path, text).includes(rule), `not reported in ${path}: ${text}`);
    for (const [path, text] of good) assert.ok(!rulesIn(path, text).includes(rule), `reported in ${path}: ${text}`);
  });
}

test('the rules the audit measures too have the audit\'s name', async () => {
  await import('../skills/enterprise-admin-ui/scripts/audit.js');
  const audit = new Set(globalThis.enterpriseAdminAudit.rules);
  const tells = readFileSync(join(ROOT, 'skills/enterprise-admin-ui/references/anti-patterns.md'), 'utf8');
  const entries = new Set(Array.from(tells.matchAll(/^### (\S+)/gm), (m) => m[1]));
  const own = ['delete-without-confirm', 'vague-confirm', 'csv-escaping', 'format-without-locale', 'missing-state', 'click-without-keyboard', 'img-alt', 'focus-ring-removed', 'dialog-name', 'positive-tabindex', 'ignore-without-reason'];
  for (const { id } of RULES) assert.ok(audit.has(id) || entries.has(id) || own.includes(id), `${id}: use the audit rule or the anti-patterns heading that covers it`);
});

test('lines and columns point at the element', () => {
  const [finding] = run('a.html', '<main>\r\n  <p>One</p>\r\n    <img src="x.png">\r\n</main>');
  assert.deepEqual([finding.rule, finding.line, finding.column], ['img-alt', 3, 5]);
});

test('markup: nested attributes, expressions, comments and generics are read as code, not as tags', () => {
  const names = (text, js) => parseMarkup(maskComments(text, js ? 'js' : 'markup'), { js }).elements.map((e) => e.name);
  assert.deepEqual(names('const [a] = useState<Order[]>([]); const m = new Map<string, Order>(); if (a < b && c > d) {}', true), []);
  assert.deepEqual(names('<Field render={({ field }) => (<Input {...field} />)}><p>Don\'t</p></Field>', true), ['Field', 'Input', 'p']);
  assert.deepEqual(names('{/* <img src="x"> */}<p>{open && <b>Yes</b>}</p>', true), ['p', 'b']);
  assert.deepEqual(names('<!-- <img src="x"> --><ul><li>One<li>Two</ul>', false), ['ul', 'li', 'li']);
  assert.deepEqual(names('<script>rows.innerHTML = list.map((o) => `<tr class="${o.late ? "late" : ""}"><td>${o.no}</td></tr>`)</script>', false), ['script', 'tr', 'td']);
  assert.deepEqual(names('<a href="https://example.com/x">Site</a>', true), ['a']);
});

test('Angular: an inline template gets the findings of the same markup in an HTML file', () => {
  const markup = [
    '<img src="logo.png">',
    '<img [src]="company.logo">',
    '<div class="card" (click)="open(order)">Order {{ order.code }}</div>',
    '<button (click)="remove(order)"><i class="pi pi-trash"></i></button>',
    '<button><i class="pi pi-trash"></i></button>',
    '<input type="text" [(ngModel)]="query" placeholder="Search orders">',
    '<input type="text" placeholder="Search orders">',
  ].join('\n');
  const component = (template) => `@Component({\n  template: \`\n${template}\n  \`,\n})\nexport class OrdersComponent {}`;
  const found = (path, text, offset = 0) => run(path, text).map((f) => [f.line - offset, f.rule]).sort((a, b) => a[0] - b[0]);
  const html = found('orders.component.html', markup);
  assert.deepEqual(html.map(([line]) => line), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(found('orders.component.ts', component(markup), 2), html);

  assert.deepEqual(found('orders.component.ts', component('<img [src]="logo" [alt]="name">')), []);
  const names = (text) => parseMarkup(text, { js: true }).elements.map((e) => e.attrs.map((a) => a.name));
  const bindings = ['[attr.aria-label]', '[class.w-1/2]', '[style.width.%]', '(keydown.enter)', '(@slide.done)', '*ngFor', '#row'];
  assert.deepEqual(names(component(`<li ${bindings.map((name) => `${name}="x"`).join(' ')}></li><li #last *cdkPortal></li>`)), [bindings, ['#last', '*cdkPortal']]);
});

test('Angular: brackets in TypeScript open no tag', () => {
  for (const code of [
    'const [rows, setRows] = useState<Order[]>([]);',
    'orders = signal<Order[]>([]); byId = new Map<string, [number, Order]>();',
    'const first = <T>(rows: T[]) => rows[0]; const pick = <T extends object>(row: T, key: keyof T) => row[key];',
    'const late = days <limit [0] > 3; const due = days <limit (order) > 3;',
    'class Store<T> { #rows: T[] = []; get = (i: number) => i <this.#rows.length ? this.#rows[i] : null; }',
  ]) assert.deepEqual(parseMarkup(code, { js: true }).elements.map((e) => e.name), [], code);
});

test('CSS: declarations keep their selector through nesting, strings and data URLs', () => {
  const css = '@media (min-width: 40em) { .a { color: red; background: url("data:image/svg+xml;x}") } } .b { &:hover { outline: 0 } }';
  assert.deepEqual(cssDeclarations(css).map((d) => [d.selector, d.prop]), [['@media (min-width: 40em) .a', 'color'], ['@media (min-width: 40em) .a', 'background'], ['.b &:hover', 'outline']]);
});

test('hidden is safe where the project says so: Tailwind 4, or a reset in its CSS; a page counts only for itself', () => {
  const tsx = readSource('a.tsx', '<div hidden={!open} className="flex">…</div>');
  const rules = (sources, options) => scanSources(sources, options).map((f) => f.rule);
  assert.deepEqual(rules([tsx]), ['hidden-overridden']);
  assert.deepEqual(rules([tsx], { packageJson: { devDependencies: { tailwindcss: '^3.4.19' } } }), ['hidden-overridden']);
  assert.deepEqual(rules([tsx], { packageJson: { devDependencies: { tailwindcss: '^4.3.5' } } }), []);
  assert.deepEqual(rules([tsx, readSource('globals.css', '[hidden] { display: none !important; }')]), []);
  assert.deepEqual(rules([tsx, readSource('demo.html', '<style>[hidden] { display: none !important; }</style>')]), ['hidden-overridden']);
  const cdn = readSource('a.html', '<script src="https://cdn.tailwindcss.com"></script><div hidden class="flex">…</div>');
  assert.deepEqual(rules([cdn], { packageJson: { devDependencies: { tailwindcss: '^4.3.5' } } }), ['hidden-overridden'], 'the CDN script is Tailwind 3');
});

test('template comments hide markup and keep line numbers and ignore reasons', () => {
  const comments = [
    ['blade.php', '{{--', '--}}'], ['hbs', '{{!--', '--}}'], ['handlebars', '{{!', '}}'],
    ['twig', '{#', '#}'], ['njk', '{#', '#}'], ['cshtml', '@*', '*@'], ['razor', '@*', '*@'],
    ['erb', '<%#', '%>'], ['ejs', '<%#', '%>'], ['liquid', '{% comment %}', '{% endcomment %}'],
  ];
  for (const [ext, open, close] of comments) {
    const text = [
      `${open} <img src="old.png">`, `<div onclick="go()">Open</div> ${close}`,
      '<img src="live.png">', `${open} eaui-ignore img-alt: decorative ${close}`, '<img src="border.png">',
    ].join('\r\n');
    const findings = run(`orders.${ext}`, text);
    assert.deepEqual(findings.map((f) => [f.rule, f.line, f.ignored]), [
      ['img-alt', 3, null], ['img-alt', 5, 'decorative'],
    ], ext);
  }
});

test('template delimiters in an HTML ignore reason are kept', () => {
  const result = run('orders.html', '<!-- eaui-ignore img-alt: label comes from {{ name }} above -->\n<img src="icon.png">');
  assert.equal(result[0].ignored, 'label comes from {{ name }} above');
});

test('Svelte control flow is not a Twig comment', () => {
  const text = '{#if show}{#each rows as row}<img src="icon.png">{/each}{/if}{#if more}#}{/if}';
  assert.deepEqual(rulesIn('orders.svelte', text), ['img-alt']);
});

test('eaui-ignore: with a reason it covers its line, the next line or the file; the reason is kept', () => {
  const next = run('a.tsx', '{/* eaui-ignore img-alt: decorative, the name is beside it */}\n<img src="a.png" />\n<img src="b.png" />');
  assert.deepEqual(next.map((f) => [f.line, f.ignored]), [[2, 'decorative, the name is beside it'], [3, null]]);
  const same = run('a.html', '<img src="a.png"> <!-- eaui-ignore img-alt: decorative -->');
  assert.deepEqual(same.map((f) => f.ignored), ['decorative']);
  const file = run('a.html', '<!-- eaui-ignore-file img-alt, dialog-name: print view -->\n\n\n<img src="a.png"><dialog></dialog>');
  assert.ok(file.length === 2 && file.every((f) => f.ignored === 'print view'));
  const bare = run('a.html', '<!-- eaui-ignore img-alt -->\n<img src="a.png">');
  assert.deepEqual(bare.map((f) => [f.rule, f.ignored]).sort(), [['ignore-without-reason', null], ['img-alt', null]].sort());
});

const project = (files) => {
  const dir = mkdtempSync(join(tmpdir(), 'eaui-scan-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
};

test('files: dependencies, build output, tests and minified files are left out of a folder; a named file is read', () => {
  const bad = '<img src="x">';
  const dir = project({ 'src/a.html': bad, 'src/node_modules/p/b.html': bad, 'src/dist/c.html': bad, 'src/d.test.tsx': bad, 'src/.next/e.html': bad, 'src/f.min.css': '', 'src/marketing/g.html': bad, 'src/notes.md': bad,
    'src/tests/Feature/OrderCardTest.php': bad, 'src/test/view.html': bad, 'src/spec/card.html': bad });
  try {
    const names = (targets, options) => collectFiles(targets, { cwd: dir, ...options }).files.map((f) => f.slice(dir.length + 1).replace(/\\/g, '/'));
    assert.deepEqual(names(['src']), ['src/a.html', 'src/marketing/g.html']);
    assert.deepEqual(names(['src'], { exclude: ['marketing'] }), ['src/a.html']);
    assert.deepEqual(names(['src/tests']), ['src/tests/Feature/OrderCardTest.php']);
    assert.deepEqual(names(['src/test']), ['src/test/view.html']);
    assert.deepEqual(names(['src/spec']), ['src/spec/card.html']);
    assert.deepEqual(names(['src/d.test.tsx']), ['src/d.test.tsx']);
    assert.throws(() => names(['src/notes.md']), /Not a source file the scan reads: src\/notes\.md/);
    assert.throws(() => names(['nowhere']), /Not found: nowhere/);
    assert.deepEqual(scan(['src'], { cwd: dir }).findings.map((f) => f.path), ['src/a.html', 'src/marketing/g.html']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const sample = () => {
  const findings = run('src/orders.tsx', '<><img src="a.png" />\n<th className="uppercase">Customer, name: 100%</th></>');
  return { tool: 'enterprise-admin-ui-scan', files: 1, skipped: [], findings, ignored: [] };
};

test('text: Review mode\'s lines, grouped by level, then the counts', () => {
  const text = formatText(sample());
  assert.match(text, /^a11y\n {2}✗ src\/orders\.tsx:1 — img-alt — Add alt=/);
  assert.match(text, /\ntells\n {2}! src\/orders\.tsx:2 — uppercase-text — Use sentence case/);
  assert.match(text, /\ndata 0 · states 0 · a11y 1 · layout 0 · tells 1\n1 error, 1 warning\. 1 file scanned\.$/);
  const many = { ...sample(), findings: run('a.html', Array(14).fill('<img src="x">').join('\n')) };
  assert.match(formatText(many), /… 4 more img-alt \(--all lists them\)/);
  assert.doesNotMatch(formatText(many, { all: true }), /more img-alt/);
  assert.match(formatText({ ...sample(), findings: [] }), /^No findings\. 1 file scanned\./);
});

test('markdown, github and sarif carry every finding', () => {
  const result = sample();
  assert.match(formatMarkdown(result), /\| ❌ \| `src\/orders\.tsx:1` \| \[img-alt\]\(https:\/\/github\.com\/vietIT2002\/enterprise-admin-ui\/blob\/main\/docs\/scan\.md#img-alt\) \|/);
  assert.match(formatGithub(result), /^::error file=src\/orders\.tsx,line=1,col=3,title=img-alt::An image with no alt attribute\. /);
  assert.match(formatGithub(result), /\n::warning file=src\/orders\.tsx,line=2,col=1,title=uppercase-text::/);
  const ignored = { ...run('b.html', '<!-- eaui-ignore img-alt: decorative -->\n<img src="x">')[0] };
  const { runs, version } = formatSarif({ ...result, ignored: [ignored] });
  assert.equal(version, '2.1.0');
  assert.equal(runs[0].tool.driver.rules.length, RULES.length);
  assert.deepEqual(runs[0].results.map((r) => [r.ruleId, r.level, r.locations[0].physicalLocation.region.startLine]), [['img-alt', 'error', 1], ['uppercase-text', 'warning', 2], ['img-alt', 'error', 2]]);
  assert.ok(runs[0].results.every((r) => runs[0].tool.driver.rules[r.ruleIndex].id === r.ruleId));
  assert.deepEqual(runs[0].results[2].suppressions, [{ kind: 'inSource', justification: 'decorative' }]);
});

test('exit code: 0 with warnings, 1 with an error or --strict', () => {
  const only = (severity) => ({ ...sample(), findings: sample().findings.filter((f) => f.severity === severity) });
  assert.equal(exitCode(only('warn'), false), 0);
  assert.equal(exitCode(only('warn'), true), 1);
  assert.equal(exitCode(only('error'), false), 1);
  assert.equal(exitCode({ ...sample(), findings: [] }, true), 0);
});

test('arguments: formats, rule names and a missing target are checked', () => {
  assert.equal(parseCli(['src', '--json']).format, 'json');
  assert.deepEqual(parseCli(['src', '--rule', 'img-alt,no-gradient']).rules, ['img-alt', 'no-gradient']);
  assert.ok(!parseCli(['src', '--skip', 'no-gradient']).rules.includes('no-gradient'));
  assert.throws(() => parseCli(['src', '--format', 'xml']), new RegExp(`Use one of: ${FORMATS.join(', ')}`));
  assert.throws(() => parseCli(['src', '--rule', 'nope']), /Unknown rule "nope" in --rule/);
  assert.throws(() => parseCli([]), /Give a folder or a file/);
});

test('the command prints, writes the job summary and exits as documented', () => {
  const dir = project({ 'src/a.html': '<img src="x">', 'src/ok.html': '<p class="uppercase">Customer</p>' });
  const go = (args, env = {}) => spawnSync(process.execPath, [SCAN, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '', ...env } });
  try {
    const bad = go(['src']);
    assert.equal(bad.status, 1, bad.stderr);
    assert.match(bad.stdout, /✗ src\/a\.html:1 — img-alt/);
    assert.equal(go(['src/ok.html']).status, 0);
    assert.equal(go(['src/ok.html', '--strict']).status, 1);
    assert.equal(JSON.parse(go(['src', '--format', 'json']).stdout).findings.length, 2);
    const summary = join(dir, 'summary.md');
    assert.match(go(['src', '--format', 'github'], { GITHUB_STEP_SUMMARY: summary }).stdout, /^::error file=src\/a\.html,line=1/);
    assert.match(readFileSync(summary, 'utf8'), /^### Source scan/);
    const none = go(['missing']);
    assert.equal(none.status, 2);
    assert.match(none.stderr, /Not found: missing/);
    assert.match(go(['--list-rules']).stdout, /^data +warn +delete-without-confirm/);
    assert.equal(go(['--list-rules']).stdout.trim().split('\n').length, RULES.length);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the skill\'s own templates and the example app have no finding', () => {
  const out = execFileSync(process.execPath, [SCAN, 'skills/enterprise-admin-ui/assets', 'tests/app', '--strict'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(out, /^No findings\./);
});

test('docs/scan.md has one entry per rule, in the order of the scan, and marks the errors', () => {
  const doc = readFileSync(join(ROOT, 'docs/scan.md'), 'utf8').replace(/\r\n?/g, '\n');
  const entries = [...doc.matchAll(/^#### (\S+)\n(.+)$/gm)];
  assert.deepEqual(entries.map((m) => m[1]), RULES.map((r) => r.id));
  assert.deepEqual(entries.filter((m) => m[2].startsWith('**Error.**')).map((m) => m[1]), RULES.filter((r) => r.severity === 'error').map((r) => r.id));
  for (const [, id, text] of entries) if (id !== 'ignore-without-reason') assert.match(text, /\*\*Fix:\*\*/, `${id} says how to fix it`);
});

test('the sample output in docs/scan.md is what the scan prints for that file', () => {
  const doc = readFileSync(join(ROOT, 'docs/scan.md'), 'utf8').replace(/\r\n?/g, '\n');
  const sample = doc.match(/```text\n\$ node [^\n]*OrdersPage\.tsx\n([\s\S]*?)```/)[1].trimEnd();
  const { stdout, status } = spawnSync(process.execPath, [SCAN, 'OrdersPage.tsx'], { cwd: join(ROOT, 'tests/fixtures/scan'), encoding: 'utf8' });
  assert.equal(stdout.replace(/\r\n/g, '\n').trimEnd(), sample);
  assert.equal(status, 1);
});

test('the npx command runs the scan and the audit, and exits as they do', () => {
  const cli = (...args) => spawnSync(process.execPath, [join(ROOT, 'tools/cli.mjs'), ...args], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).bin['enterprise-admin-ui'], 'tools/cli.mjs');
  const scanned = cli('scan', 'tests/fixtures/scan', '--format', 'json');
  assert.equal(scanned.status, 1);
  assert.equal(JSON.parse(scanned.stdout).findings.length, 7);
  assert.match(cli('audit', '--help').stdout, /^Usage: node audit-cli\.mjs/);
  assert.equal(cli().status, 0);
  const wrong = cli('lint');
  assert.equal(wrong.status, 2);
  assert.match(wrong.stderr, /Unknown command "lint"/);
});
