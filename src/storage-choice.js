// One optional feature per site. Each project on this origin owns its two keys.
(() => {
  const item = document.currentScript.dataset.item;
  const name = item + '-consent';
  const consent = window.CookieConsent;
  const panel = document.querySelector('[data-storage-choice]');
  if (!item || !consent || !panel) return;

  const config = {
    mode: 'opt-in',
    revision: 1,
    manageScriptTags: false,
    autoClearCookies: false,
    hideFromBots: false,
    cookie: { name, useLocalStorage: true, expiresAfterDays: 180 },
    categories: { necessary: { readOnly: true }, preferences: {} }
  };
  const error = panel.querySelector('[data-storage-error]');
  const buttons = panel.querySelectorAll('button[data-allow]');
  let choice = null;

  // A background tab may still have the old consent in memory.
  function currentChoice() {
    const saved = consent.getCookie();
    if (!consent.validConsent() || saved.revision !== config.revision ||
        !Number.isFinite(saved.expirationTime) || saved.expirationTime <= Date.now() ||
        !Array.isArray(saved.categories)) return null;
    const accepted = consent.acceptedCategory('preferences');
    return accepted === saved.categories.includes('preferences') ? accepted : null;
  }

  function remove(key) {
    try { localStorage.removeItem(key); } catch { error.hidden = false; }
  }

  window.pageStorage = {
    get choice() { return choice; },
    get allowed() { return choice === true && currentChoice() === true; },
    read() {
      if (!this.allowed) return null;
      try { return localStorage.getItem(item); } catch { return null; }
    },
    write(value) {
      if (!this.allowed) return;
      try { localStorage.setItem(item, value); } catch { error.hidden = false; }
    },
    clear() { remove(item); }
  };

  function update(userAction = false) {
    const previous = choice;
    choice = currentChoice();
    if (choice !== true) remove(item);
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(choice === (button.dataset.allow === 'yes')));
    }
    panel.hidden = false;
    if (previous !== choice || userAction) {
      window.dispatchEvent(new CustomEvent('storagechoice', { detail: { choice, previous, userAction } }));
    }
  }

  async function refresh() {
    consent.reset();
    await consent.run(config);
    update();
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      const allow = button.dataset.allow === 'yes';
      error.hidden = true;
      consent.acceptCategory(allow ? ['preferences'] : []);
      if (currentChoice() !== allow) {
        // A failed write must never keep permission alive after revocation.
        remove(name);
        error.hidden = false;
      }
      update(true);
    });
  }
  window.addEventListener('storage', event => {
    if (event.key === name || event.key === null) refresh();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && choice !== currentChoice()) refresh();
  });
  consent.run(config).then(() => update());
})();
