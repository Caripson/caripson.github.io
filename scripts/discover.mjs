import { access, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { parse } from 'parse5';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { escape, imageWidths, origin, owner, portfolio, readJson, saveJson, slug, state, textOnly, uniqueProjects, webUrl } from './common.mjs';

const apiOrigin = 'https://api.github.com';
const rawOrigin = 'https://raw.githubusercontent.com';
const manual = await readJson('data/projects.json');
const previous = await readJson(join(state, 'inventory.json'), { projects: [] });
const prior = new Map(previous.projects.map(project => [project.id, project]));
const mode = process.argv.includes('--refresh');
const token = process.env.PORTFOLIO_TOKEN || process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const day = 86_400_000;
const maxImage = 15 * 1024 * 1024;
const maxHtml = 2 * 1024 * 1024;
let browser;

async function github(path, publicRetry = false) {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const get = auth => fetch(apiOrigin + path, { signal: AbortSignal.timeout(10000), headers: auth ?
    { ...headers, Authorization: `Bearer ${auth}` } : headers });
  let response = await get(token);
  if (publicRetry && token && [401, 403, 404].includes(response.status)) response = await get();
  if (!response.ok) throw Object.assign(new Error(`GitHub returned ${response.status} for ${path}`), { status: response.status });
  return { data: await response.json(), link: response.headers.get('link') };
}

async function fetchPublic(input, accept) {
  let url = webUrl(input);
  for (let redirects = 0; url && redirects <= 5; redirects++) {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(12000), headers: { Accept: accept } });
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    url = webUrl(response.headers.get('location'), url);
    await response.body?.cancel();
  }
  throw new Error('Invalid public URL or redirect limit reached');
}

async function body(response, limit) {
  if (!response.body) return Buffer.alloc(0);
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > limit) throw new Error('Remote file too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

async function githubList(path, publicRetry = false) {
  const url = new URL(path, apiOrigin);
  const items = [];
  url.searchParams.set('per_page', '100');
  for (let page = 1; ; page++) {
    url.searchParams.set('page', page);
    const { data, link } = await github(url.pathname + url.search, publicRetry);
    if (!Array.isArray(data)) throw new Error(`Invalid GitHub list for ${path}`);
    items.push(...data);
    if (!link?.includes('rel="next"')) return items;
  }
}

async function firstPublication(repo) {
  const path = `/repos/${owner}/${encodeURIComponent(repo.name)}/deployments`;
  try {
    const deployments = await githubList(`${path}?environment=github-pages`, true);
    deployments.sort((a, b) => a.created_at.localeCompare(b.created_at));
    let publishedAt;
    for (const deployment of deployments) {
      if (publishedAt && deployment.created_at >= publishedAt) break;
      const statuses = await githubList(`${path}/${deployment.id}/statuses`, true);
      // Older deployments can retain only the inactive status added when they were replaced.
      if (statuses.length && statuses.every(status => status.state === 'inactive')) {
        publishedAt = deployment.created_at;
      }
      for (const status of statuses) {
        if (status.state === 'success' && (!publishedAt || status.created_at < publishedAt)) {
          publishedAt = status.created_at;
        }
      }
    }
    return publishedAt;
  } catch (error) {
    console.warn(`${repo.name} publication history: ${error.message}`);
  }
}

function raw(repo, path, branch = repo.default_branch) {
  if (!path) return null;
  if (webUrl(path)) return path;
  return `${rawOrigin}/${owner}/${encodeURIComponent(repo.name)}/${encodeURIComponent(branch)}/${path.split('/').filter(Boolean).map(encodeURIComponent).join('/')}`;
}

function readPage(html) {
  const values = new Map();
  let title = '';
  const head = parse(html.toString('utf8')).childNodes.find(node => node.tagName === 'html')?.childNodes.find(node => node.tagName === 'head');
  for (const node of head?.childNodes || []) {
    if (node.tagName === 'title') title = node.childNodes.map(child => child.value || '').join('');
    if (node.tagName !== 'meta') continue;
    const attr = Object.fromEntries(node.attrs.map(({ name, value }) => [name, value]));
    const key = (attr.property || attr.name)?.toLowerCase();
    if (key && attr.content && !values.has(key)) values.set(key, attr.content);
  }
  return { title, meta: values };
}

async function website(repo, settings, old) {
  let pages;
  try {
    ({ data: pages } = await github(`/repos/${owner}/${encodeURIComponent(repo.name)}/pages`, true));
  } catch (error) {
    console.warn(error.message);
  }
  if (pages?.public === false) return {};
  const fallback = new URL(`${encodeURIComponent(repo.name)}/`, origin).href;
  const candidates = [...new Set([settings.url, pages?.cname && `https://${pages.cname}/`,
    pages?.html_url, old?.url, fallback].map(url => webUrl(url)).filter(Boolean))];
  let missing = true;
  for (const candidate of candidates) {
    try {
      const response = await fetchPublic(candidate, 'text/html,application/xhtml+xml');
      if (!response.ok || !/html/i.test(response.headers.get('content-type') || '')) {
        if (![404, 410].includes(response.status)) missing = false;
        await response.body?.cancel();
        continue;
      }
      const url = webUrl(response.url);
      if (url === origin || url === 'http://caripson.github.io/') {
        await response.body?.cancel();
        continue;
      }
      const page = readPage(await body(response, maxHtml));
      if (/^(site not found|page not found|404(?:\s|$))/i.test(page.title.trim())) continue;
      return { pages, page, url };
    } catch (error) {
      missing = false;
      console.warn(`${repo.name}: ${error.message}`);
    }
  }
  return { missing };
}

async function repoImages(repo, pages) {
  try {
    const branch = pages?.source?.branch || repo.default_branch;
    const { data } = await github(`/repos/${owner}/${encodeURIComponent(repo.name)}/git/trees/${encodeURIComponent(branch)}?recursive=1`, true);
    const files = data.tree.filter(file => file.type === 'blob' && file.size <= maxImage).map(file => file.path).sort();
    const images = files.filter(path => /\.(png|jpe?g|webp|avif)$/i.test(path));
    return {
      dedicated: images.filter(path => /(?:^|\/)(?:portfolio(?:[-_](?:cover|image))?)(?:\.[^/]+)$/i.test(path)).map(path => raw(repo, path, branch)),
      screenshots: images.filter(path => /(?:^|\/)(?:screenshots?\/|(?:screen[-_]?shot|preview|hero|screencap)[-_.])/i.test(path))
        .slice(0, 8).map(path => raw(repo, path, branch))
    };
  } catch (error) {
    console.warn(error.message);
    return { dedicated: [], screenshots: [] };
  }
}

async function download(url) {
  const response = await fetchPublic(url, 'image/avif,image/webp,image/png,image/jpeg,image/*');
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Image HTTP ${response.status}`);
  }
  const bytes = await body(response, maxImage);
  const info = await sharp(bytes, { limitInputPixels: 30_000_000 }).metadata();
  if (!['jpeg', 'png', 'webp', 'heif', 'gif'].includes(info.format)) throw new Error('Unsupported image format');
  return bytes;
}

async function capture(url) {
  browser ??= chromium.launch();
  const context = await (await browser).newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'block' });
  try {
    await context.route('**/*', route => {
      const url = route.request().url();
      return webUrl(url) && !['websocket', 'media'].includes(route.request().resourceType()) ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
    if (!response?.ok()) throw new Error('Published page did not render');
    await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 800))]));
    return await page.screenshot({ animations: 'disabled', timeout: 8000 });
  } finally {
    await context.close();
  }
}

function artwork(project) {
  const palette = [
    ['#e4e6d9', '#283429'], ['#dcdff0', '#282549'], ['#e8ddd3', '#4b3026'], ['#e1e9e9', '#234149']
  ];
  const hash = createHash('sha256').update(project.id).digest();
  const [background, foreground] = palette[hash[0] % palette.length];
  const initials = [...project.title].filter(char => /[\p{L}\p{N}]/u.test(char)).slice(0, 2).join('').toUpperCase() || '•';
  const label = [...project.title].slice(0, 48).join('');
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="900" viewBox="0 0 1280 900">
    <rect width="1280" height="900" fill="${background}"/>
    <path d="M92 93h1096v714H92zM92 686h1096M1000 93v593" fill="none" stroke="${foreground}" stroke-opacity=".28"/>
    <text x="129" y="607" fill="${foreground}" font-family="sans-serif" font-weight="700" font-size="450" letter-spacing="-33">${escape(initials)}</text>
    <text x="129" y="755" fill="${foreground}" font-family="sans-serif" font-size="32">${escape(label)}</text>
    <circle cx="1095" cy="170" r="13" fill="${foreground}"/>
    </svg>`);
}

async function imageAvailable(image) {
  if (!image?.key || !image.widths?.length) return false;
  try {
    await Promise.all(['avif', 'webp'].flatMap(format => image.widths.map(width =>
      access(join(state, 'images', `${image.key}-${width}.${format}`)))));
    return true;
  } catch {
    return false;
  }
}

async function optimize(bytes, project, source, kind) {
  const key = `${project.id}-${createHash('sha256').update('v2').update(bytes).digest('hex').slice(0, 12)}`;
  const image = sharp(bytes, { limitInputPixels: 30_000_000 }).rotate().flatten({ background: '#ffffff' });
  const info = await image.metadata();
  const swap = info.orientation >= 5 && info.orientation <= 8;
  const width = swap ? info.height : info.width;
  const height = swap ? info.width : info.height;
  if (width < 240 || height < 140) throw new Error('Image too small for a product presentation');
  const widths = [...new Set(imageWidths.map(candidate => Math.min(candidate, width)))];
  const result = { key, source, kind, width, height, widths, checked: Date.now() };
  if (await imageAvailable(result)) return result;
  const directory = join(state, 'images');
  await mkdir(directory, { recursive: true });
  await Promise.all(widths.map(async size => {
    const resized = image.clone().resize({ width: size, withoutEnlargement: true });
    await Promise.all([
      resized.clone().avif({ quality: 62, effort: 5 }).toFile(join(directory, `${key}-${size}.avif`)),
      resized.webp({ quality: 86, effort: 5 }).toFile(join(directory, `${key}-${size}.webp`))
    ]);
  }));
  return result;
}

async function iconFor(repo, settings, old) {
  if (!settings.icon) return;
  const source = raw(repo, settings.icon);
  try {
    const bytes = await download(source);
    const filename = `${slug(repo.name)}-icon-${createHash('sha256').update(bytes).digest('hex').slice(0, 12)}.webp`;
    await mkdir(join(state, 'images'), { recursive: true });
    await writeFile(join(state, 'images', filename), await sharp(bytes).resize(128, 128, { fit: 'inside', withoutEnlargement: true }).webp({ lossless: true }).toBuffer());
    return filename;
  } catch (error) {
    console.warn(`${repo.name} icon: ${error.message}`);
    if (old?.iconFile) {
      try {
        await access(join(state, 'images', old.iconFile));
        return old.iconFile;
      } catch {
        return undefined;
      }
    }
  }
}

async function projectImage(repo, settings, project, site, old) {
  const manualSource = raw(repo, settings.image);
  const og = webUrl(site.page.meta.get('og:image'), site.url);
  const configChanged = old?.imageSetting !== settings.image;
  const cached = await imageAvailable(old?.image);
  if (!mode && !configChanged && cached && old.updated === repo.pushed_at &&
    old.url === site.url && Date.now() - old.image.checked < 7 * day && (old.image.kind !== 'artwork')) return old.image;
  const attempt = async (sources, kind) => {
    for (const source of sources.filter(Boolean)) {
      try {
        return await optimize(await download(source), project, source, kind);
      } catch (error) {
        console.warn(`${repo.name} ${kind}: ${error.message}`);
        if (cached && old.image.source === source) return old.image;
      }
    }
  };
  const custom = await attempt([manualSource], 'configured');
  if (custom) return custom;
  const files = await repoImages(repo, site.pages);
  const found = await attempt(files.dedicated, 'portfolio') ||
    await attempt([og], 'open-graph') || await attempt(files.screenshots, 'repository');
  if (found) return found;
  if (cached && !configChanged && old.image.kind !== 'artwork' && old.image.kind !== 'capture') return old.image;
  try {
    return await optimize(await capture(site.url), project, site.url, 'capture');
  } catch (error) {
    console.warn(`${repo.name} capture: ${error.message}`);
    if (cached) return old.image;
    return optimize(artwork(project), project, null, 'artwork');
  }
}

function applySettings(project, settings) {
  const { icon, image, url, ...display } = settings;
  return { ...project, ...display, imageSetting: image };
}

async function discover(repo) {
  const id = slug(repo.name);
  const old = prior.get(id);
  const settings = manual[repo.name] || {};
  if (settings.visible === false) return;
  const site = await website(repo, settings, old);
  if (!site.url) {
    if (!old || (site.missing && old.missing)) return;
    console.warn(`Keeping last known good project: ${repo.name}`);
    return { ...applySettings(old, settings), missing: Boolean(site.missing) };
  }
  const title = textOnly(settings.title || site.page.meta.get('og:site_name') || repo.name);
  const pageDescription = site.page.meta.get('og:description') || site.page.meta.get('description');
  const project = applySettings({
    id, repo: repo.name, title, url: site.url, source: repo.html_url,
    description: textOnly(repo.description || pageDescription).slice(0, 260),
    technology: repo.language ? [repo.language] : [], topics: repo.topics ?? [],
    createdAt: repo.created_at, updated: repo.pushed_at
  }, settings);
  [project.publishedAt, project.image, project.iconFile] = await Promise.all([
    old?.publishedAt ?? firstPublication(repo),
    projectImage(repo, settings, project, site, old),
    iconFor(repo, settings, old)
  ]);
  console.log(`${project.title}: ${project.url} (${project.image.kind})`);
  return project;
}

async function main() {
  let repos;
  try {
    repos = await githubList(`/users/${owner}/repos?type=owner`);
  } catch (error) {
    console.warn(`Discovery unavailable: ${error.message}`);
  }
  const published = repos?.filter(repo => repo.has_pages && !repo.private &&
    repo.name.toLowerCase() !== portfolio && repo.owner.login.toLowerCase() === owner.toLowerCase());
  let projects = [];
  if (published) {
    for (let offset = 0; offset < published.length; offset += 3) {
      projects.push(...await Promise.all(published.slice(offset, offset + 3).map(discover)));
    }
  } else {
    projects = previous.projects.filter(project => manual[project.repo]?.visible !== false)
      .map(project => applySettings(project, manual[project.repo] || {}));
  }
  projects = uniqueProjects(projects.filter(Boolean));
  if (!projects.length) throw new Error('No validated projects available. Stopping before build or deployment.');
  await saveJson(state, 'inventory.json', { version: 1, projects });
}

try {
  await main();
} finally {
  if (browser) await browser.then(instance => instance.close(), () => {});
}
