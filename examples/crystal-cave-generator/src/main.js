// ───────────────────────── app ─────────────────────────
(async function main() {
  const $ = (id) => document.getElementById(id);
  const canvas = $('view');
  const P = { ...DEFAULTS, preset: 'quartz' };
  const applySpeciesOptics = () => { const s = SPECIES[P.species]; P.ior = s.ior; P.dispersion = s.disp; };
  const applyPreset = (id) => {
    const keep = { quality: P.quality, dynamic: P.dynamic, orbit: P.orbit, animate: P.animate, fxaa: P.fxaa, letterbox: P.letterbox, scale: P.scale };
    Object.assign(P, DEFAULTS, keep, { preset: id });
    P.species = PRESETS[id].p.species || DEFAULTS.species;
    applySpeciesOptics();
    Object.assign(P, PRESETS[id].p);
  };
  try { const h = location.hash.slice(1); if (PRESETS[h]) applyPreset(h); } catch (e) { /* no hash access */ }
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) P.orbit = false;

  const showError = (msg) => { $('error-text').textContent = msg; $('error').hidden = false; console.error(msg); };
  const renderer = new Renderer(canvas, showError);
  try {
    await renderer.init();
  } catch (e) {
    $('busy').hidden = true;
    if (e.message === 'nogpu' || e.message === 'noadapter') { $('fallback').hidden = false; document.body.classList.add('no-gpu'); }
    else showError(e.message);
    return;
  }

  let gen = null, dirty = 4, dyn = 1, time = 0, regenTimer = 0;
  const busy = (on) => { $('busy').hidden = !on; };
  const setSubtitle = () => { $('subtitle').textContent = PRESETS[P.preset].name + ' · seed ' + P.seed; };

  // ---- camera: orbit around a target, kept inside the chamber ----
  const cam = { az: 3.5, el: 0.13, dist: 9, t: [0, 1.4, 0] }, goal = { az: 3.5, el: 0.13, dist: 9, t: [0, 1.4, 0] };
  let lastInput = -1e9;
  function resetCam(snap) {
    goal.az = 3.5; goal.el = P.hero > 0 ? 0.13 : 0.2;
    goal.dist = P.hero > 0 ? clamp(3.6 + P.hero * 1.25, 4.5, P.radius * 0.72) : P.radius * 0.7;
    goal.t = [0, P.hero > 0 ? 0.55 + P.hero * 0.32 : P.radius * P.height * 0.28, 0];
    if (snap) { cam.az = goal.az; cam.el = goal.el; cam.dist = goal.dist; cam.t = [...goal.t]; }
    dirty = 4;
  }
  function camBasis() {
    const ce = Math.cos(cam.el), dir = [ce * Math.sin(cam.az), Math.sin(cam.el), ce * Math.cos(cam.az)];
    let pos = v3.madd(cam.t, dir, cam.dist);
    if (gen) {
      const c = gen.cave, rel = v3.sub(pos, c.C), l = v3.len(rel), d = v3.mul(rel, 1 / l);
      const lim = c.radius(d[0], d[1], d[2]) * 0.86;
      if (l > lim) pos = v3.madd(c.C, d, lim);
      pos[1] = Math.max(pos[1], 0.14, c.floorY(pos[0], pos[2]) + 0.22);
    }
    const f = v3.norm(v3.sub(cam.t, pos)), r = v3.norm(v3.cross(f, [0, 1, 0])), u = v3.cross(r, f);
    return { pos, f, r, u, tanY: Math.tan(rad(P.fov) * 0.5) };
  }
  const ptrs = new Map();
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); lastInput = performance.now(); });
  const drop = (e) => { ptrs.delete(e.pointerId); };
  canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    lastInput = performance.now();
    if (ptrs.size === 2) {
      const o = [...ptrs.entries()].find(([id]) => id !== e.pointerId)[1];
      const d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      if (d0 > 1) goal.dist = clamp((goal.dist * d0) / d1, 1.5, P.radius);
    } else if (e.buttons & 2 || e.shiftKey) {
      const b = camBasis(), s = cam.dist * 0.0016;
      goal.t = v3.add(goal.t, v3.add(v3.mul(b.r, -dx * s), v3.mul(b.u, dy * s)));
      goal.t[1] = clamp(goal.t[1], 0.2, P.radius * P.height * 0.7);
      const h = Math.hypot(goal.t[0], goal.t[2]), m = P.radius * 0.5;
      if (h > m) { goal.t[0] *= m / h; goal.t[2] *= m / h; }
    } else {
      goal.az -= dx * 0.005;
      goal.el = clamp(goal.el + dy * 0.004, -0.25, 1.35);
    }
    p.x = e.clientX; p.y = e.clientY;
  });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); goal.dist = clamp(goal.dist * Math.exp(e.deltaY * 0.0012), 1.5, P.radius); lastInput = performance.now(); }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---- world ----
  // Generation runs in a worker; the current cave keeps rendering until the new one arrives.
  // Results are applied in order and never dropped, because a later crystal-only result relies on the rock sent before it.
  const localCache = {};
  let worker = null, inflight = null, queued = false;
  const snapshot = () => ({ ...P, meshRes: QUALITY[P.quality].meshRes });
  function applyWorld(g, snap) {
    renderer.setShadowSize(QUALITY[snap.quality].shadow);
    renderer.setGeometry(g);
    gen = { cave: buildCave(snap), lights: g.lights, stats: g.stats };
    $('s-crystals').textContent = g.stats.crystals.toLocaleString('en-US');
    $('s-tris').textContent = (g.stats.tris / 1000).toFixed(0) + 'k';
    dirty = 4;
    window.__ready = true;
  }
  function regenSync() {
    const snap = snapshot();
    try { applyWorld(generate(snap, localCache), snap); } catch (e) { localCache.key = null; showError('Generation failed: ' + e.message); }
    busy(false);
  }
  function regen() {
    if (!worker) { regenSync(); return; }
    if (inflight) { queued = true; return; }
    inflight = snapshot();
    worker.postMessage({ id: 0, P: inflight });
  }
  try {
    worker = new Worker(URL.createObjectURL(new Blob([GEN_SRC, WORKER_MAIN], { type: 'text/javascript' })));
    worker.onmessage = (e) => {
      const snap = inflight;
      inflight = null;
      if (e.data.error) showError('Generation failed: ' + e.data.error);
      else { try { applyWorld(e.data.g, snap); } catch (err) { showError('Generation failed: ' + err.message); } }
      if (queued) { queued = false; regen(); } else busy(false);
    };
    worker.onerror = () => { worker = null; inflight = null; queued = false; regenSync(); };   // no worker here: build on the main thread instead
  } catch (e) { worker = null; }
  function scheduleRegen() { busy(true); clearTimeout(regenTimer); regenTimer = setTimeout(regen, 60); }

  const ui = buildUI(P, {
    change(k, needsRegen) {
      if (k === 'species') { applySpeciesOptics(); ui.refresh(); }
      if (k === 'seed') setSubtitle();
      if (k === 'letterbox') layout();
      if (needsRegen) scheduleRegen();
      else { dirty = 4; if (!POST_KEYS.has(k)) renderer.staticDirty = true; }
    },
    preset(id) {
      applyPreset(id); ui.refresh(); setSubtitle(); resetCam(false); scheduleRegen();
      try { history.replaceState(null, '', '#' + id); } catch (e) { /* sandboxed */ }
    },
    reseed() { P.seed = 1 + Math.floor(Math.random() * 99998); ui.refresh(); setSubtitle(); scheduleRegen(); },
  });
  setSubtitle();

  // ---- screenshot: re-render the current frame at full canvas resolution, read it back, save a PNG ----
  let saver = null, shooting = false, noteTimer = 0;
  const note = (msg) => { $('note').textContent = msg; $('note').hidden = false; clearTimeout(noteTimer); noteTimer = setTimeout(() => { $('note').hidden = true; }, 3200); };
  async function screenshot() {
    if (!gen || shooting || !saver) return;
    shooting = true; $('btn-shot').disabled = true;
    try {
      renderer.resize(canvas.width, canvas.height);
      const img = await renderer.capture(P, camBasis(), gen, time, QUALITY[P.quality]);
      const bar = P.letterbox ? Math.max(0, Math.round((img.h - img.w / 2.39) / 2)) : 0;   // crop the letterbox bars
      const c2 = document.createElement('canvas');
      c2.width = img.w; c2.height = img.h - 2 * bar;
      c2.getContext('2d').putImageData(new ImageData(img.data, img.w, img.h), 0, -bar);
      const blob = await new Promise((res) => c2.toBlob(res, 'image/png'));
      if (!blob) throw new Error('encode');
      await saver('crystal-cave-' + P.preset + '-' + P.seed + '.png', blob);
      note('Screenshot saved · ' + c2.width + '×' + c2.height);
    } catch (e) {
      const code = e && e.code;
      if (code === 'rate_limited') note('Wait a moment, then take the screenshot again.');
      else if (code === 'host_unavailable') note('This app cannot save files. Open the page in a browser to save a screenshot.');
      else if (code === 'unavailable' || code === 'not_granted' || code === 'capability_disabled' || code === 'capability_removed') { $('btn-shot').hidden = true; $('hint-shot').hidden = true; saver = null; note('Saving files is not available in this view.'); }
      else if (code !== 'declined') note('The screenshot could not be saved.');
    }
    shooting = false; $('btn-shot').disabled = false; dirty = 4;
  }
  const enableShots = (fn) => { saver = fn; $('btn-shot').hidden = false; $('hint-shot').hidden = false; };
  (async () => {
    for (let i = 0; i < 30 && !window.claude; i++) await new Promise((r) => setTimeout(r, 100));
    if (window.claude && typeof window.claude.use === 'function') {
      const d = await window.claude.use('downloads').catch(() => null);
      if (d) enableShots((filename, data) => d.save({ filename, data }));
    } else {
      // standalone copy of the page: a plain download link works
      enableShots(async (filename, blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
    }
  })();
  $('btn-shot').addEventListener('click', screenshot);

  // ---- chrome ----
  const togglePanels = () => { document.body.classList.toggle('ui-hidden'); layout(); };
  $('btn-reset').addEventListener('click', () => resetCam(false));
  $('btn-hide').addEventListener('click', togglePanels);
  $('btn-show').addEventListener('click', togglePanels);
  $('btn-collapse').addEventListener('click', () => { const c = $('panel').classList.toggle('collapsed'); $('btn-collapse').setAttribute('aria-expanded', c ? 'false' : 'true'); });
  $('btn-full').addEventListener('click', () => { try { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); } catch (e) { /* refused */ } });
  $('error-close').addEventListener('click', () => { $('error').hidden = true; });
  window.addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('input, .select, .select-list')) return;
    if (e.key === 'h' || e.key === 'H') togglePanels();
    else if (e.key === 'r' || e.key === 'R') { P.seed = 1 + Math.floor(Math.random() * 99998); ui.refresh(); setSubtitle(); scheduleRegen(); }
    else if (e.key === 'p' || e.key === 'P') screenshot();
    else if (e.key === ' ') { e.preventDefault(); P.animate = !P.animate; ui.refresh(); dirty = 4; }
  });

  function layout() {
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    const bar = P.letterbox ? Math.max(0, (ch - cw / 2.39) / 2) : 0;
    document.documentElement.style.setProperty('--bar', bar + 'px');
    dirty = 4;
  }
  window.addEventListener('resize', layout);
  layout();

  // ---- frame loop ----
  let last = performance.now(), acc = 0, frames = 0, slow = 0, fast = 0, hold = 0, backoff = 2;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (!gen || window.__pause) return;
    const idle = now - lastInput > 2500 && ptrs.size === 0;
    if (P.orbit && idle) goal.az += dt * 0.045;
    const k = 1 - Math.exp(-dt * 8);
    const before = cam.az + cam.el + cam.dist + cam.t[0] + cam.t[1] + cam.t[2];
    cam.az = lerp(cam.az, goal.az, k); cam.el = lerp(cam.el, goal.el, k); cam.dist = lerp(cam.dist, goal.dist, k); cam.t = v3.mix(cam.t, goal.t, k);
    const moving = Math.abs(cam.az + cam.el + cam.dist + cam.t[0] + cam.t[1] + cam.t[2] - before) > 1e-5;
    if (P.animate) time += dt;
    if (!(P.animate || moving || dirty > 0)) return;
    if (dirty > 0) dirty--;

    const q = QUALITY[P.quality];
    const dpr = Math.min(window.devicePixelRatio || 1, q.dpr);
    const cw = Math.max(2, Math.round(canvas.clientWidth * dpr)), ch = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const s = P.scale * (P.dynamic ? dyn : 1);
    renderer.resize(Math.round(cw * s), Math.round(ch * s));
    renderer.render(P, camBasis(), gen, time, q);

    // stats + dynamic resolution
    acc += dt; frames++;
    if (acc >= 0.5) {
      const ms = (acc / frames) * 1000;
      $('s-fps').textContent = Math.round(1000 / ms);
      $('s-res').textContent = renderer.w + '×' + renderer.h;
      if (P.dynamic && (P.animate || moving)) {
        if (hold > 0) hold--;
        if (ms > 25) { slow++; fast = 0; } else if (ms < 18.5) { fast++; slow = 0; } else { slow = 0; fast = 0; }
        if (slow >= 2 && dyn > 0.5) { dyn = Math.max(0.5, dyn - 0.1); slow = 0; hold = backoff; backoff = Math.min(backoff * 2, 64); }
        else if (fast >= 4 && dyn < 1 && hold === 0) { dyn = Math.min(1, dyn + 0.1); fast = 0; }
      }
      acc = 0; frames = 0;
    }
  }
  window.__cave = { P, ui, renderer, cam, goal, regen, regenSync, scheduleRegen, resetCam, setDirty: () => { dirty = 4; renderer.staticDirty = true; }, get gen() { return gen; }, get usesWorker() { return !!worker; }, camBasis, shot(t) { const q = QUALITY[P.quality]; renderer.resize(canvas.width, canvas.height); renderer.render(P, camBasis(), gen, t || 0, q); } };
  resetCam(true);
  regen();
  requestAnimationFrame(frame);
})();
