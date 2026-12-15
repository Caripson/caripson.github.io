import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const owner = 'Caripson';
export const origin = 'https://caripson.github.io/';
export const portfolio = 'caripson.github.io';
export const state = process.env.PORTFOLIO_STATE || '.portfolio-state';
export const output = process.env.PORTFOLIO_OUTPUT || 'dist';
export const imageWidths = [400, 640, 960, 1448];
export const slug = value => String(value).toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
export const textOnly = value => String(value || '').replace(/[\s\u0000-\u001f]+/g, ' ').trim();

export async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT' && fallback !== undefined) return fallback;
    throw error;
  }
}

export async function saveJson(directory, filename, data) {
  await mkdir(directory, { recursive: true });
  const path = join(directory, filename);
  await writeFile(path + '.tmp', JSON.stringify(data, null, 2) + '\n');
  await rename(path + '.tmp', path);
}

export function webUrl(value, base) {
  try {
    const url = new URL(value, base);
    if (!value || !['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    const host = url.hostname;
    const ip = /^\d+\.\d+\.\d+\.\d+$/.test(host);
    if (ip || host.includes(':') || !host.includes('.') || /\.(localhost|local|internal|test|invalid)$/.test(host)) return null;
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

export function uniqueProjects(projects) {
  const urls = new Set();
  const date = project => Date.parse(project.publishedAt) || Date.parse(project.createdAt) || 0;
  return [...projects].sort((a, b) => date(b) - date(a) ||
    a.title.localeCompare(b.title, 'en') || a.id.localeCompare(b.id, 'en'))
    .filter(project => {
      const url = new URL(project.url);
      const key = url.origin.toLowerCase() + url.pathname.replace(/\/+$/, '') + url.search;
      if (urls.has(key)) return false;
      urls.add(key);
      return true;
    });
}

export const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

export function art(project) {
  const color = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value ?? '') ? value : fallback;
  const dark = project.theme === 'dark';
  const scale = Number(project.imageScale) || 1;
  return [
    `--art:${color(project.background, dark ? '#24242e' : '#e5e5e0')}`,
    `--art-ink:${dark ? '#f5f5f3' : '#202020'}`,
    `--art-accent:${color(project.accent, dark ? '#c2b1ff' : '#474747')}`,
    `--image-scale:${Math.max(.7, Math.min(scale, 1.3))}`,
    `--image-position:${['top', 'left', 'right', 'bottom'].includes(project.imageAlignment) ? project.imageAlignment : 'center'}`
  ].join(';');
}
