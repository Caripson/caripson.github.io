import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { HtmlValidate } from 'html-validate';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { origin, output } from './common.mjs';
import { serve } from './serve.mjs';

const file = 'google8163573ab6e0ae1a.html';
assert.deepEqual(await readFile(join(output, file)), await readFile(file));
const social = await sharp(join(output, 'social.jpg')).metadata();
assert.deepEqual([social.width, social.height], [1200, 630]);

const validator = new HtmlValidate({ extends: ['html-validate:recommended'] });
const report = await validator.validateFile(join(output, 'index.html'));
assert(report.valid, JSON.stringify(report.results.flatMap(result => result.messages), null, 2));

const server = await serve();
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(server.url);
  const icons = await page.locator('link[rel="icon"]').evaluateAll(links => Promise.all(links.map(async link => {
    const image = new Image();
    image.src = link.href;
    await image.decode();
    return new URL(link.href).pathname;
  })));
  assert.deepEqual(icons, ['/favicon.ico', '/brand/mark.svg']);
  const links = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href],link[href],img[src]')]
    .map(element => element.getAttribute('href') || element.getAttribute('src'))
    .concat([...document.querySelectorAll('[srcset]')].flatMap(element =>
      element.srcset.split(',').map(candidate => candidate.trim().split(' ')[0])))
    .filter(url => !url.startsWith('#')))]);
  const local = links.filter(url => url.startsWith('/'));
  for (const url of [...local, '/robots.txt', '/sitemap.xml', '/social.jpg', '/' + file]) {
    const response = await page.request.head(server.url + url);
    assert(response.ok(), `Broken internal URL: ${url}`);
  }
  const sitemap = await (await page.request.get(server.url + '/sitemap.xml')).text();
  assert.deepEqual([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]), [origin]);
  const cards = await page.locator('article.project').count();
  const data = await page.locator('script[type="application/ld+json"]').textContent();
  const list = JSON.parse(data)['@graph'].find(item => item['@type'] === 'ItemList');
  assert.equal(list.numberOfItems, cards);
  assert.equal(new Set(list.itemListElement.map(item => item.item.url)).size, cards);
  assert.equal(await page.locator('h1').count(), 1);
  assert.equal(await page.locator('article h2').count(), cards);
  const titles = list.itemListElement.map(item => item.item.name);
  assert.deepEqual(await page.locator('article h2').allTextContents(), titles);
  assert.equal(await page.locator('.featured h2').textContent(), titles[0]);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Skip to content');
  await page.keyboard.press('Enter');
  assert.equal(new URL(page.url()).hash, '#main');

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      assert.equal(results.violations.length, 0, JSON.stringify(results.violations.map(({ id, nodes }) =>
        [id, nodes.map(node => node.target)])));
      console.log(`axe: ${width}px, ${scheme}, 0 violations`);
    }
  }

  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), []);
  await page.getByRole('button', { name: "Don't save" }).click();
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('data-theme'), null);
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  assert.equal(await page.locator('#theme-settings').isVisible(), false);
  await page.getByRole('button', { name: 'Storage settings' }).click();
  await page.getByRole('button', { name: 'Save theme' }).click();
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  await page.getByRole('button', { name: 'Storage settings' }).click();
  await page.getByRole('button', { name: "Don't save" }).click();
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), ['caripson-theme-consent']);
  assert.deepEqual(await context.cookies(), []);
  assert.deepEqual(errors, []);

  const fallback = await browser.newPage();
  await fallback.addInitScript(() => {
    delete HTMLElement.prototype.showPopover;
    delete HTMLElement.prototype.hidePopover;
  });
  await fallback.goto(server.url);
  const themeToggle = fallback.locator('.theme-toggle');
  const themeSettings = fallback.locator('#theme-settings');
  await themeToggle.click();
  assert(await themeSettings.isVisible());
  await fallback.keyboard.press('Escape');
  assert.equal(await themeSettings.isVisible(), false);
  assert(await themeToggle.evaluate(button => button === document.activeElement));
  assert.deepEqual(await fallback.evaluate(() => Object.keys(localStorage)), []);
  await fallback.locator('.storage-settings').click();
  await fallback.getByRole('button', { name: 'Save theme' }).click();
  assert.equal(await fallback.evaluate(() => localStorage.getItem('caripson-theme')), 'dark');
  await fallback.reload();
  await fallback.locator('.storage-settings').click();
  await fallback.getByRole('button', { name: "Don't save" }).click();
  assert.deepEqual(await fallback.evaluate(() => Object.keys(localStorage)), ['caripson-theme-consent']);
  await fallback.close();

  const offline = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 375, height: 812 } });
  await offline.goto(server.url);
  assert.equal(await offline.locator('article.project').count(), cards);
  const projectLinks = await offline.locator('article.project').evaluateAll(nodes => nodes.map(node => ({
    actions: [...node.querySelectorAll('a:not([rel="license"])')].map(a => a.getAttribute('href')),
    licenses: [...node.querySelectorAll('a[rel="license"]')].map(a => a.getAttribute('href'))
  })));
  assert.deepEqual(projectLinks, list.itemListElement.map(({ item }) => ({
    actions: [item.url, item.sameAs],
    licenses: item.license ? [item.license] : []
  })));
  assert(await offline.locator('.featured img[fetchpriority]').isVisible());
  assert.equal(await offline.locator('.theme-toggle').isVisible(), false);

  const external = links.filter(url => url.startsWith('http') && url !== origin);
  const unavailable = [];
  for (const url of external) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(9000) });
      await response.body?.cancel();
      if (!response.ok) unavailable.push(`${url} (HTTP ${response.status})`);
    } catch (error) {
      unavailable.push(`${url} (${error.message})`);
    }
  }
  if (unavailable.length) console.warn('External links unavailable:\n' + unavailable.join('\n'));
  if (!process.argv.includes('--allow-external-outage')) assert.deepEqual(unavailable, []);
  console.log(`HTML valid. ${local.length + 4} internal URLs checked, ${external.length - unavailable.length}/${external.length} external links responding, ${cards} projects available without JavaScript.`);
} finally {
  await browser.close();
  server.close();
}
