// ───────────────────────── parameters, presets, controls ─────────────────────────
const ROCKS = {
  umber:     { name: 'Umber', a: [0.26, 0.19, 0.14], b: [0.44, 0.34, 0.25] },
  basalt:    { name: 'Basalt', a: [0.13, 0.13, 0.135], b: [0.27, 0.26, 0.25] },
  limestone: { name: 'Limestone', a: [0.3, 0.28, 0.24], b: [0.46, 0.43, 0.37] },
  sandstone: { name: 'Sandstone', a: [0.33, 0.2, 0.12], b: [0.5, 0.34, 0.21] },
  slate:     { name: 'Slate', a: [0.16, 0.19, 0.23], b: [0.3, 0.34, 0.38] },
  obsidian:  { name: 'Obsidian', a: [0.05, 0.05, 0.06], b: [0.13, 0.12, 0.14] },
};
const WATER_TINTS = {
  teal:    { name: 'Glacial teal', c: [0.22, 0.74, 0.72] },
  emerald: { name: 'Emerald', c: [0.2, 0.7, 0.42] },
  deep:    { name: 'Deep blue', c: [0.14, 0.42, 0.8] },
  clear:   { name: 'Spring clear', c: [0.72, 0.9, 0.9] },
  black:   { name: 'Black water', c: [0.2, 0.26, 0.3] },
};
const QUALITY = {
  low:    { name: 'Low', meshRes: 96, shadow: 1024, bounces: 2, dispersion: false, layers: 1, shaftSteps: 12, dpr: 1 },
  medium: { name: 'Medium', meshRes: 128, shadow: 2048, bounces: 3, dispersion: false, layers: 2, shaftSteps: 18, dpr: 1.25 },
  high:   { name: 'High', meshRes: 144, shadow: 2048, bounces: 4, dispersion: true, layers: 2, shaftSteps: 24, dpr: 1.5 },
  ultra:  { name: 'Ultra', meshRes: 192, shadow: 4096, bounces: 6, dispersion: true, layers: 2, shaftSteps: 40, dpr: 2 },
};

const DEFAULTS = {
  seed: 2187, quality: 'high', orbit: true, animate: true, dynamic: true,
  radius: 13, height: 0.62, elong: 1.15, roughness: 0.6, wallScale: 2.2, stalactites: 0.5, floorRelief: 0.35, pool: 0.42, poolDepth: 0.7, shoreH: 0.45, boulders: 1, rock: 'umber', wetness: 0.35,
  species: 'quartz', species2: 'smoky', mix: 0.22, size: 1.4, slender: 1, sharp: 1, irregular: 1, absorb: 1, hue: 0, veils: 1, milk: 1, striation: 1,
  hero: 3.2, clusters: 12, spread: 38, druse: 10, ceiling: 8, giants: 0, scatter: 140, maxCrystals: 3500,
  ior: 1.55, dispersion: 0.014, bevel: 1, irid: 0.35, glow: 0,
  waveH: 0.4, waveScale: 1, flow: 1, clarity: 1.6, waterTint: 'teal', drips: 1, caustics: 0.8,
  lightAz: 55, lightEl: 52, lightInt: 7, kelvin: 4300, beam: 54, opening: 1.6, shafts: 1, ambient: 0.13, fog: 0.009,
  fov: 42, exposure: 1, bloom: 0.5, vignette: 0.45, grain: 0.035, chroma: 0.012, saturation: 1.05, grade: 0.6, contrast: 1.08, fxaa: true, letterbox: false, scale: 1,
};

const PRESETS = {
  quartz:     { name: 'Quartz Grotto', p: {} },
  amethyst:   { name: 'Amethyst Geode', p: { seed: 4410, radius: 9.5, height: 0.72, species: 'amethyst', species2: 'quartz', mix: 0.15, size: 1.05, hero: 2.2, clusters: 16, druse: 30, ceiling: 14, scatter: 220, rock: 'basalt', kelvin: 6200, lightInt: 6.5, waterTint: 'deep', glow: 0.25, pool: 0.36, maxCrystals: 5000 } },
  naica:      { name: 'Naica Giants', p: { seed: 913, radius: 16, height: 0.56, species: 'selenite', species2: 'none', size: 2, hero: 0, giants: 16, clusters: 6, druse: 4, ceiling: 2, scatter: 60, rock: 'sandstone', kelvin: 3200, lightInt: 9, waterTint: 'clear', pool: 0.3, poolDepth: 0.35, fog: 0.03, shafts: 1.4, stalactites: 0.2 } },
  fluorite:   { name: 'Fluorite Vault', p: { seed: 77, species: 'fluorite', species2: 'calcite', mix: 0.2, size: 1.2, hero: 2.4, clusters: 16, druse: 18, rock: 'slate', kelvin: 7200, glow: 0.15, waterTint: 'emerald' } },
  aqua:       { name: 'Aquamarine Pool', p: { seed: 3051, species: 'aquamarine', species2: 'quartz', mix: 0.2, hero: 2.8, pool: 0.55, poolDepth: 1.1, clarity: 2.6, caustics: 1, rock: 'limestone', kelvin: 5600, lightEl: 64 } },
  ember:      { name: 'Citrine Ember', p: { seed: 1208, species: 'citrine', species2: 'smoky', mix: 0.35, kelvin: 2700, lightInt: 5, glow: 0.6, rock: 'basalt', ambient: 0.07, waterTint: 'black' } },
  tourmaline: { name: 'Tourmaline Garden', p: { seed: 642, species: 'tourmaline', species2: 'quartz', mix: 0.3, size: 1.6, hero: 2.6, clusters: 18, spread: 26, rock: 'limestone', kelvin: 5200 } },
  diamond:    { name: 'Diamond Rift', p: { seed: 5, species: 'diamond', species2: 'none', size: 1.0, hero: 2.2, clusters: 14, dispersion: 0.06, irid: 0.2, rock: 'obsidian', kelvin: 6500, lightInt: 9, waterTint: 'deep' } },
  gold:       { name: 'Gold Lode', p: { seed: 1849, species: 'gold', species2: 'quartz', mix: 0.5, size: 1.2, hero: 2.6, clusters: 16, druse: 16, rock: 'basalt', kelvin: 3800, lightInt: 8 } },
  pyrite:     { name: 'Pyrite Vault', p: { seed: 262, species: 'pyrite', species2: 'calcite', mix: 0.2, size: 1.3, hero: 2.4, clusters: 16, druse: 14, rock: 'slate', kelvin: 5200 } },
  corundum:   { name: 'Ruby and Sapphire', p: { seed: 3712, species: 'ruby', species2: 'sapphire', mix: 0.5, size: 1.1, hero: 2.2, clusters: 18, druse: 16, rock: 'limestone', kelvin: 5600, lightInt: 8 } },
  malachite:  { name: 'Malachite Hollow', p: { seed: 808, species: 'malachite', species2: 'copper', mix: 0.3, size: 1.3, hero: 2.4, clusters: 16, druse: 14, spread: 55, rock: 'sandstone', kelvin: 4800, waterTint: 'emerald' } },
  opal:       { name: 'Opal Night', p: { seed: 1999, species: 'opal', species2: 'obsidian', mix: 0.4, size: 1.2, hero: 2.2, clusters: 16, druse: 12, spread: 55, rock: 'obsidian', kelvin: 6800, lightInt: 8, irid: 0.8, waterTint: 'deep' } },
};

const optsOf = (o, extra) => [...(extra || []), ...Object.keys(o).map((k) => ({ v: k, label: o[k].name }))];
const R = (k, label, min, max, step, unit, regen) => ({ t: 'range', k, label, min, max, step, unit: unit || '', regen: !!regen });
const ICON = {
  scene: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7z"/>',
  cave: '<path d="M3 20c0-9 3.5-15 9-15s9 6 9 15"/><path d="M8 20c0-4 1.5-7 4-7s4 3 4 7"/><path d="M2 20h20"/>',
  crystals: '<path d="M9 3h6l3 5-6 13L6 8z"/><path d="M6 8h12"/><path d="M12 21l-2-13 2-5 2 5z"/>',
  formations: '<path d="M7 21l-3-9 3-4 3 4z"/><path d="M14 21l-3-12 3-6 3 6z"/><path d="M19 21l-1.5-5 1.5-3 1.5 3z"/><path d="M2 21h20"/>',
  optics: '<path d="M12 4l8 15H4z"/><path d="M2 13l6.5-1.2"/><path d="M14.5 11.5L22 12"/><path d="M15.3 13.3L22 16"/>',
  water: '<path d="M12 3s6 6.3 6 11a6 6 0 01-12 0c0-4.7 6-11 6-11z"/><path d="M9.5 14.5a2.5 2.5 0 002.5 2.5"/>',
  light: '<circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  camera: '<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
};
const SECTIONS = [
  { id: 'scene', title: 'Scene', note: 'Pick a starting cave, then reseed or tune it in the other tabs.', items: [
    { t: 'presets' }, { t: 'seed' },
    { t: 'select', k: 'quality', label: 'Quality', opts: optsOf(QUALITY), regen: true },
    { t: 'switch', k: 'dynamic', label: 'Dynamic resolution', hint: 'Lowers render scale when the frame rate drops' },
    { t: 'switch', k: 'orbit', label: 'Auto orbit' },
    { t: 'switch', k: 'animate', label: 'Animate water and dust' },
  ] },
  { id: 'cave', title: 'Cave', note: 'The chamber is rebuilt when you release a slider.', items: [
    R('radius', 'Chamber radius', 8, 20, 0.5, ' m', 1), R('height', 'Ceiling height', 0.42, 0.9, 0.01, '×', 1), R('elong', 'Elongation', 0.8, 1.6, 0.01, '×', 1),
    R('roughness', 'Wall roughness', 0, 1.2, 0.01, '', 1), R('wallScale', 'Wall feature scale', 1, 5, 0.1, '', 1), R('stalactites', 'Stalactites', 0, 1.2, 0.01, '', 1),
    R('floorRelief', 'Floor relief', 0, 1, 0.01, '', 1), R('boulders', 'Boulders and scree', 0, 2.5, 0.05, '×', 1),
    { t: 'select', k: 'rock', label: 'Rock', opts: optsOf(ROCKS) }, R('wetness', 'Wetness', 0, 1, 0.01),
  ] },
  { id: 'crystals', title: 'Crystals', note: 'Species sets the habit: face count, termination and colour zoning.', items: [
    { t: 'select', k: 'species', label: 'Species', opts: optsOf(SPECIES), regen: true },
    { t: 'select', k: 'species2', label: 'Second species', opts: optsOf(SPECIES, [{ v: 'none', label: 'None' }]), regen: true },
    R('mix', 'Second species share', 0, 1, 0.01, '', 1), R('size', 'Crystal size', 0.4, 3.5, 0.05, ' m', 1), R('slender', 'Slenderness', 0.5, 2.5, 0.05, '×', 1),
    R('sharp', 'Tip sharpness', 0.6, 2, 0.05, '×', 1), R('irregular', 'Irregularity', 0, 2.5, 0.05, '×', 1),
    R('absorb', 'Colour density', 0, 4, 0.05, '×'), R('hue', 'Hue shift', -180, 180, 1, '°'),
    R('milk', 'Milky roots', 0, 3, 0.05, '×'), R('veils', 'Fracture veils', 0, 3, 0.05, '×'), R('striation', 'Growth striations', 0, 3, 0.05, '×'),
  ] },
  { id: 'formations', title: 'Formations', note: 'How crystals are arranged in the chamber.', items: [
    R('hero', 'Centre cluster', 0, 6, 0.1, ' m', 1), R('clusters', 'Floor clusters', 0, 40, 1, '', 1), R('spread', 'Cluster spread', 5, 75, 1, '°', 1),
    R('druse', 'Wall druse patches', 0, 50, 1, '', 1), R('ceiling', 'Ceiling clusters', 0, 40, 1, '', 1), R('giants', 'Giant beams', 0, 24, 1, '', 1),
    R('scatter', 'Scattered points', 0, 600, 10, '', 1), R('maxCrystals', 'Crystal budget', 500, 9000, 100, '', 1),
  ] },
  { id: 'optics', title: 'Optics', note: 'Each crystal is ray traced as a convex solid: refraction, internal reflection, dispersion.', items: [
    R('ior', 'Refractive index', 1.2, 2.6, 0.01), R('dispersion', 'Dispersion', 0, 0.12, 0.002), R('bevel', 'Edge highlights', 0, 3, 0.05, '×'),
    R('irid', 'Iridescence', 0, 2, 0.05), R('glow', 'Luminescence', 0, 2, 0.02),
  ] },
  { id: 'water', title: 'Water', note: 'Caustics are computed from the same waves and drip rings that shape the surface.', items: [
    R('pool', 'Pool size', 0.15, 0.7, 0.01, '', 1), R('poolDepth', 'Pool depth', 0.2, 2, 0.05, ' m', 1), R('shoreH', 'Shore height', 0.1, 1.5, 0.05, ' m', 1),
    { t: 'select', k: 'waterTint', label: 'Tint', opts: optsOf(WATER_TINTS) }, R('clarity', 'Clarity', 0.3, 6, 0.1, ' m'),
    R('waveH', 'Wave height', 0, 1.5, 0.01), R('waveScale', 'Wave scale', 0.4, 2.5, 0.05, '×'), R('flow', 'Speed', 0, 3, 0.05, '×'),
    R('drips', 'Ceiling drips', 0, 3, 0.05, '×'), R('caustics', 'Caustics', 0, 1, 0.01),
  ] },
  { id: 'light', title: 'Light', note: 'One shadowed beam enters through an opening in the roof.', items: [
    R('lightAz', 'Direction', 0, 360, 1, '°'), R('lightEl', 'Elevation', 12, 88, 1, '°'), R('lightInt', 'Intensity', 0, 20, 0.1),
    R('kelvin', 'Temperature', 1800, 12000, 100, ' K'), R('beam', 'Beam width', 20, 130, 1, '°'), R('opening', 'Opening size', 0.3, 4, 0.05, ' m'),
    R('shafts', 'Light shafts', 0, 3, 0.05), R('ambient', 'Ambient', 0, 0.5, 0.005), R('fog', 'Haze', 0, 0.08, 0.001),
  ] },
  { id: 'camera', title: 'Camera', note: 'Lens and grade. These never rebuild the cave.', items: [
    R('fov', 'Field of view', 18, 85, 1, '°'), R('exposure', 'Exposure', 0.2, 4, 0.02, '×'), R('bloom', 'Bloom', 0, 2, 0.02), R('grade', 'Teal and amber grade', 0, 1.5, 0.02),
    R('saturation', 'Saturation', 0, 1.6, 0.01), R('contrast', 'Contrast', 0.8, 1.4, 0.01), R('vignette', 'Vignette', 0, 1, 0.01), R('chroma', 'Lens fringing', 0, 0.06, 0.001), R('grain', 'Film grain', 0, 0.15, 0.005),
    R('scale', 'Render scale', 0.4, 1, 0.05, '×'),
    { t: 'switch', k: 'fxaa', label: 'Anti-aliasing' }, { t: 'switch', k: 'letterbox', label: 'Letterbox 2.39:1' },
  ] },
];
// keys that never invalidate shadows or the environment probe
const POST_KEYS = new Set(['fov', 'exposure', 'bloom', 'grade', 'saturation', 'contrast', 'vignette', 'chroma', 'grain', 'scale', 'fxaa', 'letterbox', 'orbit', 'animate', 'dynamic', 'shafts', 'waveH', 'waveScale', 'flow', 'drips', 'ior', 'dispersion', 'bevel', 'irid', 'absorb', 'hue', 'milk', 'veils', 'striation']);

function buildUI(P, hooks) {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
  const body = $('panel-body'), tabs = $('tabs'), sync = [];
  const fmt = (v, step) => { const d = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3; return Number(v).toFixed(d); };
  const changed = (k, regen) => hooks.change(k, regen);

  function range(it) {
    const row = el('div', 'field');
    const head = el('div', 'field-head');
    const lab = el('label', 'label', it.label); lab.htmlFor = 'c-' + it.k;
    const val = el('output', 'value');
    head.append(lab, val);
    const inp = el('input', 'slider'); inp.type = 'range'; inp.id = 'c-' + it.k; inp.min = it.min; inp.max = it.max; inp.step = it.step;
    const paint = () => { val.textContent = fmt(P[it.k], it.step) + it.unit; inp.style.setProperty('--p', ((P[it.k] - it.min) / (it.max - it.min)) * 100 + '%'); };
    inp.addEventListener('input', () => { P[it.k] = parseFloat(inp.value); paint(); if (!it.regen) changed(it.k, false); });
    inp.addEventListener('change', () => { if (it.regen) changed(it.k, true); });
    sync.push(() => { inp.value = P[it.k]; paint(); });
    row.append(head, inp);
    return row;
  }
  function toggle(it) {
    const row = el('div', 'field field-row');
    const text = el('div', 'field-text');
    const lab = el('label', 'label', it.label); lab.htmlFor = 'c-' + it.k;
    text.append(lab);
    if (it.hint) text.append(el('p', 'hint', it.hint));
    const b = el('button', 'switch'); b.type = 'button'; b.id = 'c-' + it.k; b.setAttribute('role', 'switch'); b.append(el('span', 'switch-thumb'));
    const paint = () => b.setAttribute('aria-checked', P[it.k] ? 'true' : 'false');
    b.addEventListener('click', () => { P[it.k] = !P[it.k]; paint(); changed(it.k, false); });
    sync.push(paint);
    row.append(text, b);
    return row;
  }
  const closers = [];
  const closeSelects = () => closers.forEach((f) => f());
  function select(it) {
    const row = el('div', 'field field-row');
    const lab = el('label', 'label', it.label); lab.htmlFor = 'c-' + it.k;
    const wrap = el('div', 'select');
    const btn = el('button', 'select-trigger'); btn.type = 'button'; btn.id = 'c-' + it.k; btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
    const txt = el('span'), chev = el('span', 'chev', '<svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5"/></svg>');
    btn.append(txt, chev);
    // the list lives on <body> so the panel's scroll area cannot clip it
    const list = el('div', 'select-list'); list.setAttribute('role', 'listbox'); list.hidden = true;
    document.body.append(list);
    const close = () => { list.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    closers.push(close);
    const open = () => {
      closeSelects();
      const r = btn.getBoundingClientRect(), need = Math.min(284, it.opts.length * 30 + 10);
      const below = window.innerHeight - r.bottom - 12, above = r.top - 12, up = below < Math.min(need, 150) && above > below;
      const h = Math.max(60, Math.min(need, up ? above : below));
      list.style.left = r.left + 'px'; list.style.width = r.width + 'px'; list.style.maxHeight = h + 'px';
      list.style.top = (up ? r.top - 4 - h : r.bottom + 4) + 'px';
      list.hidden = false; btn.setAttribute('aria-expanded', 'true');
      (list.querySelector('[aria-selected="true"]') || list.firstChild).focus();
    };
    const paint = () => {
      const o = it.opts.find((x) => x.v === P[it.k]) || it.opts[0];
      txt.textContent = o.label;
      list.querySelectorAll('.select-item').forEach((n) => n.setAttribute('aria-selected', n.dataset.v === P[it.k] ? 'true' : 'false'));
    };
    for (const o of it.opts) {
      const item = el('button', 'select-item', '<span>' + o.label + '</span><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>');
      item.type = 'button'; item.dataset.v = o.v; item.setAttribute('role', 'option');
      item.addEventListener('click', () => { P[it.k] = o.v; paint(); close(); btn.focus(); changed(it.k, !!it.regen); });
      list.append(item);
    }
    btn.addEventListener('click', () => (list.hidden ? open() : close()));
    const keys = (e) => {
      if (e.key === 'Escape' && !list.hidden) { close(); btn.focus(); }
      if (e.key === 'Tab') close();
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !list.hidden) {
        e.preventDefault();
        const items = [...list.children], i = items.indexOf(document.activeElement);
        items[clamp(i + (e.key === 'ArrowDown' ? 1 : -1), 0, items.length - 1)].focus();
      }
    };
    wrap.addEventListener('keydown', keys); list.addEventListener('keydown', keys);
    document.addEventListener('pointerdown', (e) => { if (!wrap.contains(e.target) && !list.contains(e.target)) close(); });
    sync.push(paint);
    wrap.append(btn);
    row.append(lab, wrap);
    return row;
  }
  function presets() {
    const grid = el('div', 'presets');
    for (const id of Object.keys(PRESETS)) {
      const b = el('button', 'preset', '<span class="preset-name">' + PRESETS[id].name + '</span><span class="preset-sub">' + SPECIES[(PRESETS[id].p.species || DEFAULTS.species)].name + '</span>');
      b.type = 'button'; b.dataset.id = id;
      b.addEventListener('click', () => hooks.preset(id));
      grid.append(b);
    }
    sync.push(() => grid.querySelectorAll('.preset').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === P.preset ? 'true' : 'false')));
    return grid;
  }
  function seed() {
    const row = el('div', 'field field-row');
    const lab = el('label', 'label', 'Seed'); lab.htmlFor = 'c-seed';
    const grp = el('div', 'seed');
    const inp = el('input', 'input'); inp.id = 'c-seed'; inp.type = 'text'; inp.inputMode = 'numeric'; inp.autocomplete = 'off'; inp.spellcheck = false;
    const dice = el('button', 'btn btn-icon', '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1"/><circle cx="15" cy="15" r="1"/><circle cx="15" cy="9" r="1"/><circle cx="9" cy="15" r="1"/></svg>');
    dice.type = 'button'; dice.title = 'New random seed'; dice.setAttribute('aria-label', 'New random seed');
    inp.addEventListener('change', () => { const n = parseInt(inp.value.replace(/\D/g, ''), 10); P.seed = Number.isFinite(n) ? n % 1000000 : 1; inp.value = P.seed; changed('seed', true); });
    dice.addEventListener('click', () => hooks.reseed());
    sync.push(() => { inp.value = P.seed; });
    grp.append(inp, dice);
    row.append(lab, grp);
    return row;
  }

  const panes = {};
  SECTIONS.forEach((sec) => {
    const tab = el('button', 'tab', '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[sec.id] + '</svg><span>' + sec.title + '</span>');
    tab.type = 'button'; tab.setAttribute('role', 'tab'); tab.id = 'tab-' + sec.id; tab.title = sec.title;
    tab.addEventListener('click', () => show(sec.id));
    tabs.append(tab);
    const pane = el('div', 'pane'); pane.setAttribute('role', 'tabpanel'); pane.setAttribute('aria-labelledby', tab.id); pane.hidden = true;
    for (const it of sec.items) pane.append(it.t === 'range' ? range(it) : it.t === 'switch' ? toggle(it) : it.t === 'select' ? select(it) : it.t === 'presets' ? presets() : seed());
    body.append(pane);
    panes[sec.id] = { tab, pane, sec };
  });
  function show(id) {
    closeSelects();
    for (const k in panes) { const on = k === id; panes[k].pane.hidden = !on; panes[k].tab.setAttribute('aria-selected', on ? 'true' : 'false'); }
    $('sec-title').textContent = panes[id].sec.title; $('sec-note').textContent = panes[id].sec.note;
    body.scrollTop = 0;
  }
  body.addEventListener('scroll', closeSelects);
  window.addEventListener('resize', closeSelects);
  show('scene');
  const refresh = () => sync.forEach((f) => f());
  refresh();
  return { refresh, show };
}
