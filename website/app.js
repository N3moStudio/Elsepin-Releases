'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const menu = document.querySelector('.nav-toggle');
  const navigation = $('navigation');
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
    if (event.key === 'Escape' && menu?.getAttribute('aria-expanded') === 'true') closeMenu(true);
  });
  document.addEventListener('pointerdown', () => document.documentElement.classList.remove('keyboard-input'), {passive:true});
  matchMedia('(min-width: 761px)').addEventListener('change', event => {
    if (event.matches) closeMenu();
  });

  // The native disclosure remains usable with JavaScript disabled.
  function closePhoto(viewer, restoreFocus) {
    viewer.open = false;
    if (restoreFocus) viewer.querySelector('summary').focus({preventScroll:true});
  }
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const viewer = document.querySelector('.photo-viewer[open]');
    if (viewer) closePhoto(viewer, viewer.contains(document.activeElement));
  });
  document.addEventListener('click', event => {
    const viewer = document.querySelector('.photo-viewer[open]');
    if (viewer && !viewer.contains(event.target)) closePhoto(viewer, false);
  });
  document.querySelectorAll('.photo-viewer').forEach(viewer => {
    viewer.addEventListener('toggle', () => {
      if (viewer.open) viewer.querySelector('.photo-scroll').scrollTop = 0;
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
    window.ElsepinGlass.create(atlas, {
      background: 'city-map.svg',
      rimWidth: 23,
      bend: 4,
      dispersion: 0.24,
      zoom: 1
    });
  }
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) {
      feedback.forEach(animation => animation.cancel());
      feedback.clear();
    }
  });

  // One live studio moves into the native dialog, preserving state and IDs.
  const dialog = $('preview-dialog');
  let previewTrigger, previousScroll = 0, dialogAnimation;
  if (dialog) {
    const studio = $('studio-body'), slot = $('studio-slot');
    document.querySelectorAll('[data-open-preview]').forEach(button => button.addEventListener('click', event => {
      if (dialog.open) return;
      previewTrigger = button; previousScroll = scrollY; closeMenu();
      slot.style.minHeight = slot.offsetHeight + 'px';
      $('dialog-body').append(studio);
      document.body.classList.add('preview-open');
      dialog.showModal(); dialog.scrollTop = 0;
      $('close-preview').focus({preventScroll:true});
      if (!reducedMotion.matches && event.detail !== 0) {
        dialogAnimation = dialog.animate([{opacity:0,transform:'translateY(10px) scale(.97)'},{opacity:1,transform:'none'}], {duration:250,easing:'cubic-bezier(.23,1,.32,1)'});
      }
    }));
    $('close-preview').addEventListener('click', () => dialog.close());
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

  if (!$('phone')) return;
  const catalog = window.ELSEPIN_CATALOG;
  if (!catalog?.themes?.length || !catalog?.icons?.length) {
    $('mode-help').textContent = 'The appearance preview could not load. Reload to try again; the guide and links still work.';
    $('mode-help').setAttribute('role','status');
    return;
  }
  const deviceDark = matchMedia('(prefers-color-scheme: dark)');
  let selectedTheme = catalog.defaults.theme;
  let selectedIcon = catalog.defaults.icon;
  let demoActive = false;
  const places = {
    waterfront: {name:'Waterfront',x:241,y:119,path:'M64 186h152v-67h25'},
    gardens: {name:'Garden Gate',x:117,y:62,path:'M64 186h26V62h27'},
    riverside: {name:'Riverside',x:278,y:260,path:'M64 186h26v49h188v25'}
  };
  function selectPlace(id) {
    const place = places[id];
    $('tray-title').textContent = place.name;
    $('preview-route').setAttribute('d',place.path);
    $('phone').style.setProperty('--demo-x',(place.x - 64) + 'px');
    $('phone').style.setProperty('--demo-y',(place.y - 186) + 'px');
    document.querySelectorAll('[data-place]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.place === id)));
    demoActive = false; paintDemo();
  }
  const announce = message => { $('preview-announcement').textContent = message; };

  // Displace the actual backdrop at the curved rim, leaving DOM text and icons sharp.
  const optics = new Map();
  const reducedTransparency = matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)');
  const svgNS = 'http://www.w3.org/2000/svg';

  function refreshStudioOptics() {
    if (!$('phone').classList.contains('glass') || reducedTransparency.matches) return;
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
    const deviceMode = $('mode').value === 'system' ? (deviceDark.matches ? 'dark' : 'light') : $('mode').value;
    const mode = theme.mode === 'system' ? deviceMode : theme.mode;
    const palette = theme[mode];
    Object.entries(palette).forEach(([key,value]) => $('phone').style.setProperty('--'+key,value));
    $('phone').style.setProperty('--road', `color-mix(in srgb, ${palette.muted} 25%, ${palette.surface})`);
    $('phone').style.setProperty('--park', mode === 'dark' ? '#294640' : '#b8d6ba');
    $('phone').style.setProperty('--water', mode === 'dark' ? '#27495e' : '#8ccae2');
    $('phone').style.colorScheme = mode;
    $('phone').dataset.appearance = mode;
    $('phone').classList.toggle('glass', $('surface').value === 'glass');
    refreshStudioOptics();
    $('theme-name').textContent = theme.title;
    $('theme-detail').textContent = theme.detail;
    $('settings-theme').textContent = theme.title + ' · ' + ($('surface').value === 'glass' ? 'Glass' : 'Solid');
    $('mode').disabled = theme.mode !== 'system';
    $('mode-help').textContent = theme.mode === 'system'
      ? 'Glacier follows your device. This control previews a device setting; it does not change your browser’s appearance.'
      : `${theme.title} uses ${mode} appearance. Choose Glacier to preview your device’s light and dark settings.`;
    $('swatches').replaceChildren(...['accent','surface','text'].map(key => {
      const swatch = document.createElement('span'); swatch.style.background = palette[key]; return swatch;
    }));
    document.querySelectorAll('[data-theme]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.theme === selectedTheme)));
    if (event) announce(`${theme.title} theme, ${mode} appearance, ${$('surface').value} surfaces.`);
    settle($('phone'), event);
  }
  function chooseIcon(id, event) {
    selectedIcon = id;
    const icon = catalog.icons.find(item => item.id === id);
    for (const target of ['preview-icon','phone-icon']) $(target).src = `assets/${id}.png`;
    $('preview-icon').alt = icon.title + ', selected app icon';
    $('icon-name').textContent = icon.title;
    $('selected-icon-label').textContent = icon.title;
    document.querySelectorAll('[data-icon]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.icon === id)));
    if (event) announce(icon.title + ' icon selected.');
    settle($('preview-icon'), event);
  }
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
  function paintDemo() {
    $('phone').dataset.demoActive = String(demoActive);
    $('demo-status').textContent = demoActive ? 'Preview holding · no real location changed' : 'Pin selected · illustration only';
    $('demo-teleport').querySelector('span').textContent = demoActive ? 'Stop preview' : 'Preview teleport';
    $('demo-teleport').querySelector('use').setAttribute('href','symbols.svg#' + (demoActive ? 'stop' : 'play'));
    $('demo-teleport').setAttribute('aria-pressed', String(demoActive));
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
  $('surface').disabled = false;
  $('surface').addEventListener('change', event => paint(event));
  $('mode').addEventListener('change', event => paint(event));
  deviceDark.addEventListener('change', () => paint());
  document.querySelectorAll('.phone-tabs button').forEach(button => {
    button.disabled = false; button.addEventListener('click', event => chooseScreen(button.dataset.screen,event));
  });
  $('demo-teleport').disabled = false;
  document.querySelectorAll('[data-place]').forEach(button => {
    button.disabled = false;
    button.addEventListener('click', () => { selectPlace(button.dataset.place); announce($('tray-title').textContent + ' selected in the illustration.'); });
  });
  $('demo-teleport').addEventListener('click', () => { demoActive = !demoActive; paintDemo(); announce(demoActive ? 'Illustration only. Your location has not changed.' : 'Preview stopped.'); });
  $('reset-preview').disabled = false;
  $('reset-preview').addEventListener('click', event => {
    feedback.forEach(animation => animation.cancel()); feedback.clear();
    selectedTheme = catalog.defaults.theme; $('mode').value = 'system'; $('surface').value = catalog.defaults.material;
    showCollection('favorites'); selectPlace('waterfront'); chooseIcon(catalog.defaults.icon); chooseScreen('map'); paint(event);
    announce('Preview reset to Bloom, solid surfaces, Prism Jumpgate, and the Map screen. No real location changed.');
  });
  chooseIcon(selectedIcon); selectPlace('waterfront'); paint();
  document.body.dataset.previewReady = 'true';
})();
