import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { art, readJson, uniqueProjects, webUrl } from '../scripts/common.mjs';

const exec = promisify(execFile);

test('custom published domains survive and invalid destinations are rejected', () => {
  assert.equal(webUrl('../tool#intro', 'https://tools.example.com/docs/start'), 'https://tools.example.com/tool');
  for (const url of ['file:///tmp/x', 'https://me:password@example.com/', 'http://127.0.0.1/', 'https://service.internal/']) {
    assert.equal(webUrl(url), null);
  }
});

test('featured priority wins when multiple repositories resolve to one site', () => {
  const projects = [
    { id: 'plain', title: 'Plain', priority: 1, url: 'https://example.com/tool' },
    { id: 'feature', title: 'Feature', featured: true, priority: 30, url: 'https://example.com/tool/' },
    { id: 'other', title: 'Other', url: 'https://example.com/other' }
  ];
  assert.deepEqual(uniqueProjects(projects).map(project => project.id), ['feature', 'other']);
  assert.match(art({ background: 'url(https://example.com)', imageScale: 900 }), /--art:#e5e5e0;.*--image-scale:1.3/);
});

test('discovery paginates, prefers manual metadata and keeps an inventory during an outage', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'portfolio-test-'));
  const run = scenario => exec(process.execPath, ['--import', './test/mock-github.mjs', 'scripts/discover.mjs'], {
    env: { ...process.env, PORTFOLIO_STATE: directory, PORTFOLIO_TEST_SCENARIO: scenario }
  });
  const inventory = () => readJson(join(directory, 'inventory.json'));
  try {
    await assert.rejects(run('outage'), /No validated projects available/);
    await run('healthy');
    const { projects } = await inventory();
    assert.deepEqual(projects.map(project => project.id), ['menyradio', 'second']);
    assert.equal(projects[0].description, 'Swedish radio, right in your menu bar.');
    assert.equal(projects[0].image.kind, 'configured');
    assert.equal(projects[1].url, 'https://projects.example.com/');
    assert.equal(projects[1].image.kind, 'open-graph');
    await run('outage');
    assert.deepEqual(await inventory(), { version: 1, projects });
    await run('site-outage');
    assert.deepEqual((await inventory()).projects.map(project => project.id), ['menyradio', 'second']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
