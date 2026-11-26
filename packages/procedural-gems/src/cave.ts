// The crystal cave: a whole chamber with a pool, boulders, thousands of crystals and one shaft of light.
// This entry is the original WebGPU generator and renderer with its control panel removed, so it can
// be dropped behind a page as a living background or shown as a demo.
//
// It is independent of the rest of the package: it does not use three.js and it needs WebGPU.
import { DEFAULTS, GEN_SRC, POST_KEYS, PRESETS, QUALITY, REGEN_KEYS, ROCKS, Renderer, SPECIES, WATER_TINTS, WORKER_MAIN, buildCave, clamp, generate, lerp, rad, v3 } from './cave/engine.js';

type Vec = [number, number, number];

export type CaveQuality = 'low' | 'medium' | 'high' | 'ultra';

/** Every knob of the cave. All optional when passed to {@link mountCave}; see {@link CAVE_DEFAULTS}. */
export interface CaveParams {
  seed: number;
  quality: CaveQuality;
  /** Slowly orbit when nobody is dragging. */
  orbit: boolean;
  /** Animate water and dust. */
  animate: boolean;
  /** Lower the render scale when frames run long. */
  dynamic: boolean;
  // chamber
  radius: number; height: number; elong: number; roughness: number; wallScale: number; stalactites: number; floorRelief: number; boulders: number;
  rock: string; wetness: number;
  // crystals
  species: string; species2: string; mix: number; size: number; slender: number; sharp: number; irregular: number;
  absorb: number; hue: number; veils: number; milk: number; striation: number;
  // formations
  hero: number; clusters: number; spread: number; druse: number; ceiling: number; giants: number; scatter: number; maxCrystals: number;
  // optics
  ior: number; dispersion: number; bevel: number; irid: number; glow: number;
  // water
  pool: number; poolDepth: number; shoreH: number; waveH: number; waveScale: number; flow: number; clarity: number; waterTint: string; drips: number; caustics: number;
  // light
  lightAz: number; lightEl: number; lightInt: number; kelvin: number; beam: number; opening: number; shafts: number; ambient: number; fog: number;
  // camera and grade
  fov: number; exposure: number; bloom: number; vignette: number; grain: number; chroma: number; saturation: number; grade: number; contrast: number; fxaa: boolean; scale: number;
}

export interface CaveStats { fps: number; width: number; height: number; crystals: number; triangles: number; buildMs: number }

export interface CaveOptions extends Partial<CaveParams> {
  /** Start from a built-in cave. Other options are applied on top. */
  preset?: string;
  /** Drag to orbit, scroll to zoom, right-drag to pan. Turn off for a background. Default true. */
  interactive?: boolean;
  /** Called once the first cave has grown and the first frame is on screen. */
  onReady?: () => void;
  /** Called while a new cave is growing (true) and when it arrives (false). */
  onBusy?: (busy: boolean) => void;
  /** Called about twice a second with frame statistics. */
  onStats?: (stats: CaveStats) => void;
  /** Called on renderer or generation errors. Defaults to console.error. */
  onError?: (message: string) => void;
}

/** Default value of every parameter. */
export const CAVE_DEFAULTS = DEFAULTS as unknown as CaveParams;
/** Built-in caves: `{ id: { name, p } }` where `p` overrides the defaults. */
export const CAVE_PRESETS = PRESETS as Record<string, { name: string; p: Partial<CaveParams> }>;
export const CAVE_SPECIES = Object.keys(SPECIES);
export const CAVE_ROCKS = Object.keys(ROCKS);
export const CAVE_WATER_TINTS = Object.keys(WATER_TINTS);

/** True when this browser exposes WebGPU. A device can still be refused; {@link mountCave} handles that. */
export function isCaveSupported(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

export interface CaveHandle {
  readonly canvas: HTMLCanvasElement;
  /** Current parameters (read only; change them with `set`). */
  readonly params: Readonly<CaveParams>;
  readonly preset: string;
  /** Change parameters. Shape parameters regrow the cave in a worker; the rest apply on the next frame. */
  set(patch: Partial<CaveParams>): void;
  /** Switch to a built-in cave. */
  setPreset(id: string): void;
  /** Grow a different cave from the same parameters. */
  reseed(seed?: number): void;
  resetCamera(): void;
  /** Render the current frame at full resolution and return it as a PNG. */
  screenshot(): Promise<Blob>;
  pause(): void;
  resume(): void;
  dispose(): void;
}

/**
 * Mount the cave in an element. Resolves to null when WebGPU is not available, so a static fallback
 * can stay in place.
 *
 * ```ts
 * const cave = await mountCave('#backdrop', { preset: 'amethyst', interactive: false });
 * ```
 */
export async function mountCave(target: HTMLElement | string, options: CaveOptions = {}): Promise<CaveHandle | null> {
  const el = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
  if (!el) throw new Error(`procedural-gems: mount target ${String(target)} was not found.`);
  if (!isCaveSupported()) return null;

  const { preset: presetOption, interactive = true, onReady, onBusy, onStats, onError, ...overrides } = options;
  const fail = onError ?? ((m: string) => console.error('procedural-gems/cave:', m));
  const P = { ...DEFAULTS } as unknown as CaveParams & Record<string, unknown>;
  let preset = 'quartz';
  const applyPreset = (id: string) => {
    const keep = { quality: P.quality, dynamic: P.dynamic, orbit: P.orbit, animate: P.animate, fxaa: P.fxaa, scale: P.scale };
    Object.assign(P, DEFAULTS, keep);
    preset = PRESETS[id] ? id : 'quartz';
    const p = PRESETS[preset].p, s = SPECIES[(p.species as string) ?? (DEFAULTS.species as string)];
    P.ior = s.ior; P.dispersion = s.disp;
    Object.assign(P, p);
  };
  if (presetOption) applyPreset(presetOption);
  Object.assign(P, overrides);
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still && overrides.orbit === undefined) P.orbit = false;

  // P is what was asked for; R is what is on screen. They differ only while a new cave is growing:
  // lighting, rock and camera wait for the crystals, so a preset change lands as one piece.
  const R = { ...P } as typeof P;
  let resetOnApply = false;

  const canvas = document.createElement('canvas');
  canvas.style.cssText = `display:block;width:100%;height:100%;${interactive ? 'touch-action:none;cursor:grab;' : 'pointer-events:none;'}`;
  canvas.setAttribute('aria-hidden', interactive ? 'false' : 'true');
  if (interactive) canvas.setAttribute('aria-label', 'Rendered crystal cave. Drag to orbit, scroll to zoom.');
  el.appendChild(canvas);

  const renderer = new Renderer(canvas, fail);
  try {
    await renderer.init();
  } catch (e) {
    canvas.remove();
    const m = e instanceof Error ? e.message : String(e);
    if (m !== 'nogpu' && m !== 'noadapter') fail(m);
    return null;
  }

  type World = { cave: ReturnType<typeof buildCave>; lights: unknown; stats: { crystals: number; tris: number; ms: number } };
  let gen: World | null = null, dirty = 4, dyn = 1, time = 0, regenTimer = 0, disposed = false, paused = false, onscreen = true, ready = false;
  const cleanup: (() => void)[] = [];
  const listen = (t: EventTarget, type: string, fn: (e: never) => void, o?: AddEventListenerOptions) => { t.addEventListener(type, fn as EventListener, o); cleanup.push(() => t.removeEventListener(type, fn as EventListener, o)); };

  // ---- camera: orbit around a target, kept inside the chamber ----
  const cam = { az: 3.5, el: 0.13, dist: 9, t: [0, 1.4, 0] as Vec }, goal = { az: 3.5, el: 0.13, dist: 9, t: [0, 1.4, 0] as Vec };
  let lastInput = -1e9;
  const resetCam = (snap: boolean) => {
    goal.az = 3.5; goal.el = R.hero > 0 ? 0.13 : 0.2;
    goal.dist = R.hero > 0 ? clamp(3.6 + R.hero * 1.25, 4.5, R.radius * 0.72) : R.radius * 0.7;
    goal.t = [0, R.hero > 0 ? 0.55 + R.hero * 0.32 : R.radius * R.height * 0.28, 0];
    if (snap) { cam.az = goal.az; cam.el = goal.el; cam.dist = goal.dist; cam.t = [...goal.t]; }
    dirty = 4;
  };
  const camBasis = () => {
    const ce = Math.cos(cam.el), dir: Vec = [ce * Math.sin(cam.az), Math.sin(cam.el), ce * Math.cos(cam.az)];
    let pos = v3.madd(cam.t, dir, cam.dist) as Vec;
    if (gen) {
      const c = gen.cave, rel = v3.sub(pos, c.C), l = v3.len(rel), d = v3.mul(rel, 1 / l);
      const lim = c.radius(d[0], d[1], d[2]) * 0.86;
      if (l > lim) pos = v3.madd(c.C, d, lim);
      pos[1] = Math.max(pos[1], 0.14, c.floorY(pos[0], pos[2]) + 0.22);
    }
    const f = v3.norm(v3.sub(cam.t, pos)), r = v3.norm(v3.cross(f, [0, 1, 0])), u = v3.cross(r, f);
    return { pos, f, r, u, tanY: Math.tan(rad(R.fov) * 0.5) };
  };
  const ptrs = new Map<number, { x: number; y: number }>();
  if (interactive) {
    listen(canvas, 'pointerdown', (e: PointerEvent) => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); lastInput = performance.now(); });
    const drop = (e: PointerEvent) => { ptrs.delete(e.pointerId); };
    listen(canvas, 'pointerup', drop); listen(canvas, 'pointercancel', drop);
    listen(canvas, 'pointermove', (e: PointerEvent) => {
      const p = ptrs.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      lastInput = performance.now();
      if (ptrs.size === 2) {
        const o = [...ptrs.entries()].find(([id]) => id !== e.pointerId)![1];
        const d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y);
        if (d0 > 1) goal.dist = clamp((goal.dist * d0) / d1, 1.5, R.radius);
      } else if (e.buttons & 2 || e.shiftKey) {
        const b = camBasis(), s = cam.dist * 0.0016;
        goal.t = v3.add(goal.t, v3.add(v3.mul(b.r, -dx * s), v3.mul(b.u, dy * s)));
        goal.t[1] = clamp(goal.t[1], 0.2, R.radius * R.height * 0.7);
        const h = Math.hypot(goal.t[0], goal.t[2]), m = R.radius * 0.5;
        if (h > m) { goal.t[0] *= m / h; goal.t[2] *= m / h; }
      } else {
        goal.az -= dx * 0.005;
        goal.el = clamp(goal.el + dy * 0.004, -0.25, 1.35);
      }
      p.x = e.clientX; p.y = e.clientY;
    });
    listen(canvas, 'wheel', (e: WheelEvent) => { e.preventDefault(); goal.dist = clamp(goal.dist * Math.exp(e.deltaY * 0.0012), 1.5, R.radius); lastInput = performance.now(); }, { passive: false });
    listen(canvas, 'contextmenu', (e: Event) => e.preventDefault());
  }

  // ---- world: grown in a worker; the current cave keeps rendering until the new one arrives ----
  // Results are applied in order and never dropped, because a crystal-only result relies on the rock sent before it.
  const localCache: { key?: string | null } = {};
  let worker: Worker | null = null, inflight: Record<string, unknown> | null = null, queued = false;
  const snapshot = () => ({ ...P, meshRes: QUALITY[P.quality].meshRes });
  const busy = (on: boolean) => onBusy?.(on);
  const applyWorld = (g: { lights: unknown; stats: World['stats'] }, snap: Record<string, unknown>) => {
    if (disposed) return;
    renderer.setShadowSize(QUALITY[snap.quality as string].shadow);
    renderer.setGeometry(g);
    gen = { cave: buildCave(snap), lights: g.lights, stats: g.stats };
    Object.assign(R, snap);
    // pick up look tweaks made while this cave was growing, unless a newer cave is already on its way
    const now = snapshot() as Record<string, unknown>;
    let newer = false;
    for (const k of REGEN_KEYS) if (now[k] !== snap[k]) newer = true;
    if (!newer) Object.assign(R, P);
    if (resetOnApply && !newer) { resetOnApply = false; resetCam(false); }
    dirty = 4;
  };
  const regenSync = () => {
    const snap = snapshot();
    try { applyWorld(generate(snap, localCache), snap); } catch (e) { localCache.key = null; fail('Generation failed: ' + (e as Error).message); }
    busy(false);
  };
  const regen = () => {
    if (disposed) return;
    if (!worker) { regenSync(); return; }
    if (inflight) { queued = true; return; }
    inflight = snapshot();
    worker.postMessage({ id: 0, P: inflight });
  };
  try {
    worker = new Worker(URL.createObjectURL(new Blob([GEN_SRC, WORKER_MAIN], { type: 'text/javascript' })));
    worker.onmessage = (e) => {
      const snap = inflight!;
      inflight = null;
      if (e.data.error) fail('Generation failed: ' + e.data.error);
      else { try { applyWorld(e.data.g, snap); } catch (err) { fail('Generation failed: ' + (err as Error).message); } }
      if (queued) { queued = false; regen(); } else busy(false);
    };
    // no worker here (strict content security policy, for example): build on the main thread instead
    worker.onerror = () => { worker = null; inflight = null; queued = false; regenSync(); };
  } catch {
    worker = null;
  }
  const scheduleRegen = () => { busy(true); clearTimeout(regenTimer); regenTimer = window.setTimeout(regen, 60); };

  if (typeof IntersectionObserver === 'function') {
    const io = new IntersectionObserver((entries) => { onscreen = entries[entries.length - 1].isIntersecting; dirty = 4; });
    io.observe(canvas);
    cleanup.push(() => io.disconnect());
  }
  listen(window, 'resize', () => { dirty = 4; });

  // ---- frame loop ----
  let last = performance.now(), acc = 0, frames = 0, slow = 0, fast = 0, hold = 0, backoff = 2, raf = 0;
  const frame = (now: number) => {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (!gen || paused || !onscreen || document.hidden) return;
    const idle = now - lastInput > 2500 && ptrs.size === 0;
    if (R.orbit && idle) goal.az += dt * 0.045;
    const k = 1 - Math.exp(-dt * 8);
    const before = cam.az + cam.el + cam.dist + cam.t[0] + cam.t[1] + cam.t[2];
    cam.az = lerp(cam.az, goal.az, k); cam.el = lerp(cam.el, goal.el, k); cam.dist = lerp(cam.dist, goal.dist, k); cam.t = v3.mix(cam.t, goal.t, k);
    const moving = Math.abs(cam.az + cam.el + cam.dist + cam.t[0] + cam.t[1] + cam.t[2] - before) > 1e-5;
    if (R.animate) time += dt;
    if (!(R.animate || moving || dirty > 0)) return;
    if (dirty > 0) dirty--;

    const q = QUALITY[R.quality];
    const dpr = Math.min(window.devicePixelRatio || 1, q.dpr);
    const cw = Math.max(2, Math.round(canvas.clientWidth * dpr)), ch = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const s = R.scale * (R.dynamic ? dyn : 1);
    renderer.resize(Math.round(cw * s), Math.round(ch * s));
    renderer.render(P, camBasis(), gen, time, q);
    if (!ready) { ready = true; onReady?.(); }

    // stats and dynamic resolution
    acc += dt; frames++;
    if (acc >= 0.5) {
      const ms = (acc / frames) * 1000;
      onStats?.({ fps: Math.round(1000 / ms), width: renderer.w, height: renderer.h, crystals: gen.stats.crystals, triangles: Math.round(gen.stats.tris), buildMs: gen.stats.ms });
      if (R.dynamic && (R.animate || moving)) {
        if (hold > 0) hold--;
        if (ms > 25) { slow++; fast = 0; } else if (ms < 18.5) { fast++; slow = 0; } else { slow = 0; fast = 0; }
        if (slow >= 2 && dyn > 0.5) { dyn = Math.max(0.5, dyn - 0.1); slow = 0; hold = backoff; backoff = Math.min(backoff * 2, 64); }
        else if (fast >= 4 && dyn < 1 && hold === 0) { dyn = Math.min(1, dyn + 0.1); fast = 0; }
      }
      acc = 0; frames = 0;
    }
  };

  resetCam(true);
  busy(true);
  regen();
  raf = requestAnimationFrame(frame);

  return {
    canvas,
    get params() { return P as Readonly<CaveParams>; },
    get preset() { return preset; },
    set(patch) {
      let grow = false, relight = false;
      const changed: string[] = [];
      for (const k of Object.keys(patch) as (keyof CaveParams)[]) {
        if (patch[k] === undefined || P[k] === patch[k]) continue;
        (P as Record<string, unknown>)[k] = patch[k];
        changed.push(k);
        if (k === 'species' && patch.ior === undefined) { const s = SPECIES[P.species]; if (s) { P.ior = s.ior; P.dispersion = s.disp; changed.push('ior', 'dispersion'); } }
        if (REGEN_KEYS.has(k)) grow = true;
        else if (!POST_KEYS.has(k)) relight = true;
      }
      // a patch that regrows the cave is held back whole and shown when the new crystals arrive
      if (grow) scheduleRegen();
      else {
        for (const k of changed) (R as Record<string, unknown>)[k] = P[k];
        if (relight) renderer.staticDirty = true;
      }
      dirty = 4;
    },
    setPreset(id) { applyPreset(id); resetOnApply = true; scheduleRegen(); },
    reseed(seed) { P.seed = seed ?? 1 + Math.floor(Math.random() * 99998); scheduleRegen(); },
    resetCamera() { resetCam(false); },
    async screenshot() {
      if (!gen) throw new Error('procedural-gems: the cave has not finished growing yet.');
      renderer.resize(canvas.width, canvas.height);
      const img = await renderer.capture(R, camBasis(), gen, time, QUALITY[R.quality]);
      const c2 = document.createElement('canvas');
      c2.width = img.w; c2.height = img.h;
      c2.getContext('2d')!.putImageData(new ImageData(img.data as unknown as Uint8ClampedArray<ArrayBuffer>, img.w, img.h), 0, 0);
      dirty = 4;
      return new Promise<Blob>((resolve, reject) => c2.toBlob((b) => (b ? resolve(b) : reject(new Error('procedural-gems: the browser could not encode the image.'))), 'image/png'));
    },
    pause() { paused = true; },
    resume() { paused = false; dirty = 4; },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      clearTimeout(regenTimer);
      for (const f of cleanup) f();
      worker?.terminate();
      // let in-flight GPU work finish before the device goes away
      setTimeout(() => { try { renderer.dev.destroy(); } catch { /* already lost */ } }, 300);
      canvas.remove();
    },
  };
}
