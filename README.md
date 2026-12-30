# Caripson.

A static portfolio for independent software, useful tools and digital experiments. Caripson’s public GitHub Pages projects appear newest first, with the most recently launched project leading the site.

[Live portfolio](https://caripson.github.io/) · [Pages workflow](.github/workflows/pages.yml) · [Project art direction](data/projects.json)

## Develop locally

Use Node.js 24 LTS or later.

```sh
npm ci
npx playwright install chromium
npm run generate
npm run serve
```

Open [the local preview](http://127.0.0.1:4173/). Run `npm run build` to rebuild from the local inventory without public network access. Run `npm run discover -- --refresh` to recheck cached image sources immediately. Public discovery works anonymously. If GitHub rate-limits a run, set `GH_TOKEN` to a token with read access to public repository metadata and Pages.

## Theme and browser storage

The portfolio follows the device theme by default. Switching themes always works for the open page. Choose **Save theme** to keep the selection in this browser, or **Don't save** to remove a saved theme. Reopen the choice with **Storage settings** in the footer.

The build serves [CookieConsent Core](https://github.com/orestbida/cookieconsent) and its MIT license locally. The opt-in decision is kept in `caripson-theme-consent` in local storage for 180 days. Only an active opt-in allows reading or writing `caripson-theme`. The two keys are specific to the portfolio. No HTTP cookie is needed.

## Curate a project

Publishing GitHub Pages for a public repository owned by Caripson makes it eligible for the next discovery run. The generator follows GitHub API pagination, reads Pages settings, validates the final public URL and keeps a single entry per published site. It uses the official Pages URL and custom domain, with the standard Pages path as a validated fallback. Repository homepage fields are optional. The first successful `github-pages` deployment supplies each project’s launch date. If GitHub retains only an inactive status for that deployment, the deployment’s creation date is used. When deployment history is unavailable, the repository creation date is used. Known launch dates are kept in the deployed inventory.

Use the exact repository name as a key in [data/projects.json](data/projects.json). All fields are optional.

| Field | Effect |
| --- | --- |
| `title`, `description`, `detail` | Editorial name, summary and optional supporting copy |
| `platform`, `technology` | Platform label and an ordered array of technology labels |
| `license` | Project licence label, linked to the repository’s `LICENSE` file on `main`. [NEXTGEN PUTT](https://github.com/Caripson/NEXTGEN-PUTT/blob/main/LICENSE) uses GPLv3. |
| `url` | Override the public project URL, subject to validation |
| `image`, `icon`, `imageAlt` | Repository-relative paths on the default branch or public image URLs, plus descriptive alternative text |
| `background`, `accent`, `theme` | Six-digit hex colors and a `light` or `dark` art foreground |
| `imageScale`, `imageAlignment` | Scale from 0.7 to 1.3, and `center`, `top`, `bottom`, `left` or `right` alignment |
| `imageTreatment` | `framed` by default, `matte` to preserve the full image, or `bleed` for edge-to-edge art |
| `layout` | Gallery layouts include `editorial-feature`, `landscape`, `standard` and `compact` |
| `visible` | Set to `false` to exclude a repository |

Image discovery checks the configured image, a repository file named `portfolio`, `portfolio-cover` or `portfolio-image`, the published page’s Open Graph image, repository screenshots, a Playwright capture, then deterministic typographic artwork. Sharp writes responsive AVIF and WebP files to the local image cache. The main feature keeps the original image aspect ratio. Site assets, fonts, project content and links are delivered locally in the generated page.

## GitHub Pages and recovery

The original Pages source was **Deploy from a branch → main → /(root)**. This portfolio uses **Settings → Pages → Build and deployment → Source → GitHub Actions**. The production environment is `github-pages`. The workflow runs on pushes to `main`, on Mondays at 05:27 UTC, and on manual dispatch. For cross-repository API rate limits, an optional repository secret named `PORTFOLIO_READ_TOKEN` can supply read access to public Contents, Pages and Deployments metadata.

The `portfolio-state` branch is the durable record of the last deployed inventory and the optimized images referenced by it. The build job restores it with read access. The deployment job has Pages and OIDC permissions. A separate job updates the state branch after a successful deployment with Contents write permission.

When discovery is unavailable, the build uses the last known good inventory and image cache. An already published site is retained through transient errors and through its first confirmed HTTP 404 or 410. A second consecutive discovery with a definitive missing response removes it. Repositories deleted, made private, or found with Pages disabled are removed when the public API confirms the change. A build with no validated projects fails before deployment, preserving the existing site. To investigate a build, check the discovery and link-validation logs first. Redeploy by dispatching the workflow on `main` after restoring the desired source revision.

The static generator emits `dist/`, including the Search Console file at `/google8163573ab6e0ae1a.html` with its original bytes. The sitemap contains only the portfolio’s canonical homepage. [GitHub’s custom Pages workflows documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

## Verification

```sh
npm test
npm run validate
npm run qa
npm run lighthouse
```

Playwright captured the production inventory in light and dark at 375, 390, 768, 1024, 1440 and 1920 pixels. Both themes were also checked with 1, 2, 5, 10 and 50 projects at 390 and 1440 pixels. Fixture sites, screenshots and Lighthouse JSON are written to ignored `.qa/` paths. `npm run qa -- --check` runs the responsive and interaction checks without saving screenshots.

| Lighthouse, local production build | Mobile | Desktop |
| --- | ---: | ---: |
| Performance | 100 | 100 |
| Accessibility | 100 | 100 |
| Best Practices | 100 | 100 |
| SEO | 100 | 100 |
| Largest Contentful Paint | 1.3 s | 0.3 s |
| Total Blocking Time | 0 ms | 0 ms |
| Cumulative Layout Shift | 0 | 0 |

All three regression tests passed. HTML validation passed. axe reported zero violations at 390 and 1440 pixels in light and dark. All 75 local and 17 external URLs checked by the validator responded successfully. The verification file was byte-compared and all eight project entries and their links were checked with JavaScript disabled.

[Desktop light](previews/desktop-light.jpg) · [Desktop dark](previews/desktop-dark.jpg) · [Mobile light](previews/mobile-light.jpg) · [Mobile dark](previews/mobile-dark.jpg)
