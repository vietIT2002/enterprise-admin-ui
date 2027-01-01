// The page templates in assets/templates/: templates.css is what tools/build-template-css.mjs builds from them, and
// each template keeps its styles and passes the audit with every request outside the file system blocked, as on an
// intranet that cannot reach cdn.tailwindcss.com.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { isCurrent, templateFiles } from '../tools/build-template-css.mjs';
import { AUDIT } from './fixture-pages.mjs';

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

test('templates.css is built from the templates (run npm run build:templates after changing their classes)', () => {
  assert.ok(isCurrent(), 'templates.css is out of date: run npm run build:templates');
});

const TYPES = { 'list.html': 'list', 'detail.html': 'detail', 'form.html': 'form' };

for (const file of templateFiles()) {
  const name = basename(file);
  test(`template ${name}: styled and free of ✗ errors without Internet access`, async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const blocked = [];
    try {
      await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url.startsWith('file:')) return route.continue();
        blocked.push(url);
        return route.abort('internetdisconnected');
      });
      await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
      assert.ok(blocked.some((url) => url.includes('cdn.tailwindcss.com')), 'the CDN request was made and blocked');
      // body carries text-sm and text-slate-900: Tailwind's values, not the browser's 16px black.
      const body = await page.evaluate(() => {
        const s = getComputedStyle(document.body);
        return { fontSize: s.fontSize, color: s.color };
      });
      assert.deepEqual(body, { fontSize: '14px', color: 'rgb(15, 23, 42)' }, 'templates.css styles the page');
      await page.addScriptTag({ path: AUDIT });
      const result = await page.evaluate((type) => enterpriseAdminAudit({ pageType: type }), TYPES[name] || null);
      const errors = result.violations.filter((v) => v.severity === 'error').map((v) => v.rule);
      assert.deepEqual(errors, [], result.summary);
      for (const width of [320, 390, 768]) {
        await page.setViewportSize({ width, height: 844 });
        const { violations } = await page.evaluate(() => enterpriseAdminAudit());
        assert.deepEqual(violations.find((v) => v.rule === 'page-overflow'), undefined, `${width}px`);
      }
    } finally {
      await page.close();
    }
  });
}

async function tabTo(page, selector) {
  for (let i = 0; i < 160; i++) {
    if (await page.evaluate((s) => document.activeElement.matches(s), selector)) return;
    await page.keyboard.press('Tab');
  }
  assert.fail(`Keyboard navigation did not reach ${selector}`);
}

const focusId = (page) => page.evaluate(() => document.activeElement.id);

for (const [name, dialog, first, last] of [
  ['list', 'confirm', 'confirm-cancel', 'confirm-ok'],
  ['detail', 'confirm', 'confirm-cancel', 'confirm-ok'],
  ['form', 'discard', 'discard-keep', 'discard-ok'],
]) {
  for (const width of [390, 1280]) {
    test(`${name} confirmation keeps keyboard focus and restores its opener at ${width}px`, async () => {
      const page = await browser.newPage({ viewport: { width, height: 820 } });
      try {
        await page.route('**/*', (route) => route.request().url().startsWith('file:')
          ? route.continue() : route.abort('internetdisconnected'));
        const file = templateFiles().find((path) => basename(path) === `${name}.html`);
        await page.goto(pathToFileURL(file).href);

        let row, previous;
        if (name === 'form') {
          await tabTo(page, '#email');
          await page.keyboard.type('draft@example.invalid');
          await tabTo(page, '#cancel');
          await page.keyboard.press('Enter');
        } else if (name === 'detail') {
          await tabTo(page, '#btn-more');
          await page.keyboard.press('Enter');
          await page.keyboard.press('End');
          await page.keyboard.press('Enter');
        } else {
          await tabTo(page, '#rows [data-menu]');
          row = await page.evaluate(() => document.activeElement.dataset.menu);
          previous = await page.locator(`[data-menu="${row}"]`).elementHandle();
          await page.keyboard.press('Enter');
          await page.keyboard.press('End');
          await page.keyboard.press('Enter');
          // A search that was still waiting redraws the rows while the confirmation is open.
          await page.locator('#q').evaluate((input, id) => { input.value = id; }, row);
          await page.locator('#q').dispatchEvent('input');
          await page.waitForFunction((old) => !old.isConnected, previous);
        }

        assert.equal(await page.locator(`#${dialog}`).isVisible(), true);
        assert.equal(await focusId(page), first);
        await page.locator('aside a').first().evaluate(link => link.focus());
        assert.equal(await focusId(page), first, 'background links cannot take focus');
        for (const [key, expected] of [
          ['Shift+Tab', last], ['Shift+Tab', first], ['Tab', last], ['Tab', first],
        ]) {
          await page.keyboard.press(key);
          assert.equal(await focusId(page), expected, `${key} stays in the confirmation`);
        }
        await page.keyboard.press('Escape');
        assert.equal(await page.locator(`#${dialog}`).isVisible(), false);
        if (name === 'list') {
          assert.equal(await page.evaluate(() => document.activeElement.dataset.menu), row);
          assert.equal(await page.locator('#rows [data-menu]').count(), 1);
        } else {
          assert.equal(await focusId(page), name === 'form' ? 'cancel' : 'btn-more');
          if (name === 'form') assert.equal(await page.locator('#email').inputValue(), 'draft@example.invalid');
        }
      } finally {
        await page.close();
      }
    });
  }
}

test('list confirmation returns to the heading if its row is filtered out', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  try {
    await page.route('**/*', (route) => route.request().url().startsWith('file:')
      ? route.continue() : route.abort('internetdisconnected'));
    const file = templateFiles().find((path) => basename(path) === 'list.html');
    await page.goto(pathToFileURL(file).href);
    const before = await page.locator('#rows [data-menu]').count();
    await tabTo(page, '#rows [data-menu]');
    const row = await page.evaluate(() => document.activeElement.dataset.menu);
    await page.keyboard.press('Enter');
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');

    // Simulate a search refresh that filters the original row out, without deleting it.
    await page.locator('#q').evaluate(input => { input.value = 'no-order-matches-this'; });
    await page.locator('#q').dispatchEvent('input');
    await page.locator(`[data-menu="${row}"]`).waitFor({ state: 'hidden', timeout: 4000 });
    assert.equal(await page.locator('#confirm').isVisible(), true);

    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#confirm').isVisible(), false);
    assert.equal(await focusId(page), 'orders-heading');
    await page.locator('#q').evaluate(input => { input.value = ''; });
    await page.locator('#q').dispatchEvent('input');
    await page.locator(`[data-menu="${row}"]`).waitFor();
    assert.equal(await page.locator('#rows [data-menu]').count(), before);
  } finally {
    await page.close();
  }
});
