/* Elsepin liquid glass. See ../LIQUID-GLASS.md for the browser API. */
(() => {
  'use strict';
  if (typeof window === 'undefined') return;

  const limit = 12;
  const defaults = { background: 'glow', rimWidth: 38, bend: 1.4, dispersion: .22, zoom: 1.06, highlight: .9 };
  const activeAreas = new WeakSet();
  const corners = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'];
  const modeAttr = 'data-elsepin-glass';
  const positionAttr = 'data-elsepin-glass-position';
  const lensAttr = 'data-elsepin-lens';
  let stylesheet;
  let instances = 0;

  const vertex = `#version 300 es
    void main() {
      // One triangle covers the viewport without a vertex buffer.
      vec2 xy = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      gl_Position = vec4(xy * 2.0 - 1.0, 0.0, 1.0);
    }`;

  const fragment = `#version 300 es
    precision highp float;
    uniform vec2 areaSize, bufferSize, lightPoint, imageSize;
    uniform sampler2D photo;
    uniform bool usePhoto;
    uniform float seconds, rimWidth, bend, dispersion, zoom, highlight;
    uniform int count;
    uniform vec4 boxes[${limit}], radiiX[${limit}], radiiY[${limit}];
    out vec4 pixel;

    // Each corner can have independent horizontal and vertical CSS radii.
    float ellipseDistance(vec2 p, vec2 radii) {
      vec2 unit = p / radii;
      float k = length(unit);
      return k * (k - 1.) / max(length(unit / radii), .0001);
    }
    float distanceToShape(vec2 p, vec2 halfSize, vec4 rx, vec4 ry) {
      vec2 topLeft = p + halfSize, bottomRight = halfSize - p;
      vec2 r = vec2(rx.x, ry.x);
      if (all(greaterThan(r, vec2(0.))) && all(lessThan(topLeft, r))) return ellipseDistance(topLeft - r, r);
      r = vec2(rx.y, ry.y);
      vec2 topRight = vec2(bottomRight.x, topLeft.y);
      if (all(greaterThan(r, vec2(0.))) && all(lessThan(topRight, r))) return ellipseDistance(topRight - r, r);
      r = vec2(rx.z, ry.z);
      if (all(greaterThan(r, vec2(0.))) && all(lessThan(bottomRight, r))) return ellipseDistance(bottomRight - r, r);
      r = vec2(rx.w, ry.w);
      vec2 bottomLeft = vec2(topLeft.x, bottomRight.y);
      if (all(greaterThan(r, vec2(0.))) && all(lessThan(bottomLeft, r))) return ellipseDistance(bottomLeft - r, r);
      vec2 q = abs(p) - halfSize;
      return length(max(q, vec2(0.))) + min(max(q.x, q.y), 0.);
    }

    vec3 backgroundAt(vec2 p) {
      if (usePhoto) {
        vec2 cover = imageSize * max(areaSize.x / imageSize.x, areaSize.y / imageSize.y);
        vec4 texel = texture(photo, (p - areaSize * .5) / cover + .5);
        return mix(vec3(.043, .082, .122), texel.rgb, texel.a);
      }
      vec2 uv = p / areaSize;
      float drift = seconds * .14;
      float coast = .52 + .19 * sin(uv.x * 5.2 + drift) + .11 * cos(uv.x * 2.3 - drift);
      float channel = (uv.y - coast) * (2.7 + uv.x);
      float sea = exp(-channel * channel * 3.4);
      float bank = exp(-abs(channel + .25) * 2.8);
      float dusk = exp(-dot(uv - vec2(.78, .18), uv - vec2(.78, .18)) * 6.5);
      return vec3(.042, .076, .116) + vec3(.024, .33, .34) * sea
        + vec3(.22, .25, .33) * bank + vec3(.28, .10, .27) * dusk;
    }

    vec3 lensAt(vec2 p, int i, float d) {
      vec2 center = boxes[i].xy, halfSize = boxes[i].zw;
      vec2 local = p - center;
      float rim = min(rimWidth, min(halfSize.x, halfSize.y));
      float t = clamp(-d / max(rim, .001), 0., 1.);
      float m = 1. - sqrt(max(0., 1. - (1. - t) * (1. - t)));
      float rounding = min(rim * .85, min(halfSize.x, halfSize.y));
      vec4 rx = max(radiiX[i], vec4(rounding)), ry = max(radiiY[i], vec4(rounding));
      vec2 dx = vec2(.6, 0.), dy = dx.yx;
      vec2 n = vec2(distanceToShape(local + dx, halfSize, rx, ry) - distanceToShape(local - dx, halfSize, rx, ry),
                    distanceToShape(local + dy, halfSize, rx, ry) - distanceToShape(local - dy, halfSize, rx, ry));
      n /= max(length(n), .0001);
      vec2 at = center + local / zoom;
      vec2 offset = -n * m * rim * bend;
      vec3 col = vec3(backgroundAt(at + offset * (1. - dispersion)).r,
                      backgroundAt(at + offset).g,
                      backgroundAt(at + offset * (1. + dispersion)).b);
      col -= max(col - .58, vec3(0.)) * .7;
      // Cap interior luminance for light labels even over a white photograph.
      float luminance = dot(pow(col, vec3(2.2)), vec3(.2126, .7152, .0722));
      col *= min(1., pow(.16 / max(luminance, .001), 1. / 2.2));
      vec2 ray = lightPoint - center;
      ray /= max(length(ray), .001);
      float facing = dot(n, ray);
      float glint = pow(max(facing, 0.), 5.) + .28 * pow(max(-facing, 0.), 5.);
      float depth = max(-d, 0.);
      float hairline = exp(-depth / 1.15), shoulder = exp(-depth / max(1., rim * .21));
      return col + (vec3(.09) + vec3(.80, .91, 1.) * highlight * glint) * hairline
                 + vec3(.12, .15, .17) * shoulder * highlight * glint;
    }
    void main() {
      vec2 p = vec2(gl_FragCoord.x, bufferSize.y - gl_FragCoord.y) * areaSize / bufferSize;
      float nearest = 1e8, shadow = 0.;
      int owner = -1;
      for (int i = 0; i < ${limit}; ++i) {
        if (i >= count) break;
        vec2 local = p - boxes[i].xy, halfSize = boxes[i].zw;
        if (any(greaterThan(abs(local), halfSize + vec2(45.)))) continue;
        float d = distanceToShape(local, halfSize, radiiX[i], radiiY[i]);
        if (d < nearest) { nearest = d; owner = i; }
        float under = distanceToShape(local - vec2(0., 7.), halfSize, radiiX[i], radiiY[i]);
        shadow = max(shadow, 1. - smoothstep(-9., 26., under));
      }
      vec3 col = backgroundAt(p) * (1. - shadow * .25);
      if (owner >= 0 && nearest < .5) {
        col = mix(col, lensAt(p, owner, nearest), 1. - smoothstep(-.5, .5, nearest));
      }
      pixel = vec4(col, 1.);
    }`;

  function makePipeline(gl) {
    const program = gl.createProgram();
    const shaders = [];
    let texture;
    try {
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type);
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      const uniforms = {};
      for (const name of ['areaSize', 'bufferSize', 'lightPoint', 'imageSize', 'usePhoto', 'seconds', 'rimWidth', 'bend', 'dispersion', 'zoom', 'highlight', 'count', 'photo', 'boxes[0]', 'radiiX[0]', 'radiiY[0]']) {
        uniforms[name] = gl.getUniformLocation(program, name);
      }
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      gl.uniform1i(uniforms.photo, 0);
      return { program, texture, uniforms };
    } catch (error) {
      gl.deleteTexture(texture || null);
      gl.deleteProgram(program);
      throw error;
    } finally {
      for (const shader of shaders) gl.deleteShader(shader);
    }
  }

  function useStyles() {
    if (++instances > 1) return;
    stylesheet = document.createElement('style');
    stylesheet.textContent = `
      [${modeAttr}] { isolation: isolate; }
      [${positionAttr}] { position: relative; }
      [${modeAttr}] > .elsepin-glass-backdrop, [${modeAttr}] > .elsepin-glass-canvas {
        position: absolute; inset: 0; z-index: -1; pointer-events: none; width: 100%; height: 100%; border-radius: inherit;
      }
      .elsepin-glass-backdrop { background: radial-gradient(ellipse at 72% 20%, #794770, transparent 58%), linear-gradient(155deg, #121e32 12%, #526a86 42%, #3c8084 52%, #213847 72%, #0b151f); }
      [${modeAttr}] [data-glass] { background: rgba(255,255,255,.08) !important; -webkit-backdrop-filter: blur(18px) saturate(1.6) !important; backdrop-filter: blur(18px) saturate(1.6) !important; box-shadow: inset 0 0 0 1px rgba(255,255,255,.27), 0 5px 18px rgba(0,0,0,.16); }
      [${modeAttr}="webgl"] [${lensAttr}] { background: transparent !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; box-shadow: none; }
      [${modeAttr}]:not([${modeAttr}="webgl"]) > .elsepin-glass-canvas, [${modeAttr}="webgl"] > .elsepin-glass-backdrop { visibility: hidden; }
      [${modeAttr}="opaque"] [data-glass] { background: #182735 !important; color: #f4f8fb; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
      @media (forced-colors: active) {
        [${modeAttr}] [data-glass] { background: Canvas !important; color: CanvasText; outline: 1px solid CanvasText; }
      }`;
    document.head.append(stylesheet);
  }

  function restoreAttr(element, name, previous) {
    if (previous === null) element.removeAttribute(name);
    else element.setAttribute(name, previous);
  }

  function radiiFor(element, rect, css) {
    const width = element.offsetWidth || rect.width, height = element.offsetHeight || rect.height;
    const x = [], y = [];
    const resolve = (token, length) => token.endsWith('%') ? parseFloat(token) * length / 100 : parseFloat(token) || 0;
    for (const corner of corners) {
      const [horizontal, vertical = horizontal] = css[corner].split(/\s+/);
      x.push(resolve(horizontal, width) * rect.width / width);
      y.push(resolve(vertical, height) * rect.height / height);
    }
    // CSS scales all radii together if any pair overlaps on an edge.
    const scale = Math.min(1, rect.width / (x[0] + x[1]), rect.width / (x[3] + x[2]),
      rect.height / (y[0] + y[3]), rect.height / (y[1] + y[2]));
    return [x.map(radius => radius * scale), y.map(radius => radius * scale)];
  }

  function create(target, initial = {}) {
    const area = typeof target === 'string' ? document.querySelector(target) : target;
    if (!(area instanceof HTMLElement)) throw new TypeError('Choose an HTML element for the glass area.');
    if (activeAreas.has(area)) throw new Error('This area already has a glass renderer.');
    activeAreas.add(area);
    const originalMode = area.getAttribute(modeAttr), originalPosition = area.getAttribute(positionAttr);
    if (getComputedStyle(area).position === 'static') area.setAttribute(positionAttr, '');
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const solid = matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)');
    const backdrop = document.createElement('div'), canvas = document.createElement('canvas');
    backdrop.className = 'elsepin-glass-backdrop';
    canvas.className = 'elsepin-glass-canvas';
    for (const layer of [backdrop, canvas]) layer.setAttribute('aria-hidden', 'true');
    const setMode = mode => { if (area.getAttribute(modeAttr) !== mode) area.setAttribute(modeAttr, mode); };
    useStyles();
    setMode(solid.matches ? 'opaque' : 'fallback');
    area.prepend(backdrop, canvas);

    const settings = { ...defaults };
    const listeners = new AbortController();
    const watch = (target, event, handler, capture = false) => target.addEventListener(event, handler, { signal: listeners.signal, passive: true, capture });
    const selected = new Map();
    let elements = [], animations = [], image = null, pendingImage = null, imageFailed = false;
    let gl, pipeline, tried = false, upload = false, visible = !window.IntersectionObserver;
    let frameId = 0, previous = '', dirty = true, removed = false, pointer = null;
    const started = performance.now();

    function cancel() {
      cancelAnimationFrame(frameId);
      frameId = 0;
    }
    function schedule() {
      if (removed || frameId || !visible || document.hidden || solid.matches || (tried && !pipeline) || imageFailed) return;
      frameId = requestAnimationFrame(frame);
    }
    function refresh() {
      if (removed) return;
      resize?.disconnect();
      resize?.observe(area);
      elements = Array.from(area.querySelectorAll('[data-glass]'));
      for (const element of elements) resize?.observe(element);
      dirty = true;
      trackMotion();
    }
    function trackMotion() {
      // Also covers transforms that change position without changing layout size.
      animations = (area.getAnimations?.({ subtree: true }) || []).filter(animation => {
        const effect = animation.effect;
        if (!(effect?.target instanceof Element) || !effect.getKeyframes) return false;
        const keys = effect.getKeyframes().flatMap(frame => Object.keys(frame));
        // A sibling's changing layout can displace a lens; a sibling's transform cannot.
        if (keys.some(key => /^(width|height|minWidth|minHeight|maxWidth|maxHeight|margin|padding|gap|rowGap|columnGap|flex|grid|fontSize|lineHeight|border.*Width|inset|top|bottom|left|right)/.test(key))) return true;
        return elements.some(element => effect.target.contains(element)) &&
          keys.some(key => /^(transform|translate|scale|rotate|offsetPath|offsetDistance|border.*Radius|visibility|opacity|--)/.test(key));
      });
      schedule();
    }
    function setBackground(value) {
      if (pendingImage) pendingImage.onload = pendingImage.onerror = null;
      pendingImage = image = null;
      imageFailed = false;
      backdrop.style.removeProperty('background');
      setMode(solid.matches ? 'opaque' : 'fallback');
      if (value === 'glow') return;
      let src;
      try { src = new URL(value, document.baseURI).href; }
      catch { imageFailed = true; return; }
      backdrop.style.background = `#0b151f url(${JSON.stringify(src)}) center / cover no-repeat`;
      const next = new Image();
      pendingImage = next;
      next.crossOrigin = 'anonymous';
      next.onload = () => {
        image = next;
        pendingImage = null;
        upload = dirty = true;
        schedule();
      };
      next.onerror = () => { pendingImage = null; imageFailed = true; };
      next.src = src;
    }
    function set(next = {}) {
      if (removed) return;
      for (const [name, min, max] of [['rimWidth', 0, 200], ['bend', 0, 8], ['dispersion', 0, 1], ['zoom', .25, 4], ['highlight', 0, 4]]) {
        if (Number.isFinite(next[name])) settings[name] = Math.min(max, Math.max(min, next[name]));
      }
      if (typeof next.background === 'string' && next.background && next.background !== settings.background) {
        setBackground(next.background);
        settings.background = next.background;
      }
      dirty = true;
      schedule();
    }
    function select(items) {
      for (const [element, value] of selected) {
        if (!items.includes(element)) { restoreAttr(element, lensAttr, value); selected.delete(element); }
      }
      for (const element of items) {
        if (!selected.has(element)) {
          selected.set(element, element.getAttribute(lensAttr));
          element.setAttribute(lensAttr, '');
        }
      }
    }
    function frame(now) {
      frameId = 0;
      if (removed || !visible || document.hidden || solid.matches || imageFailed) return;
      if (settings.background !== 'glow' && !image) return;
      if (!tried) {
        tried = true;
        try {
          gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
          if (gl) pipeline = makePipeline(gl);
        } catch { pipeline = null; }
      }
      if (!pipeline || gl.isContextLost()) return;
      if (upload && image) {
        upload = false;
        try {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
          imageFailed = gl.getError() !== gl.NO_ERROR;
        } catch { imageFailed = true; }
        if (imageFailed) { setMode('fallback'); return; }
      }
      const origin = canvas.getBoundingClientRect();
      if (!origin.width || !origin.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.max(1, Math.round(origin.width * dpr)), height = Math.max(1, Math.round(origin.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width; canvas.height = height;
        gl.viewport(0, 0, width, height);
        dirty = true;
      }
      const items = [], boxes = [], rx = [], ry = [];
      for (const element of elements) {
        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height || rect.right < origin.left || rect.left > origin.right || rect.bottom < origin.top || rect.top > origin.bottom) continue;
        const css = getComputedStyle(element);
        if (css.visibility !== 'visible' || css.opacity === '0' || element.checkVisibility?.({ checkOpacity: true }) === false) continue;
        const [x, y] = radiiFor(element, rect, css);
        items.push(element);
        boxes.push(rect.left - origin.left + rect.width / 2, rect.top - origin.top + rect.height / 2, rect.width / 2, rect.height / 2);
        rx.push(...x); ry.push(...y);
        if (items.length === limit) break;
      }
      select(items);
      const light = pointer && !still.matches ? [pointer[0] - origin.left, pointer[1] - origin.top] : [origin.width * .16, -origin.height * .24];
      const key = [origin.width, origin.height, boxes, rx, ry, light].join('|');
      const animate = settings.background === 'glow' && !still.matches;
      if (animate || dirty || key !== previous) {
        previous = key;
        dirty = false;
        const u = pipeline.uniforms;
        gl.uniform2f(u.areaSize, origin.width, origin.height);
        gl.uniform2f(u.bufferSize, width, height);
        gl.uniform2f(u.lightPoint, ...light);
        gl.uniform1f(u.seconds, still.matches ? 0 : (now - started) / 1000);
        gl.uniform1i(u.usePhoto, image ? 1 : 0);
        if (image) gl.uniform2f(u.imageSize, image.naturalWidth, image.naturalHeight);
        for (const name of ['rimWidth', 'bend', 'dispersion', 'zoom', 'highlight']) gl.uniform1f(u[name], settings[name]);
        gl.uniform1i(u.count, items.length);
        if (items.length) {
          gl.uniform4fv(u['boxes[0]'], boxes);
          gl.uniform4fv(u['radiiX[0]'], rx);
          gl.uniform4fv(u['radiiY[0]'], ry);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        setMode('webgl');
      }
      if (animate || animations.some(a => a.pending || a.playState === 'running')) schedule();
    }

    const resize = window.ResizeObserver ? new ResizeObserver(schedule) : null;
    const intersection = window.IntersectionObserver ? new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) trackMotion(); else cancel();
    }) : null;
    intersection?.observe(area);
    const mutations = new MutationObserver(records => {
      if (records.some(r => r.type === 'childList' || r.attributeName === 'data-glass')) refresh();
      else if (records.some(r => r.target !== canvas && r.target !== backdrop && ![modeAttr, lensAttr, positionAttr].includes(r.attributeName))) trackMotion();
    });
    mutations.observe(area, { childList: true, subtree: true, attributes: true });
    for (const event of ['transitionrun', 'transitionend', 'transitioncancel', 'animationstart', 'animationend', 'animationcancel']) watch(area, event, trackMotion);
    for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout', 'load']) watch(area, event, schedule, true);
    watch(area, 'pointermove', event => {
      if (still.matches || event.pointerType === 'touch') return;
      pointer = [event.clientX, event.clientY];
      schedule();
    });
    watch(area, 'pointerleave', () => { pointer = null; schedule(); });
    watch(window, 'resize', schedule);
    watch(window, 'scroll', schedule, true);
    if (document.fonts) watch(document.fonts, 'loadingdone', schedule);
    watch(document, 'visibilitychange', () => { if (document.hidden) cancel(); else trackMotion(); });
    watch(still, 'change', () => { dirty = true; pointer = null; schedule(); });
    watch(solid, 'change', () => {
      setMode(solid.matches ? 'opaque' : 'fallback');
      dirty = true;
      if (solid.matches) cancel(); else schedule();
    });
    // Context recovery requires preventDefault, so this listener is non-passive.
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      cancel();
      pipeline = null;
      setMode(solid.matches ? 'opaque' : 'fallback');
    }, { signal: listeners.signal });
    watch(canvas, 'webglcontextrestored', () => {
      tried = false;
      if (image) imageFailed = false;
      upload = dirty = true;
      schedule();
    });
    set(initial);
    refresh();
    return {
      set, refresh,
      destroy() {
        if (removed) return;
        removed = true;
        cancel();
        listeners.abort();
        mutations.disconnect(); resize?.disconnect(); intersection?.disconnect();
        if (pendingImage) pendingImage.onload = pendingImage.onerror = null;
        select([]);
        if (pipeline) { gl.deleteTexture(pipeline.texture); gl.deleteProgram(pipeline.program); }
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
        canvas.remove(); backdrop.remove();
        restoreAttr(area, modeAttr, originalMode);
        restoreAttr(area, positionAttr, originalPosition);
        activeAreas.delete(area);
        if (--instances === 0) stylesheet.remove();
      }
    };
  }
  window.ElsepinGlass = { create };
})();
