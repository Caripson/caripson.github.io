import sharp from 'sharp';

const image = await sharp({ create: { width: 420, height: 320, channels: 3, background: '#34345a' } }).png().toBuffer();
const scenario = process.env.PORTFOLIO_TEST_SCENARIO;
const repo = (name, override = {}) => ({
  name, owner: { login: 'Caripson' }, has_pages: true, private: false,
  html_url: `https://github.com/Caripson/${name}`, default_branch: 'main', topics: ['test'],
  description: 'Repository description', language: 'JavaScript',
  created_at: '2026-01-01T00:00:00Z', pushed_at: '2026-05-01T00:00:00Z',
  ...override
});
const json = (value, headers) => Response.json(value, { headers });
const nextPage = { link: '<https://api.github.com/next>; rel="next"' };
function html(url, status = 200) {
  const response = new Response('<title>Published project</title><meta property="og:image" content="/cover.png">', {
    status, headers: { 'content-type': 'text/html' }
  });
  Object.defineProperty(response, 'url', { value: url });
  return response;
}
globalThis.fetch = async input => {
  const url = new URL(input);
  if (url.pathname === '/users/Caripson/repos') {
    if (scenario === 'outage') return new Response(null, { status: 503 });
    return url.searchParams.get('page') === '1' ? json([
      repo('Menyradio'), repo('unpublished', { has_pages: false }), repo('private', { private: true }), repo('caripson.github.io')
    ], nextPage) : json([repo('second', { created_at: '2024-01-01T00:00:00Z' }), repo('missing')]);
  }
  if (url.host === 'api.github.com') {
    if (url.pathname.endsWith('/second/pages')) return json({ cname: 'projects.example.com', public: true });
    if (url.pathname.endsWith('/Menyradio/pages')) return json({ html_url: 'https://caripson.github.io/Menyradio/', public: true });
    if (url.pathname.includes('/deployments') && scenario === 'site-outage') return new Response(null, { status: 503 });
    if (url.pathname.endsWith('/Menyradio/deployments') && url.searchParams.get('environment') === 'github-pages') {
      return url.searchParams.get('page') === '1' ? json([{ id: 13, created_at: '2026-05-01T00:00:00Z' }], nextPage) : json([
        { id: 12, created_at: '2026-02-01T00:00:00Z' }, { id: 11, created_at: '2026-01-25T00:00:00Z' }
      ]);
    }
    if (url.pathname.endsWith('/second/deployments')) return json([{ id: 21, created_at: '2026-03-01T00:00:00Z' }]);
    if (url.pathname.endsWith('/11/statuses')) return json([{ state: 'failure', created_at: '2026-01-25T00:01:00Z' }]);
    if (url.pathname.endsWith('/12/statuses')) return json([{ state: 'inactive', created_at: '2026-05-01T00:00:00Z' }]);
    if (url.pathname.endsWith('/13/statuses')) return json([{ state: 'success', created_at: '2026-05-01T00:01:00Z' }]);
    if (url.pathname.endsWith('/21/statuses')) return json([{ state: 'success', created_at: '2026-03-01T00:01:00Z' }]);
    if (url.pathname.includes('/git/trees/')) return json({ tree: [] });
    return new Response(null, { status: 404 });
  }
  if (url.host === 'raw.githubusercontent.com' || url.pathname === '/cover.png') return new Response(image);
  if (url.pathname === '/Menyradio/') return html(url.href);
  if (url.host === 'projects.example.com') return html(url.href, scenario === 'site-outage' ? 503 : 200);
  return new Response(null, { status: 404 });
};
