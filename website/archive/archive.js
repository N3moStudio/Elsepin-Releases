'use strict';
(() => {
  const byId = id => document.getElementById(id);
  const viewer = byId('archive-viewer');
  const image = byId('viewer-image');
  const title = byId('archive-title');
  const summary = byId('archive-summary');
  const grid = byId('photo-grid');
  const builds = new Map();
  let displayedBuild;
  let currentPhoto = -1;

  const keyFor = build => build.slug || String(build.number);
  const titleFor = build => build.label || 'Build ' + build.number;

  function pageURL(build, photo) {
    const url = new URL(location.href);
    url.search = '';
    url.hash = '';
    if (build) url.searchParams.set('build', keyFor(build));
    if (photo !== undefined) url.searchParams.set('photo', photo + 1);
    return url;
  }

  function makeElement(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function screenshotCount(build) {
    const count = build.photos.length;
    return count + (count === 1 ? ' screenshot' : ' screenshots');
  }

  function thumbnail(photo) {
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = '';
    img.src = 'media/' + photo.id + '-thumb.webp';
    return img;
  }

  function coverPhotos(build) {
    if (build.slug) return build.photos.slice(0, 3);
    const groups = [
      ['map', 'home map glass', 'redesign 02 map', 'demo map idle light', 'pins repeat final'],
      ['library flat pins', 'library', 'redesign 03 library', 'demo library light', 'route planner after path restore'],
      ['active route', 'moving route close', 'planner', 'prepared route', 'redesign 05 appearance']
    ];
    const named = new Map();
    for (const photo of build.photos) {
      const name = photo.name.toLowerCase();
      if (!named.has(name)) named.set(name, photo);
    }
    const chosen = [];
    for (const names of groups) {
      const match = names.find(name => named.has(name));
      if (match) chosen.push(named.get(match));
    }
    for (const photo of named.values()) {
      if (chosen.length === 3) break;
      if (!chosen.includes(photo)) chosen.push(photo);
    }
    return chosen;
  }

  function buildIndex() {

    for (const build of builds.values()) {
      const link = document.createElement('a');
      link.href = pageURL(build);
      const name = titleFor(build);
      byId('build-picker').add(new Option(name, keyFor(build)));
      if (!build.photos.length) {
        link.textContent = name;
        byId('build-links').append(link);
        continue;
      }
      link.className = 'build-card';
      const cover = makeElement('span', undefined, 'cover-strip');
      cover.append(...coverPhotos(build).map(thumbnail));
      const label = makeElement('span', undefined, 'build-description');
      label.append(makeElement('strong', name), makeElement('small', screenshotCount(build)));
      link.append(cover, label);
      if (build.title && build.title !== name) link.append(makeElement('span', build.title, 'build-note'));
      byId('build-cards').append(link);
    }
    byId('picker-label').hidden = builds.size === 0;
  }

  function showBuild(build) {
    grid.replaceChildren();
    for (const [index, photo] of build.photos.entries()) {
      const link = makeElement('a', undefined, 'archive-photo');
      link.href = pageURL(build, index);
      link.dataset.index = index;
      const frame = makeElement('span', undefined, 'photo-frame');
      frame.append(thumbnail(photo));
      link.append(frame, makeElement('span', photo.name, 'photo-name'));
      grid.append(link);
    }
    const release = byId('release-meta');
    release.replaceChildren();
    if (build.version) release.append(makeElement('span', 'Version ' + build.version));
    if (build.release) release.append(makeElement('span', build.release));
    if (build.url) {
      const link = makeElement('a', 'View release');
      link.href = build.url;
      release.append(link);
    }
    const notes = build.notes?.length ? build.notes : ['No changelog was recovered for this build.'];
    byId('release-notes').replaceChildren(...notes.map(note => makeElement('li', note)));
    byId('changelog').open = !build.photos.length;
  }

  function showPhoto(index) {
    currentPhoto = index;
    const build = displayedBuild;
    const photo = build.photos[index];
    image.src = 'media/' + photo.id + '.webp';
    image.alt = photo.name;
    byId('viewer-count').textContent = titleFor(build) + ' · ' + (index + 1) + ' of ' + build.photos.length;
    byId('viewer-caption').textContent = photo.revision ? photo.name + ' · ' + photo.revision : photo.name;
    byId('previous-photo').disabled = byId('next-photo').disabled = build.photos.length === 1;
    if (!viewer.open) viewer.showModal();
  }

  function route() {
    const params = new URLSearchParams(location.search);
    const requested = params.get('build');
    const build = builds.get(requested);
    if (build !== displayedBuild && build) showBuild(build);
    displayedBuild = build;
    byId('build-picker').value = build ? keyFor(build) : '';
    byId('all-builds').hidden = !requested;
    byId('build-index').hidden = Boolean(requested);
    byId('other-builds').hidden = Boolean(requested) || !byId('build-links').children.length;
    byId('gallery').hidden = !build?.photos.length;
    byId('release-info').hidden = !build;
    if (build) {
      title.textContent = titleFor(build);
      const detail = build.title === title.textContent ? '' : build.title;
      const count = build.photos.length ? screenshotCount(build) : 'No screenshots have been recovered for this build.';
      summary.textContent = [detail, count].filter(Boolean).join(' · ');
    } else if (requested) {
      title.textContent = 'Build unavailable';
      summary.textContent = 'This build does not appear in the recovered records.';
    } else {
      title.textContent = 'Build archive';
      summary.textContent = builds.size + ' archive entries · ' + byId('build-cards').children.length + ' with screenshots';
    }
    document.title = title.textContent + ' — Elsepin';
    const photo = Number(params.get('photo')) - 1;
    if (build && Number.isInteger(photo) && build.photos[photo]) {
      showPhoto(photo);
    } else {
      if (viewer.open) viewer.close();
      currentPhoto = -1;
    }
  }

  function closeViewer() {
    if (history.state?.archivePhoto) history.back();
    else {
      history.replaceState(null, '', pageURL(displayedBuild));
      route();
    }
  }

  function movePhoto(offset) {
    const count = displayedBuild.photos.length;
    const index = (currentPhoto + offset + count) % count;
    history.replaceState(history.state, '', pageURL(displayedBuild, index));
    showPhoto(index);
  }

  byId('build-picker').addEventListener('change', event => {
    location.assign(pageURL(builds.get(event.target.value)));
  });
  grid.addEventListener('click', event => {
    const link = event.target.closest('.archive-photo');
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.pushState({archivePhoto:true}, '', link.href);
    showPhoto(Number(link.dataset.index));
  });
  byId('close-viewer').addEventListener('click', closeViewer);
  byId('previous-photo').addEventListener('click', () => movePhoto(-1));
  byId('next-photo').addEventListener('click', () => movePhoto(1));
  viewer.addEventListener('cancel', event => {
    event.preventDefault();
    closeViewer();
  });
  viewer.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    movePhoto(event.key === 'ArrowLeft' ? -1 : 1);
  });
  let touchStart;
  const stage = viewer.querySelector('.viewer-stage');
  stage.addEventListener('touchstart', event => {
    touchStart = event.touches.length === 1 ? event.touches[0] : null;
  }, {passive:true});
  stage.addEventListener('touchcancel', () => { touchStart = null; });
  stage.addEventListener('touchend', event => {
    if (!touchStart || event.touches.length) return;
    const dx = event.changedTouches[0].clientX - touchStart.clientX;
    const dy = event.changedTouches[0].clientY - touchStart.clientY;
    touchStart = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) movePhoto(dx < 0 ? 1 : -1);
  }, {passive:true});

  async function start() {
    try {
      const response = await fetch('catalog.json');
      if (!response.ok) throw new Error('Catalog unavailable');
      const catalog = await response.json();
      for (const preview of catalog.previews || []) builds.set(keyFor(preview), preview);
      for (const build of catalog.builds.sort((a, b) => b.number - a.number)) builds.set(keyFor(build), build);
      buildIndex();
      window.addEventListener('popstate', route);
      route();
    } catch {
      summary.textContent = 'The archive could not load. Reload the page to try again.';
    }
  }
  start();
})();
