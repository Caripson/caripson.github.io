import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import lighthouse from 'lighthouse';
import { serve } from './serve.mjs';

const local = process.env.LIGHTHOUSE_URL ? null : await serve();
const url = process.env.LIGHTHOUSE_URL || local.url;
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--remote-debugging-port=9333']
});
try {
  await mkdir('.qa', { recursive: true });
  for (const formFactor of ['mobile', 'desktop']) {
    const result = await lighthouse(url, {
      port: 9333, logLevel: 'error', output: 'json'
    }, formFactor === 'desktop' ? { extends: 'lighthouse:default', settings: {
      formFactor: 'desktop',
      screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false },
      throttling: { rttMs: 40, throughputKbps: 10240, cpuSlowdownMultiplier: 1 }
    } } : undefined);
    const { lhr, report } = result;
    await writeFile(`.qa/lighthouse-${formFactor}.json`, report);
    console.log(formFactor, Object.fromEntries(Object.entries(lhr.categories).filter(([, category]) =>
      category.score !== null).map(([name, category]) => [name, Math.round(category.score * 100)])));
    console.log(Object.fromEntries(['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift', 'speed-index'].map(key =>
      [key, lhr.audits[key].displayValue ?? lhr.audits[key].numericValue])));
  }
} finally {
  await browser.close();
  local?.close();
}
