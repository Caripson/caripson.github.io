import { copyFile, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { art, escape as e, origin, output, owner, readJson, state, uniqueProjects, webUrl } from './common.mjs';

const title = 'Caripson — Independent Software Studio';
const author = 'Johan Caripson';
const description = 'Independent software, useful tools and digital experiments from Caripson for the Mac, the web and the command line.';
const icon = '<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" width="14" height="14"><path d="M4 12 12 4M5 4h7v7" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const sun = '<svg class="sun" aria-hidden="true" viewBox="0 0 24 24" fill="none" width="20" height="20"><circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.4"/><path d="M12 2.5v2m0 15v2M2.5 12h2m15 0h2M5.28 5.28 6.7 6.7m10.6 10.6 1.42 1.42M5.28 18.72 6.7 17.3M17.3 6.7l1.42-1.42" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
const moon = '<svg class="moon" aria-hidden="true" viewBox="0 0 24 24" fill="none" width="20" height="20"><path d="M20.2 15.4A8.4 8.4 0 0 1 8.6 3.8 8.6 8.6 0 1 0 20.2 15.4Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
const github = `https://github.com/${owner}`;
const wordmark = '<span class="wordmark">Caripson<span class="wordmark-dot" aria-hidden="true">.</span></span>';
const verification = 'google8163573ab6e0ae1a.html';
const variants = new Set(['editorial-feature', 'landscape', 'compact']);
const wideLayouts = new Set(['editorial-feature', 'landscape']);
const treatments = new Set(['framed', 'matte', 'bleed']);

function link(url, label, className = '', accessibleName) {
  return `<a${className ? ` class="${className}"` : ''} href="${e(url)}"${accessibleName ? ` aria-label="${e(accessibleName)}"` : ''}>${e(label)}${icon}</a>`;
}

function media(project, featured) {
  const { image } = project;
  const url = (width, format) => `/media/${image.key}-${width}.${format}`;
  const srcset = format => image.widths.map(width => `${url(width, format)} ${width}w`).join(', ');
  const alt = project.imageAlt || (image.kind === 'artwork' ? `${project.title} typographic artwork` : `${project.title} project preview`);
  const size = featured ? '(max-width: 760px) calc(100vw - 64px), (max-width: 1550px) 56vw, 810px' :
    wideLayouts.has(project.layout) ? '(max-width: 760px) calc(100vw - 48px), (max-width: 1550px) 56vw, 810px' :
    '(max-width: 760px) calc(100vw - 48px), (max-width: 1550px) 43vw, 640px)';
  return `<picture>
    <source type="image/avif" srcset="${srcset('avif')}" sizes="${size}">
    <img src="${url(image.widths.at(-1), 'webp')}" srcset="${srcset('webp')}" sizes="${size}" width="${image.width}" height="${image.height}" alt="${e(alt)}" ${featured ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'}>
  </picture>`;
}

const scale = `<div class="tuner" aria-hidden="true">
  <div class="tuner-ticks"></div>
  <div class="tuner-labels"><span>88</span><span>92</span><span>96</span><span>100</span><span>104</span><span>108</span><span>MHz</span></div>
</div>`;

function card(project, featured = false, solo = false) {
  const variant = variants.has(project.layout) ? project.layout : 'standard';
  const heading = 'project-' + project.id.replace(/\./g, '-');
  const treatment = treatments.has(project.imageTreatment) ? project.imageTreatment : 'framed';
  const radio = project.id === 'menyradio';
  const labels = [...new Set([project.platform, ...(project.technology || [])].filter(Boolean))].map(e);
  if (project.license) {
    labels.push(`<a href="${e(project.source)}/blob/main/LICENSE" rel="license" aria-label="${e(project.license)} license for ${e(project.title)}">${e(project.license)}</a>`);
  }
  const headingContent = `${project.iconFile ? `<img class="app-icon" src="/media/${e(project.iconFile)}" width="52" height="52" alt=""${featured ? '' : ' loading="lazy"'}>` : ''}
    <h2 id="${heading}">${e(project.title)}</h2>
    ${project.description ? `<p class="project-description">${e(project.description)}</p>` : ''}`;
  const info = `${project.detail ? `<p class="project-detail">${e(project.detail)}</p>` : ''}
    ${labels.length ? `<p class="project-meta">${labels.join(' · ')}</p>` : ''}
    <div class="project-links">
      ${link(project.url, featured ? `Explore ${project.title}` : 'Visit site', featured ? 'project-primary' : 'text-link', featured ? undefined : `Visit site for ${project.title}`)}
      ${link(project.source, 'View source', 'text-link source-link', `View source for ${project.title} on GitHub`)}
    </div>`;
  const details = featured
    ? `<div class="project-copy"><div class="feature-heading${project.iconFile ? ' has-icon' : ''}">${headingContent}</div><div class="feature-info">${info}</div></div>`
    : `<div class="project-copy">${headingContent}${info}</div>`;
  return `<article class="project ${featured ? 'featured' : `tile tile--${variant}`} treatment--${treatment}${radio ? ' menyradio' : ''}${solo ? ' tile--solo' : ''}" aria-labelledby="${heading}" data-platform="${e(project.platform || '')}" style="${art(project)}">
    ${details}
    <div class="project-art">
      <div class="image-frame">${media(project, featured)}</div>
      ${featured && radio ? scale : ''}
    </div>
  </article>`;
}

function filters(gallery) {
  if (gallery.length < 9) return '';
  const count = new Map();
  for (const { platform } of gallery) if (platform) count.set(platform, (count.get(platform) || 0) + 1);
  const groups = [...count].filter(([, total]) => total >= 2).map(([platform]) => platform).sort();
  if (groups.length < 2) return '';
  return `<div class="filters" role="group" aria-label="Filter projects" hidden>
    <button type="button" data-filter="" aria-pressed="true">All projects</button>
    ${groups.map(group => `<button type="button" data-filter="${e(group)}" aria-pressed="false">${e(group)}</button>`).join('')}
  </div><p class="visually-hidden" role="status" id="filter-status"></p>`;
}

function structured(projects) {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': origin + '#website', url: origin, name: 'Caripson', inLanguage: 'en' },
      { '@type': 'CollectionPage', '@id': origin, url: origin, name: title, description,
        isPartOf: { '@id': origin + '#website' }, mainEntity: { '@id': origin + '#projects' } },
      { '@type': 'ItemList', '@id': origin + '#projects', name: 'Caripson Projects', numberOfItems: projects.length,
        itemListElement: projects.map((project, index) => ({
          '@type': 'ListItem', position: index + 1, item: {
            '@type': 'SoftwareApplication', name: project.title, url: project.url, sameAs: project.source,
            license: project.license ? project.source + '/blob/main/LICENSE' : undefined,
            description: project.description || undefined, operatingSystem: project.platform || undefined,
            image: origin + `media/${project.image.key}-${project.image.widths.at(-1)}.webp`
          }
        })) }
    ]
  }).replace(/</g, '\\u003c');
}

function galleryCards(gallery) {
  const full = project => wideLayouts.has(project?.layout);
  let paired = false;
  return gallery.map((project, index) => {
    const solo = !paired && !full(project) && (!gallery[index + 1] || full(gallery[index + 1]));
    paired = !paired && !solo && !full(project);
    return card(project, false, solo);
  }).join('\n');
}

function html(projects) {
  const [feature, ...gallery] = projects;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" content="#f7f7f4">
  <title>${e(title)}</title>
  <meta name="author" content="${e(author)}">
  <meta name="description" content="${e(description)}">
  <link rel="canonical" href="${origin}">
  <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" type="image/x-icon">
  <link rel="icon" href="/brand/mark.svg" sizes="any" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/brand/touch.png">
  <link rel="manifest" href="/site.webmanifest">
  <link rel="preload" href="/fonts/geist.woff2" as="font" type="font/woff2" crossorigin>
  <meta property="og:type" content="website">
  <meta property="og:locale" content="en_US">
  <meta property="og:site_name" content="Caripson">
  <meta property="og:title" content="${e(title)}">
  <meta property="og:description" content="${e(description)}">
  <meta property="og:url" content="${origin}">
  <meta property="og:image" content="${origin}social.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Caripson. Built out of curiosity.">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${e(title)}">
  <meta name="twitter:description" content="${e(description)}">
  <meta name="twitter:image" content="${origin}social.jpg">
  <meta name="twitter:image:alt" content="Caripson. Built out of curiosity.">
  <link rel="stylesheet" href="/styles.css?v=3">
  <script src="/cookieconsent-core.js" defer></script>
  <script src="/storage-choice.js" data-item="caripson-theme" defer></script>
  <script src="/site.js?v=3" defer></script>
  <script type="application/ld+json">${structured(projects)}</script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="shell header-inner">
      <a href="/" class="home" aria-label="Caripson home">${wordmark}</a>
      <nav class="navigation" aria-label="Main">
        <a href="#projects">Projects</a>
        ${link(github, 'GitHub', 'github-link')}
        <button type="button" class="theme-toggle" aria-label="Switch color theme" hidden>${sun}${moon}</button>
      </nav>
    </div>
    <div class="theme-settings" id="theme-settings" role="dialog" aria-labelledby="theme-heading" popover hidden>
      <div data-storage-choice hidden>
        <h2 id="theme-heading">Remember this theme?</h2>
        <button type="button" class="close-settings" popovertarget="theme-settings" popovertargetaction="hide" aria-label="Close settings">×</button>
        <p id="theme-info">Save your theme in this browser for future visits. We remember either choice for 180 days. You can change it under Storage settings in the footer.</p>
        <div class="storage-buttons" role="group" aria-labelledby="theme-heading" aria-describedby="theme-info">
          <button type="button" data-allow="no">Don't save</button>
          <button type="button" data-allow="yes">Save theme</button>
        </div>
        <p data-storage-error role="status" hidden>Storage is unavailable. You can still switch themes for this visit.</p>
      </div>
    </div>
  </header>
  <main class="shell" id="main">
    <section class="hero" aria-labelledby="hero-title">
      <h1 id="hero-title">Built out of<br> curiosity<span class="hero-period">.</span></h1>
      <div class="hero-aside">
        <img src="/brand/mark.svg" width="48" height="48" alt="">
        <p>Independent software, useful tools and digital experiments.</p>
      </div>
    </section>
    <section class="projects" id="projects" aria-label="Projects">
      ${card(feature, true)}
      ${gallery.length ? `<div class="gallery">
        <div class="gallery-rule"><span>More projects</span></div>
        ${filters(gallery)}
        <div class="grid">${galleryCards(gallery)}</div>
      </div>` : ''}
    </section>
  </main>
  <footer class="shell">
    <div class="footer-inner">
      <div class="footer-brand">
        <a class="home" href="/" aria-label="Caripson home">${wordmark}</a>
        <p class="footer-credit">Built by ${e(author)}.</p>
      </div>
      <button type="button" class="storage-settings" popovertarget="theme-settings" hidden>Storage settings</button>
      ${link(github, 'GitHub', 'github-link')}
    </div>
  </footer>
</body>
</html>
`;
}

async function social() {
  const font = (await readFile('src/fonts/geist.woff2')).toString('base64');
  const mark = (await readFile('src/brand/mark.svg')).toString('base64');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.setContent(`<!DOCTYPE html><html lang="en"><title>Caripson</title><style>
      @font-face{font-family:Geist;src:url(data:font/woff2;base64,${font});font-weight:100 900}
      *{box-sizing:border-box}body{margin:0;padding:52px 72px;background:#f7f7f4;color:#151515;font-family:Geist,sans-serif}
      header{font-size:35px;font-weight:670;letter-spacing:-.075em;padding:0 0 29px;border-bottom:1px solid #d5d5d0}
      header span{color:#ff5028}main{display:grid;grid-template-columns:1fr 240px;align-items:end;padding-top:68px}
      h1{font-size:132px;font-weight:565;line-height:.86;letter-spacing:-.073em;word-spacing:.015em;margin:0 0 0 -.046em}
      p{font-size:25px;line-height:1.26;letter-spacing:-.03em;color:#626262;margin:24px 0 2px}
      img{display:block;width:60px;height:60px}
      .rule{height:1px;background:#d5d5d0;margin-top:64px}
      </style><header>Caripson<span>.</span></header>
      <main><h1>Built out of<br>curiosity.</h1><div><img src="data:image/svg+xml;base64,${mark}" alt=""><p>Independent software, useful tools and digital experiments.</p></div></main><div class="rule"></div></html>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(output, 'social.jpg'), type: 'jpeg', quality: 90 });
  } finally {
    await browser.close();
  }
}

// Chrome also requests /favicon.ico for project pages on this origin.
async function favicon() {
  const sizes = [16, 32, 48];
  const images = await Promise.all(sizes.map(size =>
    sharp('src/brand/mark.svg', { density: 288 }).resize(size, size).ensureAlpha().png().toBuffer()));
  // ICO directory followed by one transparent PNG for each resolution.
  const directory = Buffer.alloc(6 + 16 * images.length);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(images.length, 4);
  let offset = directory.length;
  for (const [i, image] of images.entries()) {
    const entry = 6 + 16 * i;
    directory[entry] = directory[entry + 1] = sizes[i];
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(image.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += image.length;
  }
  await writeFile(join(output, 'favicon.ico'), Buffer.concat([directory, ...images]));
}

async function main() {
  const { projects } = await readJson(join(state, 'inventory.json'));
  if (!projects.length || projects.some(project => !project.image?.widths?.length || !webUrl(project.url) || !webUrl(project.source))) {
    throw new Error('A nonempty validated inventory and its image cache are required.');
  }
  await rm(output, { recursive: true, force: true });
  await mkdir(join(output, 'media'), { recursive: true });
  await Promise.all(['fonts', 'brand', 'styles.css', 'site.js', 'storage-choice.js'].map(file => cp(join('src', file), join(output, file), { recursive: true })));
  const consent = 'node_modules/vanilla-cookieconsent';
  await copyFile(join(consent, 'dist/core/cookieconsent-core.umd.js'), join(output, 'cookieconsent-core.js'));
  await copyFile(join(consent, 'LICENSE'), join(output, 'cookieconsent-LICENSE.txt'));
  const files = new Set(projects.flatMap(({ image, iconFile }) => [
    ...image.widths.flatMap(width => ['avif', 'webp'].map(format => `${image.key}-${width}.${format}`)),
    ...[iconFile].filter(Boolean)
  ]));
  await Promise.all([...files].map(file => copyFile(join(state, 'images', file), join(output, 'media', file))));
  await Promise.all([
    writeFile(join(output, 'index.html'), html(uniqueProjects(projects)).replace(/[ \t]+$/gm, '')),
    writeFile(join(output, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${origin}sitemap.xml\nSitemap: ${origin}ProML/sitemap.xml\nSitemap: ${origin}macos-speedup-tool/sitemap.xml\nSitemap: ${origin}EchoPress-OSS/sitemap.xml\n`),
    writeFile(join(output, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}</loc></url></urlset>\n`),
    writeFile(join(output, 'site.webmanifest'), JSON.stringify({
      name: 'Caripson', short_name: 'Caripson', start_url: '/', display: 'standalone', theme_color: '#f7f7f4', background_color: '#f7f7f4',
      icons: [192, 512].map(size => ({ src: `/brand/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any' }))
    })),
    writeFile(join(output, '.nojekyll'), ''),
    copyFile(verification, join(output, verification)),
    ...[[180, 'touch'], [192, 'icon-192'], [512, 'icon-512']].map(([size, name]) =>
      sharp('src/brand/mark.svg', { density: 576 }).resize(Math.round(size * .64))
        .extend({ top: Math.ceil(size * .18), bottom: Math.floor(size * .18),
          left: Math.ceil(size * .18), right: Math.floor(size * .18), background: '#f7f7f4' })
        .resize(size, size).png().toFile(join(output, 'brand', name + '.png'))),
    favicon(),
    social()
  ]);
  console.log(`Generated ${projects.length} projects in ${output}`);
}

await main();
