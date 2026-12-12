'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const menu = document.querySelector('.nav-toggle');
  const navigation = $('navigation');
  const dialog = $('preview-dialog');
  document.documentElement.classList.add('js');

  // Navigation works on every page, even if the optional preview catalog fails.
  function closeMenu(restoreFocus = false) {
    if (!menu) return;
    menu.setAttribute('aria-expanded', 'false');
    navigation.classList.remove('open');
    if (restoreFocus) menu.focus();
  }
  menu?.addEventListener('click', () => {
    const open = menu.getAttribute('aria-expanded') !== 'true';
    menu.setAttribute('aria-expanded', String(open));
    navigation.classList.toggle('open', open);
  });
  navigation?.querySelectorAll('a').forEach(link => link.addEventListener('click', () => closeMenu()));
  document.addEventListener('keydown', event => {
    document.documentElement.classList.add('keyboard-input');
    if (event.key === 'Escape' && !dialog?.open && menu?.getAttribute('aria-expanded') === 'true') closeMenu(true);
  });
  document.addEventListener('pointerdown', () => document.documentElement.classList.remove('keyboard-input'), {passive:true});
  matchMedia('(min-width: 761px)').addEventListener('change', event => {
    if (event.matches) closeMenu();
  });

  // The native disclosure remains usable with JavaScript disabled.
  const photoPositions = new WeakMap();
  function closePhoto(viewer, returnToOpener = false) {
    const position = photoPositions.get(viewer);
    const returnScroll = position && Math.abs(scrollY - position.adjusted) < 2 ? position.original : scrollY;
    photoPositions.delete(viewer);
    viewer.open = false;
    if (returnToOpener) {
      viewer.querySelector('summary').focus({preventScroll:true});
      if (scrollY !== returnScroll) scrollTo({top:returnScroll,behavior:'instant'});
    }
  }
  document.addEventListener('keydown', event => {
    if (dialog?.open || event.defaultPrevented) return;
    const viewer = document.querySelector('.photo-viewer[open]');
    if (!viewer) return;
    if (event.key === 'Escape') {
      closePhoto(viewer, viewer.contains(document.activeElement));
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (!viewer.contains(document.activeElement) && document.activeElement !== document.body) return;
    const photos = Array.from(document.querySelectorAll('#experience .capture-photo'));
    if (photos.length < 2) return;
    // The hero shows the same route photo as the first gallery card.
    const current = Math.max(0, photos.indexOf(viewer));
    const step = event.key === 'ArrowLeft' ? -1 : 1;
    const next = photos[(current + step + photos.length) % photos.length];
    event.preventDefault();
    closePhoto(viewer);
    next.open = true;
    next.querySelector('summary').focus({preventScroll:true});
  });
  document.addEventListener('click', event => {
    const viewer = document.querySelector('.photo-viewer[open]');
    if (viewer && !viewer.contains(event.target)) closePhoto(viewer);
  });
  document.querySelectorAll('.photo-viewer').forEach(viewer => {
    viewer.querySelector('summary').addEventListener('click', event => {
      if (!viewer.open) return;
      event.preventDefault();
      closePhoto(viewer, true);
    });
    viewer.addEventListener('toggle', () => {
      if (!viewer.open) {
        photoPositions.delete(viewer);
        return;
      }
      viewer.querySelector('.photo-scroll').scrollTop = 0;
      const close = viewer.querySelector('.photo-close').getBoundingClientRect();
      const top = window.visualViewport?.offsetTop ?? 0;
      const bottom = top + (window.visualViewport?.height ?? innerHeight);
      const offset = close.bottom > bottom - 8 ? close.bottom - bottom + 8 : Math.min(0, close.top - top - 8);
      if (offset) {
        const original = scrollY;
        scrollBy({top:offset,behavior:'instant'});
        photoPositions.set(viewer, {original, adjusted:scrollY});
      }
    });
  });

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const feedback = new Map();
  function settle(element, event) {
    if (!event || event.detail === 0 || reducedMotion.matches) return;
    const existing = feedback.get(element);
    const opacity = existing ? getComputedStyle(element).opacity : .86;
    existing?.cancel();
    const animation = element.animate([{opacity}, {opacity:1}], {duration:180,easing:'cubic-bezier(.23,1,.32,1)'});
    feedback.set(element, animation);
    animation.onfinish = () => feedback.delete(element);
  }
  const atlas = $('route-atlas');
  if (atlas && window.ElsepinGlass) {
    try {
      window.ElsepinGlass.create(atlas, {
        background: 'city-map.svg',
        rimWidth: 23,
        bend: 4,
        dispersion: 0.24,
        zoom: 1
      });
    } catch {
      // The photo uses its CSS background if the optional lens cannot start.
    }
  }
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) {
      feedback.forEach(animation => animation.cancel());
      feedback.clear();
    }
  });

  // One live studio moves into the native dialog, preserving state and IDs.
  const catalog = window.ELSEPIN_CATALOG;
  const catalogReady = catalog?.themes?.length && catalog?.icons?.length;
  if (catalogReady && typeof dialog?.showModal === 'function') {
    const studio = $('studio-body'), slot = $('studio-slot');
    const content = dialog.querySelector('.dialog-scroll');
    const close = $('close-preview');
    let previewTrigger, previousScroll = 0, dialogAnimation;
    document.querySelectorAll('[data-open-preview]').forEach(trigger => {
      trigger.addEventListener('click', event => {
        if (dialog.open || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        previousScroll = scrollY;
        try { dialog.showModal(); }
        catch { return; }
        // The anchor keeps its inline fallback until the modal actually opens.
        event.preventDefault();
        previewTrigger = trigger;
        slot.style.minHeight = slot.offsetHeight + 'px';
        document.body.classList.add('preview-open');
        $('dialog-body').append(studio);
        content.scrollTop = 0;
        close.focus({preventScroll:true});
        if (!reducedMotion.matches && event.detail !== 0) {
          dialogAnimation = dialog.animate([{opacity:.92},{opacity:1}], {duration:140,easing:'ease-out'});
        }
      });
      trigger.setAttribute('aria-haspopup', 'dialog');
      trigger.hidden = false;
    });
    close.addEventListener('click', () => dialog.close());
    document.querySelector('.dialog-close-bottom').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => {
      dialogAnimation?.cancel(); slot.append(studio); slot.style.minHeight = '';
      document.body.classList.remove('preview-open');
      scrollTo({top:previousScroll,behavior:'instant'});
      (previewTrigger?.getClientRects().length ? previewTrigger : menu)?.focus({preventScroll:true});
    });
    reducedMotion.addEventListener('change', () => { if (reducedMotion.matches) dialogAnimation?.cancel(); });
  }

  const phone = $('phone');
  if (!phone) return;
  if (!catalogReady) {
    const status = $('studio-status');
    status.hidden = false;
    status.textContent = 'The preview could not load. Refresh to try again.';
    return;
  }
  const deviceDark = matchMedia('(prefers-color-scheme: dark)');
  const savedIcon = window.ElsepinSiteIcon?.get();
  let selectedTheme = catalog.defaults.theme;
  let selectedIcon = catalog.icons.some(icon => icon.id === savedIcon) ? savedIcon : catalog.defaults.icon;
  const places = {
    waterfront: {name:'Waterfront',distance:'0.9 mi',path:'M64 186h152v-67h25'},
    gardens: {name:'Garden Gate',distance:'0.5 mi',path:'M64 186h26V62h27'},
    riverside: {name:'Riverside',distance:'1.2 mi',path:'M64 186h26v49h188v25'}
  };
  function selectPlace(id) {
    const place = places[id];
    $('tray-title').textContent = place.name;
    $('route-distance').textContent = place.distance;
    $('preview-route').setAttribute('d', place.path);
    document.querySelectorAll('[data-place]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.place === id));
    });
  }
  const announce = message => { $('preview-announcement').textContent = message; };

  // Displace the actual backdrop at the curved rim, leaving DOM text and icons sharp.
  const optics = new Map();
  const reducedTransparency = matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)');
  const svgNS = 'http://www.w3.org/2000/svg';

  function refreshStudioOptics() {
    if (reducedTransparency.matches) return;
    for (const panel of document.querySelectorAll('#phone .studio-material')) {
      const width = panel.offsetWidth, height = panel.offsetHeight;
      if (!width || !height) continue;
      const radius = Math.min(parseFloat(getComputedStyle(panel).borderTopLeftRadius), width / 2, height / 2);
      const key = [width, height, radius].join('/');
      let lens = optics.get(panel);
      if (lens?.key === key) continue;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      const field = ctx.createImageData(width, height);
      const rim = Math.min(10, radius, height / 4);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const dx = x + 0.5 - width / 2, dy = y + 0.5 - height / 2;
          const qx = Math.abs(dx) - width / 2 + radius, qy = Math.abs(dy) - height / 2 + radius;
          const cx = Math.max(qx, 0), cy = Math.max(qy, 0), length = Math.hypot(cx, cy);
          const depth = radius - length - Math.min(Math.max(qx, qy), 0);
          const t = Math.max(0, Math.min(1, depth / rim));
          const bend = 1 - Math.sqrt(1 - (1 - t) ** 2);
          const nx = length ? cx / length : Number(qx > qy), ny = length ? cy / length : Number(qy >= qx);
          const i = (y * width + x) * 4;
          field.data[i] = 128 - 127 * bend * Math.sign(dx) * nx;
          field.data[i + 1] = 128 - 127 * bend * Math.sign(dy) * ny;
          field.data[i + 3] = 255;
        }
      }
      ctx.putImageData(field, 0, 0);
      if (!lens) {
        const filter = document.createElementNS(svgNS, 'filter');
        filter.id = 'studio-lens-' + optics.size;
        filter.setAttribute('color-interpolation-filters', 'sRGB');
        for (const [name, value] of Object.entries({x:'0%', y:'0%', width:'100%', height:'100%'})) filter.setAttribute(name, value);
        const map = document.createElementNS(svgNS, 'feImage');
        map.setAttribute('result', 'field');
        map.setAttribute('preserveAspectRatio', 'none');
        const bend = document.createElementNS(svgNS, 'feDisplacementMap');
        for (const [name, value] of Object.entries({in:'SourceGraphic', in2:'field', xChannelSelector:'R', yChannelSelector:'G'})) bend.setAttribute(name, value);
        filter.append(map, bend);
        $('studio-optics').append(filter);
        panel.style.setProperty('--studio-lens', 'url(#' + filter.id + ')');
        panel.dataset.optics = '';
        lens = {map, bend};
        optics.set(panel, lens);
      }
      lens.map.setAttribute('href', canvas.toDataURL('image/png'));
      lens.bend.setAttribute('scale', String(rim * 3.4));
      lens.key = key;
    }
  }
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(refreshStudioOptics);
    document.querySelectorAll('#phone .studio-material').forEach(panel => observer.observe(panel));
  }
  reducedTransparency.addEventListener('change', refreshStudioOptics);

  function paint(event) {
    const theme = catalog.themes.find(item => item.id === selectedTheme);
    const mode = theme.mode === 'system' ? (deviceDark.matches ? 'dark' : 'light') : theme.mode;
    const palette = theme[mode];
    Object.entries(palette).forEach(([key, value]) => phone.style.setProperty('--' + key, value));
    phone.style.setProperty('--road', `color-mix(in srgb, ${palette.muted} 20%, ${palette.surface})`);
    phone.style.setProperty('--park', mode === 'dark' ? '#294640' : '#bed7be');
    phone.style.setProperty('--water', mode === 'dark' ? '#27495e' : '#9bcbdb');
    phone.style.colorScheme = mode;
    phone.dataset.appearance = mode;
    $('preview-stage').style.setProperty('--theme-glow', palette.accent);
    $('theme-name').textContent = theme.title;
    $('settings-theme').textContent = theme.title;
    refreshStudioOptics();
    document.querySelectorAll('[data-theme]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.theme === selectedTheme));
    });
    if (event) announce(theme.title + ' theme selected.');
    settle(phone, event);
  }
  function chooseIcon(id, event) {
    selectedIcon = id;
    const icon = catalog.icons.find(item => item.id === id);
    const iconPath = id === catalog.defaults.icon ? 'assets/prism.png' : `assets/${id}.png`;
    for (const target of ['preview-icon', 'phone-icon']) $(target).src = iconPath;
    $('icon-name').textContent = icon.title;
    $('selected-icon-label').textContent = icon.title;
    document.querySelectorAll('[data-icon]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.icon === id));
    });
    if (event) {
      window.ElsepinSiteIcon?.set(id);
      announce(icon.title + ' icon selected.');
    }
    settle($('preview-icon'), event);
  }
  window.addEventListener('elsepin:site-icon', event => {
    if (event.detail !== selectedIcon && catalog.icons.some(icon => icon.id === event.detail)) {
      chooseIcon(event.detail);
    }
  });
  function showCollection(collection) {
    for (const button of document.querySelectorAll('#phone [data-collection]')) {
      button.setAttribute('aria-pressed', String(button.dataset.collection === collection));
    }
    for (const row of document.querySelectorAll('#phone [data-item]')) {
      row.hidden = collection === 'favorites' ? !row.hasAttribute('data-favorite') : row.dataset.item !== collection;
    }
  }
  for (const button of document.querySelectorAll('#phone [data-collection]')) {
    button.disabled = false;
    button.addEventListener('click', () => showCollection(button.dataset.collection));
  }
  function chooseScreen(screen, event) {
    document.querySelectorAll('.phone-screen').forEach(panel => { panel.hidden = panel.id !== 'screen-' + screen; });
    document.querySelectorAll('.phone-tabs button').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.screen === screen)));
    $('phone').dataset.screen = screen;
    refreshStudioOptics();
    if (event) announce(screen[0].toUpperCase() + screen.slice(1) + ' illustration.');
    settle($('screen-' + screen), event);
  }
  catalog.themes.forEach(theme => {
    const button = document.createElement('button');
    button.type = 'button'; button.dataset.theme = theme.id;
    button.setAttribute('aria-label',theme.title); button.setAttribute('aria-pressed',String(theme.id === selectedTheme));
    const chips = document.createElement('span'); chips.className = 'theme-chips'; chips.setAttribute('aria-hidden','true');
    const palette = theme[theme.mode === 'dark' ? 'dark' : 'light'];
    for (const key of ['accent','surface','text']) { const chip = document.createElement('i'); chip.style.background = palette[key]; chips.append(chip); }
    button.append(chips,document.createTextNode(theme.title));
    button.addEventListener('click', event => { selectedTheme = theme.id; paint(event); });
    $('themes').append(button);
  });
  catalog.icons.forEach(icon => {
    const button = document.createElement('button');
    button.type = 'button'; button.dataset.icon = icon.id; button.title = icon.title;
    button.setAttribute('aria-label',icon.title); button.setAttribute('aria-pressed',String(icon.id === selectedIcon));
    const img = document.createElement('img'); img.src = `assets/${icon.id}.png`; img.alt = ''; img.width = 64; img.height = 64; img.loading = 'lazy';
    button.append(img); button.addEventListener('click', event => chooseIcon(icon.id,event)); $('icons').append(button);
  });
  deviceDark.addEventListener('change', () => paint());
  document.querySelectorAll('.phone-tabs button').forEach(button => {
    button.disabled = false; button.addEventListener('click', event => chooseScreen(button.dataset.screen,event));
  });
  document.querySelectorAll('[data-place]').forEach(button => {
    button.disabled = false;
    button.addEventListener('click', () => { selectPlace(button.dataset.place); announce($('tray-title').textContent + ' selected in the illustration.'); });
  });
  $('reset-preview').disabled = false;
  $('reset-preview').addEventListener('click', event => {
    feedback.forEach(animation => animation.cancel()); feedback.clear();
    selectedTheme = catalog.defaults.theme;
    showCollection('favorites');
    selectPlace('waterfront');
    chooseIcon(catalog.defaults.icon, event);
    chooseScreen('map');
    paint(event);
    announce('Preview reset to app defaults.');
  });
  chooseIcon(selectedIcon); selectPlace('waterfront'); paint();
  document.body.dataset.previewReady = 'true';
})();
