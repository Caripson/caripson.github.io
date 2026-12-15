import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { output, readJson, saveJson, state } from './common.mjs';
import { serve } from './serve.mjs';

const exec = promisify(execFile);
const qaDir = resolve('.qa');
const widths = [[375, 812], [390, 844], [768, 1024], [1024, 900], [1440, 1000], [1920, 1080]];
const fixtureSizes = [1, 2, 5, 10, 50];
const screenshots = !process.argv.includes('--check');
const inventory = await readJson(join(state, 'inventory.json'));
const fixtureState = join(qaDir, 'fixture-state');
const fixtureSite = join(qaDir, 'fixture-site');
await mkdir(qaDir, { recursive: true });
await rm(fixtureState, { recursive: true, force: true });
await cp(join(state, 'images'), join(fixtureState, 'images'), { recursive: true });
const browser = await chromium.launch();

async function render(server, label, size, viewports, capture = screenshots) {
  for (const [width, height] of viewports) {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width, height }, colorScheme: theme, reducedMotion: 'reduce' });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      try {
        await page.goto(server.url);
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator('article.project').count(), size);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `${label}, ${width}px, ${theme}`);
        assert.equal(await page.locator('h1').textContent(), 'Built out of curiosity.');
        assert(await page.locator('.featured .image-frame img').evaluate(image => image.decode().then(() => image.naturalWidth > 0)));
        if (width >= 1024) assert((await page.locator('.featured .image-frame').boundingBox()).y < height);
        if (capture) {
          const basename = join(qaDir, `${label}-${width}-${theme}`);
          await page.screenshot({ path: basename + '-viewport.jpg', quality: 91 });
          await page.evaluate(async () => {
            const images = [...document.images];
            for (const image of images) image.loading = 'eager';
            await Promise.all(images.map(image => image.decode()));
          });
          await page.screenshot({ path: basename + '.jpg', fullPage: true, quality: 87 });
        }
        if (label.startsWith('fixture-') && size >= 10) {
          const buttons = page.locator('.filters button');
          assert((await buttons.count()) >= 3);
          await buttons.nth(1).click();
          const visible = await page.locator('.tile:visible').count();
          assert(visible >= 2 && visible < size - 1);
          await buttons.first().click();
          assert.equal(await page.locator('.tile:visible').count(), size - 1);
        }
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    }
  }
}

const live = await serve(output);
try {
  await render(live, 'portfolio', inventory.projects.length, widths);
  const motion = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
  await motion.goto(live.url);
  assert.equal(await motion.locator('.hero h1').evaluate(element => getComputedStyle(element).animationName), 'rise');
  if (inventory.projects.length > 1) {
    await motion.locator('.tile .image-frame').first().scrollIntoViewIfNeeded();
    await motion.locator('.tile .image-frame.reveal').first().waitFor();
  }
  await motion.close();
  console.log('Verified 12 production viewports and checked entrance and scroll motion.');

  for (const count of fixtureSizes) {
    const projects = Array.from({ length: count }, (_, index) => {
      const source = inventory.projects[index % inventory.projects.length];
      if (index === 0 || (index < inventory.projects.length && count < 10)) return source;
      return {
        ...source,
        id: 'fixture-' + index, title: 'Fixture ' + index + ' — ' + source.title,
        url: 'https://example.com/fixture/' + index,
        featured: false, priority: 2000 + index,
        platform: ['Web', 'Linux', 'Command line'][index % 3],
        layout: ['compact', 'standard', 'landscape'][index % 3]
      };
    });
    await saveJson(fixtureState, 'inventory.json', { version: 1, projects });
    await exec(process.execPath, ['scripts/build.mjs'], {
      env: { ...process.env, PORTFOLIO_STATE: fixtureState, PORTFOLIO_OUTPUT: fixtureSite }
    });
    const server = await serve(fixtureSite);
    try {
      await render(server, 'fixture-' + count, count, [[390, 844], [1440, 1000]], screenshots && count !== 50);
    } finally {
      server.close();
    }
    console.log(`Verified ${count}-project fixture in both themes at 390px and 1440px.`);
  }
} finally {
  live.close();
  await browser.close();
}
