import sharp from 'sharp';

const image = await sharp({ create: { width: 420, height: 320, channels: 3, background: '#34345a' } }).png().toBuffer();
const scenario = process.env.PORTFOLIO_TEST_SCENARIO;
const repo = (name, override = {}) => ({
  name, owner: { login: 'Caripson' }, has_pages: true, private: false,
  html_url: `https://github.com/Caripson/${name}`, default_branch: 'main', topics: ['test'],
  description: 'Repository description', language: 'JavaScript', pushed_at: '2026-01-01',
  ...override
});
const json = (value, headers) => Response.json(value, { headers });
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
    ], { link: '<https://api.github.com/next>; rel="next"' }) : json([repo('second'), repo('missing')]);
  }
  if (url.host === 'api.github.com') {
    if (url.pathname.endsWith('/second/pages')) return json({ cname: 'projects.example.com', public: true });
    if (url.pathname.endsWith('/Menyradio/pages')) return json({ html_url: 'https://caripson.github.io/Menyradio/', public: true });
    if (url.pathname.includes('/git/trees/')) return json({ tree: [] });
    return new Response(null, { status: 404 });
  }
  if (url.host === 'raw.githubusercontent.com' || url.pathname === '/cover.png') return new Response(image);
  if (url.pathname === '/Menyradio/') return html(url.href);
  if (url.host === 'projects.example.com') return html(url.href, scenario === 'site-outage' ? 503 : 200);
  return new Response(null, { status: 404 });
};
