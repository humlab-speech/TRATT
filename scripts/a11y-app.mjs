#!/usr/bin/env node
// Accessibility check of the running app in light and dark theme: axe's WCAG
// A/AA and best-practice rules, plus a few checks axe does not make, on every
// route reachable without signing in, on the start page's menus and dialogs,
// and in the demo recording: the three editors, the header menus, the dialogs
// and the transcription window. /intern/* needs a session and is checked by hand.
//
// Prerequisites:
//   - npx playwright install chromium
//   - cp apps/tratt/src/config/appconfig_sample.json apps/tratt/src/config/appconfig.json
//     (gitignored; without it the app only shows a config error), then `npm start`
//   - BASE_URL=http://localhost:PORT npm run a11y:app  (default port 5321)
//   - THEMES=light ONLY=editor narrows a run while working on a fix
//
// Every scenario must prove that the real page rendered, and fails when axe
// evaluated suspiciously few elements, so an empty or error page cannot pass.
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

const base = (process.env.BASE_URL ?? 'http://localhost:5321').replace(/\/$/, '');
const themes = (process.env.THEMES ?? 'light,dark').split(',');
const only = process.env.ONLY;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const MIN_PASSES = 5;

// What axe leaves unchecked and WAVE or a keyboard user would notice.
const ownChecks = () => {
  const shown = (e) => e.checkVisibility({ visibilityProperty: true });
  const name = (e) =>
    e.getAttribute('aria-label') || e.getAttribute('aria-labelledby');
  const out = [];
  const add = (rule, e) =>
    out.push(`${rule}: ${e.outerHTML.replace(/ _ng[\w-]+="[^"]*"/g, '').slice(0, 110)}`);
  for (const e of document.querySelectorAll('[contenteditable=true]'))
    if (shown(e) && !name(e)) add('unnamed-editable', e);
  for (const t of document.querySelectorAll('table'))
    if (shown(t) && !t.querySelector('th') && !t.getAttribute('role'))
      add('layout-table', t);
  return out;
};

const browser = await chromium.launch();
const problems = new Map(); // message -> set of scenario labels
let failures = 0;
const report = (msg, label) => {
  if (!problems.has(msg)) problems.set(msg, new Set());
  problems.get(msg).add(label);
};

for (const theme of themes) {
  const newPage = async () => {
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      locale: 'en-US',
    });
    await ctx.addInitScript((t) => localStorage.setItem('tratt.theme', t), theme);
    const page = await ctx.newPage();
    page.setDefaultTimeout(10_000);
    return page;
  };

  const scan = async (page, label) => {
    await page.waitForFunction((t) => document.documentElement.dataset.bsTheme === t, theme);
    await page.waitForTimeout(500); // fades done, colours final
    const res = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    const passed = res.passes.reduce((a, r) => a + r.nodes.length, 0);
    if (passed < MIN_PASSES) throw new Error(`only ${passed} elements evaluated`);
    for (const v of res.violations)
      for (const n of v.nodes)
        report(`${v.id}: ${n.html.replace(/ _ng[\w-]+="[^"]*"/g, '').slice(0, 110)}`, label);
    for (const msg of await page.evaluate(ownChecks)) report(msg, label);
    console.log(`scanned ${label}`);
  };

  const scenario = async (name, fn) => {
    if (only && !name.includes(only)) return;
    const label = `[${theme}] ${name}`;
    try {
      await fn(label);
    } catch (e) {
      console.error(`FAIL ${label}: ${e.message.split('\n')[0]}`);
      failures++;
    }
  };

  const open = async (page, path, sentinel) => {
    await page.goto(base + path, { waitUntil: 'networkidle', timeout: 60_000 });
    await page.waitForSelector(sentinel);
    if (/Can't load application settings/i.test(await page.innerText('body')))
      throw new Error('config error (missing apps/tratt/src/config/appconfig.json?)');
  };

  const closeDialog = async (page) => {
    await page.locator('ngb-modal-window .btn-close').last().click();
    await page.waitForSelector('ngb-modal-window', { state: 'detached' });
  };

  const dialog = (page, name, trigger) =>
    scenario(name, async (label) => {
      await trigger();
      await page.waitForSelector('ngb-modal-window.show');
      try {
        await scan(page, label);
      } finally {
        await closeDialog(page);
      }
    });

  const headerMenus = (page, prefix) =>
    scenario(`${prefix} header menus`, async () => {
      const toggles = page.locator('tratt-navigation [ngbdropdowntoggle]:visible');
      const count = await toggles.count();
      if (!count) throw new Error('no header menu found');
      for (let i = 0; i < count; i++) {
        await toggles.nth(i).click();
        await scan(page, `[${theme}] ${prefix} header menu ${i + 1}`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
      }
    });

  // Routes
  for (const [path, sentinel, inApp] of [
    ['/', 'h1'],
    ['/login', '.tratt-footer'],
    ['/help-tools', 'h2'],
    ['/news', 'h1, h2'],
    ['/features', '.card'],
    ['/404', '.tratt-page h1'],
    // guarded routes redirect on a cold load: reach them through the router
    ['/test', 'h2', true],
  ]) {
    await scenario(`route ${path}`, async (label) => {
      const page = await newPage();
      if (inApp) {
        await open(page, '/', 'h1');
        await page.evaluate((to) => {
          history.pushState({}, '', to);
          dispatchEvent(new PopStateEvent('popstate'));
        }, path);
        await page.waitForSelector(sentinel);
      } else await open(page, path, sentinel);
      if (!new URL(page.url()).pathname.endsWith(path))
        throw new Error(`expected ${path}, got ${page.url()}`);
      await scan(page, label);
      await page.context().close();
    });
  }

  // Start page
  if (!only || 'start'.includes(only) || only.includes('start')) {
    const page = await newPage();
    await open(page, '/', 'h1');
    await headerMenus(page, 'start');
    await scenario('start record tab', async (label) => {
      await page.getByRole('tab', { name: /record/i }).click();
      await scan(page, label);
      await page.getByRole('tab', { name: /upload/i }).click();
    });
    await dialog(page, 'start supported files dialog', () => page.click('button.dz-supported'));
    await dialog(page, 'start about dialog', () =>
      page.getByRole('button', { name: /about/i }).first().click(),
    );
    await page.context().close();
  }

  // Demo recording
  if (!only || only.includes('editor')) {
    const page = await newPage();
    await open(page, '/', 'h1');
    await page.getByRole('button', { name: /demo recording/i }).click();
    await page.waitForSelector('.bundle-list__item', { timeout: 60_000 });
    await page.waitForSelector('tratt-audio-viewer canvas', { timeout: 60_000 });
    await page.waitForTimeout(3000);

    await scenario('editor 2D', (label) => scan(page, label));
    await headerMenus(page, 'editor');
    const fastbar = (text) => () => page.click(`tratt-fastbar button:has-text("${text}")`);
    for (const text of ['Shortcuts', 'Overview', 'Help'])
      await dialog(page, `editor ${text} dialog`, fastbar(text));
    await dialog(page, 'editor export dialog', () =>
      page.getByRole('button', { name: /export/i }).first().click(),
    );
    await scenario('editor transcription settings dialog', async (label) => {
      await page.click('[aria-controls="workbench-pipeline-dialog"]');
      await scan(page, label);
      await page.click('#workbench-pipeline-dialog .btn-close');
    });
    await dialog(page, 'editor transcription window', async () => {
      await fastbar('Overview')();
      await page.locator('.segment-number button.link').first().click();
      await page.waitForSelector('ngb-modal-window [contenteditable=true]');
    });
    for (const view of ['Dictaphone', 'Linear'])
      await scenario(`editor ${view}`, async (label) => {
        await page.getByRole('button', { name: new RegExp(view) }).first().click();
        await page.waitForTimeout(3000);
        await scan(page, label);
      });
    await page.context().close();
  }
}
await browser.close();

let count = 0;
for (const [msg, labels] of problems) {
  const where = [...labels];
  console.error(`\n${msg}\n    in ${where.slice(0, 3).join(', ')}${where.length > 3 ? ` +${where.length - 3}` : ''}`);
  count++;
}
if (count || failures) {
  console.error(`\n${count} problem(s), ${failures} check failure(s)`);
  process.exit(1);
}
console.log('Accessibility check passed');
