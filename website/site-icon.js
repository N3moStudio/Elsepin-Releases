(() => {
  'use strict';
  const catalog = window.ELSEPIN_CATALOG;
  if (!catalog?.icons?.length) return;

  const icons = new Set(catalog.icons.map(icon => icon.id));
  const defaultIcon = catalog.defaults.icon;
  const key = 'elsepin.siteIcon';
  let selected = defaultIcon;

  function apply(id) {
    const changed = id !== selected;
    selected = id;
    const filename = id === defaultIcon ? 'prism.png' : id + '.png';
    for (const element of document.querySelectorAll('[data-site-icon]')) {
      const attribute = element.tagName === 'LINK' ? 'href' : 'src';
      const current = element.getAttribute(attribute);
      const path = current.slice(0, current.lastIndexOf('/') + 1) + filename;
      if (current !== path) element.setAttribute(attribute, path);
    }
    if (changed) window.dispatchEvent(new CustomEvent('elsepin:site-icon', { detail: id }));
  }

  function restore() {
    try {
      const stored = localStorage.getItem(key);
      apply(icons.has(stored) ? stored : defaultIcon);
    } catch {
      // Keep the current page usable when a browser blocks local storage.
      apply(selected);
    }
  }

  window.ElsepinSiteIcon = {
    get: () => selected,
    set(id) {
      if (!icons.has(id)) return;
      try {
        if (id === defaultIcon) localStorage.removeItem(key);
        else localStorage.setItem(key, id);
      } catch {
        // The icon can still be previewed for this visit.
      }
      apply(id);
    }
  };
  restore();
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) restore();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) restore();
  });
})();
