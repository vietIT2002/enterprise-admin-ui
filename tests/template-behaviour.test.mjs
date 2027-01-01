// How the page templates behave for a person at the screen: focus, selection, menus, messages, the URL, small windows
// and print. Agents copy these files, so each rule of the skill that they show is checked here in a real browser.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { ROOT } from '../tools/build-adapters.mjs';

const DIR = join(ROOT, 'skills/enterprise-admin-ui/assets/templates');
const ALL = ['list', 'detail', 'form'];
const ATTACK = '"><img src=x onerror="window.ran = 1">';
let browser;

before(async () => {
  try {
    browser = await chromium.launch();
  } catch {
    browser = await chromium.launch({ channel: 'chrome' });
  }
});

after(async () => {
  if (browser) await browser.close();
});

// Runs the checks on a freshly opened template. Requests outside the file system are blocked; a script error fails the test.
async function open(name, { query = '', width = 1440, height = 900, clock = false }, check) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(4000);
  try {
    await page.route('**/*', (route) => (route.request().url().startsWith('file:') ? route.continue() : route.abort('internetdisconnected')));
    if (clock) await page.clock.install({ time: '2026-11-06T08:00:00' });
    await page.goto(pathToFileURL(join(DIR, `${name}.html`)).href + query);
    if (clock) await page.clock.pauseAt('2026-11-06T09:00:00'); // from here only runFor() moves the time
    await check(page);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

const focused = (page) => page.evaluate(() => document.activeElement.id || document.activeElement.tagName);
const text = async (page, selector) => (await page.locator(selector).innerText()).replace(/\s+/g, ' ').trim();
const visible = (page, selector) => page.locator(selector).isVisible();
const query = (page) => new URL(page.url()).search;
const press = async (page, ...keys) => { for (const key of keys) await page.keyboard.press(key); };
const search = async (page, value) => {
  await page.locator('#q').fill(value);
  await page.waitForFunction((q) => new URLSearchParams(location.search).get('q') === q, value);
};
async function fillOrder(page) {
  await page.selectOption('#customer', { index: 1 });
  await page.fill('#email', 'binh@minhphat.example');
  await page.fill('#address', '12 Le Loi');
  await page.fill('#deliver', '2026-12-01');
  await page.locator('#lines select').first().selectOption({ index: 1 });
}

// Safety

test('list: a search from the URL and a customer name show as typed and never run', async () => {
  await open('list', { query: `?q=${encodeURIComponent(ATTACK)}` }, async (page) => {
    assert.ok((await text(page, '#chips')).includes(ATTACK));
    await page.click('#empty-action');
    await page.evaluate((name) => { orders[0].customer = name; render(); }, ATTACK);
    const cell = page.locator('#rows tr').first().locator('td').nth(2);
    assert.equal(await cell.innerText(), ATTACK);
    assert.equal(await cell.getAttribute('title'), ATTACK);
    assert.equal(await page.evaluate(() => window.ran), undefined);
  });
});

test('detail and form: product names, notes and typed quantities show as typed and never run', async () => {
  await open('detail', {}, async (page) => {
    await page.evaluate((name) => { lines[0].product = name; activity[0].what = name; render(); }, ATTACK);
    assert.ok((await text(page, '#lines')).includes(ATTACK));
    assert.ok((await text(page, '#activity')).includes(ATTACK));
    assert.equal(await page.evaluate(() => window.ran), undefined);
  });
  await open('form', {}, async (page) => {
    await page.evaluate((name) => { PRODUCTS[name] = 1; }, ATTACK);
    await page.locator('#lines input').fill(ATTACK);
    await page.click('#add-line');
    assert.equal(await page.locator('#lines input').first().inputValue(), ATTACK);
    assert.equal(await page.locator('#lines select').first().locator('option').last().textContent(), ATTACK);
    assert.equal(await page.evaluate(() => window.ran), undefined);
  });
});

// Focus and rendering

test('list: focus stays where the person works when the page redraws', async () => {
  await open('list', { query: '?q=a&channel=Online' }, async (page) => {
    const box = page.locator('#rows input[type=checkbox]').first();
    await box.focus();
    await press(page, 'Space');
    assert.equal(await box.isChecked(), true, 'Space ticks the row');
    await press(page, 'Space');
    assert.equal(await box.isChecked(), false, 'Space again unticks it');

    const tab = page.locator('#tabs button').nth(1);
    await tab.focus();
    await press(page, 'Enter');
    assert.equal(await tab.evaluate((el) => el === document.activeElement), true, 'the status tab keeps focus');

    const chip = page.locator('#chips button:visible');
    await chip.first().focus();
    await press(page, 'Enter');
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Remove filter Channel: Online', 'then the next chip');
    await press(page, 'Enter');
    assert.equal(await focused(page), 'q', 'after the last chip, the search box');

    await page.locator('#rows input[type=checkbox]').first().check();
    await page.locator('#bulk-clear').focus();
    await press(page, 'Enter');
    assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('table'))), true, 'after Clear selection, the table');
  });
});

test('form: choosing a product and typing a quantity keep focus and the inputs', async () => {
  await open('form', {}, async (page) => {
    const select = page.locator('#lines select');
    await select.focus();
    await page.evaluate(() => { window.before = [...document.querySelectorAll('#lines select, #lines input')]; });
    const products = await select.locator('option').evaluateAll((all) => all.map((el) => el.value));
    // On macOS an arrow key opens the list instead of changing the value; letters work everywhere.
    for (const product of process.platform === 'darwin' ? [] : products.slice(1)) {
      await press(page, 'ArrowDown');
      assert.equal(await select.inputValue(), product);
      assert.equal(await page.evaluate(() => document.activeElement === window.before[0]), true, 'focus stays on the product');
    }
    await page.keyboard.type('ste');
    assert.equal(await select.inputValue(), 'Steel shelf 120 cm');
    assert.equal(await page.evaluate(() => document.activeElement === window.before[0]), true, 'focus stays on the product');
    await select.selectOption('Safety gloves (box of 50)');
    await page.locator('#lines input').focus();
    await press(page, 'ControlOrMeta+a', '1', '2');
    assert.ok((await text(page, '#lines')).includes('170.40'), 'the line amount follows');
    assert.ok((await text(page, '#totals')).includes('187.44'), 'the total follows');
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('#lines select, #lines input')].every((el, i) => el === window.before[i])), true, 'the same inputs');
  });
});

test('form: after a line is removed, focus goes to the next line or to Add line, and Undo brings it back', async () => {
  await open('form', {}, async (page) => {
    await page.click('#add-line');
    await page.click('#add-line');
    const selects = page.locator('#lines select');
    await selects.nth(1).selectOption({ index: 2 });
    const product = await selects.nth(1).inputValue();
    const next = await selects.nth(2).getAttribute('id');
    await page.locator('#lines [aria-label="Remove line 2"]').press('Enter');
    assert.equal(await focused(page), next);
    await page.click('#undo');
    assert.equal(await selects.nth(1).inputValue(), product);
    await page.locator('#lines [aria-label="Remove line 3"]').press('Enter');
    assert.equal(await focused(page), 'add-line');
    await page.locator('#lines [aria-label="Remove line 2"]').press('Enter');
    await page.locator('#lines [aria-label="Remove line 1"]').press('Enter');
    assert.equal(await selects.count(), 1, 'removing the only line clears it');
    assert.equal(await focused(page), await selects.getAttribute('id'));
    await selects.selectOption({ index: 1 });
    await page.click('#lines [aria-label="Remove line 1"]');
    assert.equal(await selects.inputValue(), '');
    await page.click('#undo');
    assert.equal(await selects.count(), 1, 'Undo replaces the cleared line');
    assert.notEqual(await selects.inputValue(), '');
  });
});

// List: selection, search, sorting, the URL

test('list: a change of view clears the selection, and Export never counts hidden rows', async () => {
  const changes = {
    tab: (page) => page.locator('#tabs button').nth(1).click(),
    channel: (page) => page.selectOption('#f-channel', 'Online'),
    search: (page) => search(page, 'an'),
    sort: (page) => page.click('[data-sort=total]'),
    page: (page) => page.click('#next'),
    'page size': (page) => page.selectOption('#page-size', '50'),
  };
  for (const [name, change] of Object.entries(changes)) {
    await open('list', {}, async (page) => {
      await page.locator('#rows input[type=checkbox]').first().check();
      assert.equal(await text(page, '#btn-export'), 'Export 1 selected');
      await change(page);
      assert.equal(await visible(page, '#bulk'), false, `${name}: no bulk bar`);
      assert.match(await text(page, '#btn-export'), /^Export \d+ orders$/, name);
      assert.equal(await page.locator('#rows input:checked').count(), 0, name);
    });
  }
  await open('list', {}, async (page) => {
    await page.check('#select-page');
    await page.click('#bulk-all');
    assert.equal(await text(page, '#btn-export'), 'Export 48 selected');
    await page.locator('#rows input[type=checkbox]').first().uncheck();
    assert.equal(await text(page, '#btn-export'), 'Export 24 selected', 'the other rows of the page stay selected');
  });
});

test('list: search ignores accents', async () => {
  await open('list', {}, async (page) => {
    await page.evaluate(() => { orders[3].customer = 'Nguyễn Văn Đức'; });
    for (const words of ['nguyen', 'duc', 'Đức']) {
      await page.fill('#q', words);
      await page.waitForFunction(() => document.querySelectorAll('#rows tr').length === 1);
      assert.ok((await text(page, '#rows')).includes('Nguyễn Văn Đức'), words);
      await page.fill('#q', '');
      await page.waitForFunction(() => document.querySelectorAll('#rows tr').length > 1);
    }
  });
});

test('list: the sorted column shows its direction, and the third click goes back to the default order', async () => {
  await open('list', {}, async (page) => {
    const sorted = () => page.$$eval('th[aria-sort]', (all) => all.map((th) => `${th.innerText.trim()} ${th.getAttribute('aria-sort')} ${th.querySelector('use').getAttribute('href')} ${getComputedStyle(th.querySelector('svg')).opacity}`));
    const start = ['Date descending #i-chevron-down 1'];
    assert.deepEqual(await sorted(), start);
    const icon = page.locator('[data-sort=customer] svg');
    assert.equal(await icon.evaluate((el) => getComputedStyle(el).opacity), '0');
    await page.hover('[data-sort=customer]');
    assert.equal(await icon.evaluate((el) => getComputedStyle(el).opacity), '0.5', 'muted on hover');
    await page.click('[data-sort=customer]');
    assert.deepEqual(await sorted(), ['Customer ascending #i-chevron-up 1']);
    assert.equal(query(page), '?sort=customer');
    await page.click('[data-sort=customer]');
    assert.deepEqual(await sorted(), ['Customer descending #i-chevron-down 1']);
    await page.click('[data-sort=customer]');
    assert.deepEqual(await sorted(), start);
    assert.equal(query(page), '');
  });
});

test('list: the URL keeps page and size, and Back returns to the earlier tab and page', async () => {
  await open('list', { query: '?page=2' }, async (page) => {
    assert.match(await text(page, '#page-range'), /^26–48 of 48$/);
    await page.selectOption('#page-size', '50');
    assert.equal(query(page), '?size=50', 'a new page size goes to page 1');
    await page.selectOption('#page-size', '25');
    await page.click('#next');
    assert.equal(query(page), '?page=2');
    await page.click('#tabs button:nth-child(2)');
    assert.equal(query(page), '?status=Draft');
    const entries = await page.evaluate(() => history.length);
    await search(page, 'phat');
    assert.equal(query(page), '?status=Draft&q=phat');
    assert.equal(await page.evaluate(() => history.length), entries, 'typing adds no history entry');
    await page.evaluate(() => { window.sameDocument = true; history.back(); });
    await page.waitForFunction(() => location.search === '?page=2');
    assert.match(await text(page, '#page-range'), /^26–48 of 48$/);
    assert.equal(await page.locator('#q').inputValue(), '');
    assert.equal(await page.evaluate(() => window.sameDocument), true);
  });
  await open('list', { query: '?size=100&page=9&sort=nonsense&status=Nope' }, async (page) => {
    assert.match(await text(page, '#page-range'), /^1–48 of 48$/, 'unknown values are ignored');
  });
});

test('list: page sizes, the range on the left and a 24px hit area for the row checkboxes', async () => {
  await open('list', {}, async (page) => {
    assert.deepEqual(await page.locator('#page-size option').allInnerTexts(), ['25', '50', '100']);
    const left = async (selector) => (await page.locator(selector).boundingBox()).x;
    assert.ok(await left('#page-range') < await left('#page-size') && await left('#page-size') < await left('#prev'));
    for (const id of ['#select-page', '#rows input[type=checkbox] >> nth=0']) {
      const box = await page.locator(id).boundingBox();
      await page.mouse.click(box.x + box.width / 2 - 11, box.y + box.height / 2 - 11);
      assert.equal(await page.locator(id).isChecked(), id === '#select-page', `${id}: a click 11px off the centre counts`);
    }
  });
});

test('list: result and selection counts are announced once, from a region that is there from the start', async () => {
  await open('list', { clock: true }, async (page) => {
    await page.evaluate(() => {
      window.said = [];
      new MutationObserver(() => window.said.push(document.getElementById('live').textContent.trim())).observe(document.querySelector('#live[role=status]'), { childList: true, characterData: true, subtree: true });
    });
    const said = () => page.evaluate(() => window.said.splice(0));
    for (const key of 'phat') {
      await page.locator('#q').press(key);
      await page.clock.runFor(100);
    }
    assert.deepEqual(await said(), [], 'nothing while typing');
    await page.clock.runFor(300);
    assert.deepEqual(await said(), ['6 orders match']);
    await page.locator('#rows input[type=checkbox]').first().check();
    assert.deepEqual(await said(), ['1 order selected']);
    await page.click('#bulk-clear');
    assert.deepEqual(await said(), ['No orders selected']);
    await page.click('#tabs button:nth-child(3)');
    assert.match((await said()).join(), /^(\d+ orders? match(es)?|No orders match)$/);
    await page.fill('#q', 'zzz');
    await page.clock.runFor(300);
    assert.deepEqual(await said(), ['No orders match']);
  });
});

test('list: print shows the data columns, the currency and the filters, not the controls', async () => {
  await open('list', { query: '?status=Pending&q=a&channel=Online' }, async (page) => {
    await page.emulateMedia({ media: 'print' });
    const heads = await page.$$eval('thead th', (all) => all.filter((th) => th.offsetParent).map((th) => th.innerText.trim()));
    assert.deepEqual(heads, ['Order', 'Customer', 'Date', 'Status', 'Total (USD)']);
    assert.equal(await page.locator('#rows tr').first().locator('td:visible').count(), 5);
    assert.match(await text(page, '#print-view'), /^Status: Pending · Search: a · Channel: Online/);
    for (const control of ['#tabs', '#pager', '#btn-export', '#chips', '#q', 'aside']) assert.equal(await visible(page, control), false, control);
  });
});

// Menus

for (const [name, opener, label] of [['list', '#rows [data-menu] >> nth=0', 'Actions for SO-1001'], ['detail', '#btn-more', 'More actions for SO-1043']]) {
  test(`${name}: the menu works with the keyboard, has a name and closes on Escape, Tab, scroll and a click outside`, async () => {
    await open(name, { width: 1024, height: 500 }, async (page) => {
      const button = page.locator(opener), menu = page.getByRole('menu', { name: label, exact: true });
      const item = () => page.evaluate(() => document.activeElement.dataset.act);
      const acts = await page.locator('#menu [role=menuitem]').evaluateAll((all) => all.map((el) => el.dataset.act));
      await button.press('Enter');
      assert.equal(await menu.isVisible(), true);
      assert.equal(await button.getAttribute('aria-expanded'), 'true');
      for (const [key, index] of [['ArrowDown', 1], ['ArrowDown', 0], ['ArrowUp', 1], ['Home', 0], ['End', 1]]) {
        await press(page, key);
        assert.equal(await item(), acts[index], key);
      }
      const closed = async (how, focus) => {
        assert.equal(await menu.isVisible(), false, `${how} closes the menu`);
        assert.equal(await button.getAttribute('aria-expanded'), 'false', how);
        if (focus) assert.equal(await button.evaluate((el) => el === document.activeElement), true, `${how} returns focus`);
      };
      await press(page, 'Escape');
      await closed('Escape', true);
      await button.press('Enter');
      await press(page, 'Tab');
      await closed('Tab');
      await button.click();
      await page.mouse.click(500, 20);
      await closed('A click outside');
      await button.click();
      await page.evaluate(() => { document.body.style.paddingBottom = '900px'; scrollBy(0, 60); });
      await page.waitForFunction(() => document.getElementById('menu').hidden);
      await closed('Scrolling');
    });
  });
}

test('list: the menu of the last row stays inside the window', async () => {
  await open('list', { width: 320, height: 600 }, async (page) => {
    const last = page.locator('#rows [data-menu]').last();
    await last.evaluate((el) => el.scrollIntoView({ block: 'end' }));
    await last.click();
    const box = await page.locator('#menu').boundingBox();
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 320 && box.y + box.height <= 600, JSON.stringify(box));
  });
});

// Messages

const TOASTS = {
  list: (page) => page.click('#btn-export'),
  // With the keyboard: a toast that is still shown lies over the first item of the menu.
  detail: async (page) => { await page.press('#btn-more', 'Enter'); await press(page, 'Enter'); },
  form: async (page) => { await fillOrder(page); await page.click('#save'); await page.clock.runFor(700); },
};
for (const name of ALL) {
  test(`${name}: a toast stays 5 seconds, waits for the pointer, and can be closed without losing focus`, async () => {
    await open(name, { clock: true }, async (page) => {
      const shown = () => page.evaluate(() => document.getElementById('toast').innerText.trim() !== '');
      await TOASTS[name](page);
      await page.mouse.move(400, 400);
      const box = await page.locator('#toast > *').boundingBox();
      assert.ok(1440 - box.x - box.width <= 24 && box.y < 150, `top right: ${JSON.stringify(box)}`);
      await page.clock.runFor(4000);
      assert.equal(await shown(), true, 'after 4 seconds');
      await page.hover('#toast > *');
      await page.clock.runFor(20000);
      assert.equal(await shown(), true, 'while the pointer is on it');
      await page.mouse.move(400, 400);
      await page.clock.runFor(1200);
      assert.equal(await shown(), false, 'after 5 seconds without the pointer');

      await TOASTS[name](page);
      await page.clock.runFor(3000);
      await TOASTS[name](page);
      await page.mouse.move(400, 400);
      await page.clock.runFor(4000);
      assert.equal(await shown(), true, 'a new toast gets its own 5 seconds');
      await page.getByRole('button', { name: 'Close message' }).focus();
      await page.clock.runFor(20000);
      assert.equal(await shown(), true, 'while focus is in it');
      await press(page, 'Enter');
      assert.equal(await shown(), false);
      assert.notEqual(await focused(page), 'BODY');
    });
  });
}

test('list: a toast with Undo stays 10 seconds, and Undo restores the order', async () => {
  await open('list', { clock: true }, async (page) => {
    const remove = async () => {
      await page.locator('#rows [data-menu]').first().click();
      await page.click('#menu [data-act=delete]');
      await page.click('#confirm-ok');
      await page.mouse.move(400, 400);
    };
    await remove();
    await page.clock.runFor(9000);
    await page.locator('#undo').press('Enter');
    assert.equal(await page.locator('#rows [data-menu]').first().getAttribute('data-menu'), 'SO-1001');
    assert.notEqual(await focused(page), 'BODY');
    await remove();
    await page.clock.runFor(10500);
    assert.equal(await page.locator('#undo').count(), 0);
  });
});

// Form: checks, saving, states

test('form: a field shows its message when it is left and drops it as soon as it is right', async () => {
  await open('form', {}, async (page) => {
    assert.equal(await page.locator('#form [aria-invalid=true]').count(), 0);
    await page.focus('#email');
    await page.keyboard.type('binh');
    assert.equal(await visible(page, '#email-error'), false, 'not while typing');
    await press(page, 'Tab');
    assert.equal(await text(page, '#email-error'), 'Enter an email like name@company.com');
    assert.equal((await page.locator('#email-error svg').boundingBox()).width, 16, 'with a 16px icon');
    assert.equal(await page.locator('#email').evaluate((el) => getComputedStyle(el).borderColor), 'rgb(220, 38, 38)', 'and a red border');
    await page.focus('#email');
    await page.keyboard.type('@minhphat.example');
    assert.equal(await visible(page, '#email-error'), false);
    assert.equal(await page.getAttribute('#email', 'aria-invalid'), 'false');
    assert.deepEqual(await page.$$eval('#main input:not([type=date]):not([data-field])', (all) => all.map((el) => el.autocomplete)), Array(5).fill('off'));
    assert.match(await text(page, 'main'), /New order \* Required/);
  });
});

test('form: Save goes to the first wrong field, with a summary for three errors or more', async () => {
  await open('form', {}, async (page) => {
    await page.click('#save');
    assert.equal(await focused(page), 'customer');
    assert.match(await text(page, '#summary'), /5 fields need attention/);
    assert.match(await text(page, '#summary'), /Customer: Choose a customer/);
    assert.match(await text(page, '#summary'), /Line 1: Choose a product/);
    await page.click('#summary a >> nth=2');
    assert.equal(await focused(page), 'address');
    await fillOrder(page);
    await page.fill('#address', '');
    await page.fill('#email', 'binh');
    await page.click('#save');
    assert.equal(await text(page, '#summary'), '', 'no summary for two errors');
    assert.equal(await focused(page), 'email');
  });
});

test('form: an order without lines is not saved, and focus goes to the button that adds one', async () => {
  await open('form', { query: '?state=empty' }, async (page) => {
    await page.selectOption('#customer', { index: 1 });
    await page.fill('#email', 'binh@minhphat.example');
    await page.fill('#address', '12 Le Loi');
    await page.fill('#deliver', '2026-12-01');
    await page.click('#save');
    assert.equal(await text(page, '#lines-error[role=alert]'), 'Add at least one line');
    const add = page.getByRole('button', { name: 'Add the first line' });
    assert.equal(await add.evaluate((el) => el === document.activeElement), true);
    assert.equal(await page.getAttribute('#save', 'aria-disabled'), null, 'nothing is sent');
    await press(page, 'Enter');
    assert.equal(await page.locator('#lines select').evaluate((el) => el === document.activeElement), true);
    assert.equal(await text(page, '#lines-error'), '');
  });
});

test('form: one click after a wrong last field shows the message and does what the button says', async () => {
  await open('form', { height: 1300 }, async (page) => {
    for (const [field, button, done] of [
      ['#deliver', '#add-line', async () => assert.equal(await page.locator('#lines select').count(), 2)],
      ['#email', '#save-draft', async () => assert.match(await text(page, '#draft-status'), /^Draft saved/)],
    ]) {
      await page.focus(field);
      const box = await page.locator(button).boundingBox();
      await page.mouse.move(box.x + 8, box.y + 4);
      await page.mouse.down();
      await page.waitForTimeout(100);
      await page.mouse.up();
      await page.waitForFunction((id) => !document.querySelector(`${id}-error`).hidden, field);
      await done();
    }
  });
});

test('form: quantities keep what was typed, and messages name the line', async () => {
  await open('form', {}, async (page) => {
    const qty = page.locator('#lines input').first();
    for (const [value, message] of [['0', 'Line 1: Enter a whole number, 1 or more'], ['-2', 'Line 1: Enter a whole number, 1 or more'], ['1.5', 'Line 1: Enter a whole number, 1 or more'], ['', 'Line 1: Enter a quantity']]) {
      await qty.fill(value);
      await press(page, 'Tab');
      assert.equal(await qty.inputValue(), value);
      const described = await qty.evaluate((el) => document.getElementById(el.getAttribute('aria-describedby')).innerText.trim());
      assert.equal(described, message, `"${value}"`);
      assert.equal(await qty.getAttribute('aria-invalid'), 'true');
    }
    await fillOrder(page);
    await qty.fill('2');
    await page.click('#add-line');
    await page.click('#save');
    const select = page.locator('#lines select').nth(1);
    assert.equal(await select.evaluate((el) => el === document.activeElement), true, 'a line without a product is not saved');
    assert.equal(await select.evaluate((el) => document.getElementById(el.getAttribute('aria-describedby')).innerText.trim()), 'Line 2: Choose a product');
    assert.ok((await text(page, '#totals')).includes('196.90'), 'the complete line counts in the total');
  });
});

test('form: Save keeps focus while the order is sent, and pressing it again sends nothing', async () => {
  await open('form', { clock: true }, async (page) => {
    await fillOrder(page);
    await page.evaluate(() => {
      window.saved = 0;
      new MutationObserver(() => window.saved++).observe(document.getElementById('toast'), { childList: true });
    });
    const save = await page.locator('#save').boundingBox();
    await page.locator('#save').press('Enter');
    await page.clock.runFor(300);
    assert.equal(await focused(page), 'save');
    assert.equal(await page.getAttribute('#save', 'aria-disabled'), 'true');
    await press(page, 'Enter');
    await page.mouse.click(save.x + 20, save.y + 10);
    await page.clock.runFor(2000);
    assert.equal(await page.evaluate(() => window.saved), 1, 'one order for three presses');
    assert.equal(await focused(page), 'save');
    assert.equal(await page.getAttribute('#save', 'aria-disabled'), 'false');
  });
});

test('form: the status beside the buttons follows every change, and Save shows a spinner beside its label', async () => {
  await open('form', {}, async (page) => {
    const status = () => text(page, '#draft-status[role=status]');
    const draft = async () => { await page.click('#save-draft'); assert.match(await status(), /^Draft saved/); };
    assert.equal(await status(), '');
    for (const change of [() => page.fill('#notes', 'Call first'), () => page.click('#add-line'), () => page.click('#lines [aria-label="Remove line 2"]')]) {
      await draft();
      await change();
      assert.equal(await status(), 'Unsaved changes');
    }
    await fillOrder(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('#save').press('Enter');
    assert.equal(await text(page, '#save'), 'Save order');
    assert.equal(await page.locator('#save svg').evaluate((el) => getComputedStyle(el).animationName), 'none');
    assert.equal(await status(), 'Saving…');
    await page.getByText('Order SO-1049 created for Minh Phat Co.').waitFor();
    assert.equal(await status(), '');
  });
});

test('form: loading, error and a failed save', async () => {
  await open('form', { query: '?state=loading' }, async (page) => {
    assert.equal(await page.locator('[aria-busy=true]:visible').count(), 1);
    assert.equal(await visible(page, '#save'), false);
  });
  await open('form', { query: '?state=error' }, async (page) => {
    assert.match(await text(page, '[role=alert]:visible'), /could not be loaded.* Retry Back to orders/);
    assert.equal(await visible(page, '#customer'), false);
  });
  await open('form', { query: '?state=save-error' }, async (page) => {
    await fillOrder(page);
    await page.click('#save');
    await page.locator('#deliver-error').waitFor();
    assert.match(await text(page, '#deliver-error'), /closed on this date/);
    assert.equal(await focused(page), 'deliver');
    assert.equal(await page.inputValue('#email'), 'binh@minhphat.example');
    assert.equal(await text(page, '#draft-status'), 'Unsaved changes');
    await page.fill('#deliver', '2026-12-02');
    assert.equal(await visible(page, '#deliver-error'), false);
  });
});

test('form: the sticky bar never covers the focused control', async () => {
  await open('form', { width: 1280, height: 480 }, async (page) => {
    const covered = () => page.evaluate(() => {
      const el = document.activeElement, bar = document.getElementById('save').parentElement;
      if (el === document.body || bar.contains(el)) return '';
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= bar.getBoundingClientRect().top ? '' : `${el.id || el.textContent.trim()} ${Math.round(r.top)}–${Math.round(r.bottom)}`;
    });
    await page.focus('aside a');
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let i = 0; i < 18; i++) {
        await press(page, key);
        assert.equal(await covered(), '', key);
      }
    }
    await page.fill('#email', 'binh@minhphat.example');
    await page.selectOption('#customer', { index: 1 });
    await page.fill('#address', '12 Le Loi');
    await page.click('#save');
    assert.equal(await focused(page), 'deliver');
    assert.equal(await covered(), '', 'after Save');
  });
});

// Detail

// What the page offers now: the badge, the buttons in the header and the items of the menu.
async function offers(page) {
  const badge = page.locator('#status');
  await page.click('#btn-more');
  const menu = await page.locator('#menu').getByRole('menuitem').allInnerTexts();
  await press(page, 'Escape');
  return {
    status: await badge.innerText(),
    tone: (await badge.getAttribute('class')).split(' ').filter((c) => /^(bg|text)-[a-z]+-\d+$/.test(c)).join(' '),
    header: (await page.locator('header').getByRole('button').allInnerTexts()).map((t) => t.trim()).filter(Boolean),
    menu: menu.map((t) => t.trim()),
  };
}

test('detail: the badge and the actions follow the status of the order', async () => {
  let tones;
  await open('list', {}, async (page) => { tones = await page.evaluate(() => TONE); });
  const pending = { status: 'Pending', tone: tones.Pending, header: ['Print', 'Ship order'], menu: ['Duplicate', 'Cancel order'] };
  const closed = (status) => ({ status, tone: tones[status], header: ['Print'], menu: ['Duplicate'] });

  await open('detail', {}, async (page) => {
    assert.deepEqual(await page.evaluate(() => TONE), tones, 'a status has the same colour in the list and on the page');
    assert.deepEqual(await offers(page), pending);
    await page.locator('#btn-ship').focus();
    await press(page, 'Enter');
    assert.equal(await focused(page), 'btn-more', 'focus moves on when Ship order goes away');
    assert.deepEqual(await offers(page), closed('Shipped'));
  });

  await open('detail', {}, async (page) => {
    await page.click('#btn-more');
    await page.click('[data-act=cancel]');
    await page.click('#confirm-cancel');
    assert.deepEqual(await offers(page), pending, 'Keep order changes nothing');
    await page.click('#btn-more');
    await page.click('[data-act=cancel]');
    await page.click('#confirm-ok');
    assert.equal(await focused(page), 'btn-more');
    assert.deepEqual(await offers(page), closed('Cancelled'));

    // A copy of the page with one more item: the keys go past the item that is not shown.
    await page.evaluate(() => {
      const item = document.querySelector('[data-act=duplicate]').cloneNode(true);
      item.dataset.act = 'archive';
      document.getElementById('menu').append(item);
    });
    const act = () => page.evaluate(() => document.activeElement.dataset.act);
    await page.press('#btn-more', 'Enter');
    for (const [key, to] of [['ArrowDown', 'archive'], ['ArrowDown', 'duplicate'], ['ArrowUp', 'archive']]) {
      await press(page, key);
      assert.equal(await act(), to, key);
    }
    await press(page, 'Escape');
    await page.evaluate(() => { document.querySelector('[data-act=duplicate]').hidden = true; });
    await page.press('#btn-more', 'Enter');
    assert.equal(await act(), 'archive', 'the menu opens on the first item that is shown');
  });
});

test('detail: an order that does not exist, one without access, and an error each say what to do', async () => {
  for (const [state, message, action] of [['not-found', /Order SO-1043 does not exist/, null], ['no-permission', /You don't have access to order SO-1043 Ask an administrator/, null], ['error', /could not be loaded/, 'Retry']]) {
    await open('detail', { query: `?state=${state}` }, async (page) => {
      assert.match(await text(page, 'main'), message);
      assert.ok(await page.getByRole('link', { name: 'Back to orders' }).count(), `${state}: a way back`);
      assert.equal(await page.getByRole('button', { name: 'Retry' }).count() > 0, action === 'Retry', state);
      assert.equal(await visible(page, '#btn-ship'), state === 'error', state);
      assert.equal(await page.locator('h1:visible').count(), 1, state);
    });
  }
});

test('detail: a VAT rate prints as a percentage without rounding noise', async () => {
  await open('detail', {}, async (page) => {
    await page.evaluate(() => { order.vatRate = 0.07; render(); });
    assert.match(await text(page, '#totals'), /VAT 7%/);
  });
});

// All three

for (const name of ALL) {
  test(`${name}: the skip link comes first, shows on focus and leads to the content`, async () => {
    await open(name, {}, async (page) => {
      await press(page, 'Tab');
      const link = page.getByRole('link', { name: 'Skip to main content' });
      assert.equal(await link.evaluate((el) => el === document.activeElement), true);
      assert.ok((await link.boundingBox()).width > 100, 'visible while focused');
      await press(page, 'Enter');
      assert.equal(await focused(page), 'main');
      await link.focus();
      await page.emulateMedia({ media: 'print' });
      assert.equal(await link.isVisible(), false, 'not printed');
    });
  });

  test(`${name}: at 320px nothing scrolls sideways, the menu button opens the sidebar and the dialog fits`, async () => {
    for (const width of [320, 640]) {
      await open(name, { width, height: 640 }, async (page) => {
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        const outside = await page.$$eval('#tabs button, main header button, #save, #cancel', (all) => all.map((el) => el.getBoundingClientRect()).filter((r) => r.right > innerWidth || r.left < 0).length);
        assert.equal(outside, 0, `${width}px: every tab and button is inside the window`);
      });
    }
    await open(name, { width: 320, height: 640 }, async (page) => {
      const button = page.getByRole('button', { name: 'Main menu' }), sidebar = page.locator('aside');
      assert.equal(await sidebar.isVisible(), false);
      await button.press('Enter');
      assert.equal(await sidebar.isVisible(), true);
      await press(page, 'Escape');
      assert.equal(await sidebar.isVisible(), false);
      assert.equal(await button.evaluate((el) => el === document.activeElement), true);
      assert.equal(await page.evaluate(() => document.querySelector('main').inert), false);

      if (name === 'form') { await page.fill('#email', 'x'); await page.click('#cancel'); }
      else {
        await page.locator(name === 'list' ? '#rows [data-menu] >> nth=0' : '#btn-more').click();
        await page.click(`#menu [data-act=${name === 'list' ? 'delete' : 'cancel'}]`);
      }
      const dialog = page.getByRole('alertdialog');
      for (const box of [await dialog.boundingBox(), ...await dialog.getByRole('button').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON()))]) {
        assert.ok(box.x >= 0 && box.x + box.width <= 320 && box.y >= 0 && box.y + box.height <= 640, JSON.stringify(box));
      }
    });
  });
}

test('detail: due date shows relative days left, and sample dates stay aligned with today', async () => {
  await open('detail', { clock: true }, async (page) => {
    assert.equal(await text(page, '#due'), '12/04/2026 · in 28 days');
    const orderDate = await text(page, '#kf-date');
    assert.equal(orderDate, '11/04/2026');
    const placedLine = await text(page, '#activity li >> nth=2');
    assert.ok(placedLine.includes(orderDate), 'order date and placed activity show the same day');

    await page.evaluate(() => {
      order.due = daysFromToday(0);
      render();
    });
    assert.equal(await text(page, '#due'), '11/06/2026 · due today');

    await page.evaluate(() => {
      order.due = daysFromToday(-5);
      render();
    });
    assert.equal(await text(page, '#due'), '11/01/2026 · 5 days overdue');
  });
});
