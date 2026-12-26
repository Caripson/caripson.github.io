const root = document.documentElement;
const toggle = document.querySelector('.theme-toggle');
const preference = matchMedia('(prefers-color-scheme: dark)');
const themeColor = document.querySelector('meta[name="theme-color"]');
const themeStorage = window.pageStorage;
const settings = document.querySelector('#theme-settings');
const savedTheme = themeStorage?.read();
if (savedTheme === 'dark' || savedTheme === 'light') root.dataset.theme = savedTheme;

function activeTheme() {
  return root.dataset.theme || (preference.matches ? 'dark' : 'light');
}

function updateTheme() {
  const dark = activeTheme() === 'dark';
  toggle.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  themeColor.content = dark ? '#101011' : '#f7f7f4';
}

toggle.hidden = false;
updateTheme();
requestAnimationFrame(() => root.classList.add('theme-ready'));
toggle.addEventListener('click', () => {
  root.dataset.theme = activeTheme() === 'dark' ? 'light' : 'dark';
  updateTheme();
  if (themeStorage?.allowed) themeStorage.write(activeTheme());
  else if (themeStorage?.choice === null) settings.showPopover?.();
});
if (themeStorage && settings.showPopover) {
  document.querySelector('.storage-settings').hidden = false;
  window.addEventListener('storagechoice', ({ detail }) => {
    if (!detail.userAction) return;
    if (detail.choice) themeStorage.write(activeTheme());
    if (settings.querySelector('[data-storage-error]').hidden) settings.hidePopover();
  });
}
preference.addEventListener('change', updateTheme);

const header = document.querySelector('.site-header');
const updateHeader = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
addEventListener('scroll', updateHeader, { passive: true });
updateHeader();

const filters = document.querySelector('.filters');
if (filters) {
  filters.hidden = false;
  const tiles = [...document.querySelectorAll('.tile')];
  const buttons = filters.querySelectorAll('button');
  filters.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const platform = button.dataset.filter;
    let visible = 0;
    for (const tile of tiles) {
      tile.hidden = Boolean(platform && tile.dataset.platform !== platform);
      if (!tile.hidden) visible++;
    }
    for (const control of buttons) control.setAttribute('aria-pressed', control === button);
    document.querySelector('#filter-status').textContent = `${visible} projects shown`;
  });
}

if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const reveal = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('reveal');
      reveal.unobserve(entry.target);
    }
  }, { threshold: .12 });
  document.querySelectorAll('.tile .image-frame').forEach(frame => reveal.observe(frame));
}
