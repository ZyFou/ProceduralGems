// Gems as page elements: a canvas you drop into a container, or one fixed canvas with many gems
// floating over the page. Both render on demand, pause off-screen, respect reduced motion and
// scale their resolution down when the device cannot keep up.
import { ACESFilmicToneMapping, Group, OrthographicCamera, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer, type Camera } from 'three';
import type { GemRecipe } from './build';
import { Gem, splitOptions, type GemOptions } from './gem';
import type { GemLook, GemQuality } from './material';

export interface MotionOptions {
  /** Rotation about the gem's own axis, radians per second. Default 0.25. */
  spin?: number;
  /** Gentle bobbing, 0..1. Default 0.5. */
  float?: number;
  /** How much the gem leans toward the pointer, 0..1. Default 0.35. */
  tilt?: number;
  /** Extra turns across the whole scroll progress. Default 0.5. */
  scrollSpin?: number;
  /** How fast the lighting turns around the gem, radians per second. Default 0.12. */
  shimmer?: number;
  /** Resting orientation as `[x, z]` tilt in radians. Defaults depend on the shape. */
  pose?: [number, number];
}

export type ProgressSource = 'element' | 'page' | 'none' | (() => number);

export interface GemElementOptions extends Omit<GemOptions, 'quality'>, MotionOptions {
  /** `auto` picks `medium` on touch devices and `high` elsewhere. */
  quality?: GemQuality | 'auto';
  /**
   * Keyframes along the progress. Each stop is merged over the base options; the gem morphs from one
   * stop to the next as progress goes from 0 to 1.
   */
  stops?: GemOptions[];
  /**
   * What drives the progress. `element`: the canvas travelling through the viewport (default when
   * there are stops). `page`: the document scroll position. A function: your own value in 0..1.
   */
  progress?: ProgressSource;
}

export interface MountOptions extends GemElementOptions {
  /** Share of the smaller canvas side the gem fills. Default 0.8. */
  fit?: number;
  /** Upper bound for the device pixel ratio. Default 2. */
  maxPixelRatio?: number;
  /** Lower the resolution when frames run long. Default true. */
  adaptive?: boolean;
  /** Called after each progress change. */
  onProgress?: (progress: number, gem: Gem) => void;
}

export interface FieldGem extends GemElementOptions {
  /** Horizontal position: share of the viewport width, or of the anchor's width. */
  x: number;
  /** Vertical position: share of the viewport height (may exceed 1), or of the anchor's height. */
  y: number;
  /** Diameter in CSS pixels. */
  size: number;
  /** 0 stays pinned to the viewport, 1 scrolls with the page, values between drift. Default 0. */
  parallax?: number;
  /** Follow this element instead of the viewport. */
  anchor?: Element | string;
}

export interface FieldOptions {
  gems: FieldGem[];
  /** Where the fixed canvas is inserted. Default `document.body`. */
  container?: HTMLElement;
  /** CSS z-index of the canvas. Default 0. */
  zIndex?: number;
  maxPixelRatio?: number;
  adaptive?: boolean;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const CUTS = new Set(['brilliant', 'oval', 'step', 'princess', 'rose']);
const NUMERIC_LOOK = ['envIntensity', 'envRotation', 'density', 'hue', 'fire', 'iorOffset', 'bevel', 'veils', 'milk', 'striation', 'iridescence', 'glow', 'roughness', 'relief', 'grain', 'patina', 'pattern', 'contrast', 'lines', 'cracks', 'inclusions', 'play', 'playHue', 'playSpread', 'depth'] as const;

/** True when the browser can run the gem shader (WebGL2). */
export function isSupported(): boolean {
  try {
    return typeof document !== 'undefined' && !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

function autoQuality(q: GemQuality | 'auto' | undefined): GemQuality {
  if (q && q !== 'auto') return q;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return coarse ? 'medium' : 'high';
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// ───────────────────────── one gem and its motion ─────────────────────────
class Actor {
  readonly gem: Gem;
  readonly pivot = new Group();
  private readonly spinner = new Group();
  private base: GemOptions = {};
  private recipes: Partial<GemRecipe>[] = [];
  private looks: Partial<GemLook>[] = [];
  private motion: Required<Omit<MotionOptions, 'pose'>> & { pose?: [number, number] } = { spin: 0.25, float: 0.5, tilt: 0.35, scrollSpin: 0.5, shimmer: 0.12 };
  progressSource: ProgressSource = 'none';
  progress = 0;
  private applied = -1;
  private tx = 0; private ty = 0; private px = 0; private py = 0;
  private pop = 1;
  private readonly phase: number;
  size = 1;
  baseY = 0;

  constructor(options: GemElementOptions) {
    const first = { ...options, ...(options.stops?.[0] ?? {}) };
    this.gem = new Gem({ ...first, quality: autoQuality(options.quality) } as GemOptions);
    this.spinner.add(this.gem);
    this.pivot.add(this.spinner);
    this.phase = ((this.gem.recipe.seed * 0.618) % 1) * 6.283;
    this.configure(options, true);
  }

  configure(options: GemElementOptions, initial = false): void {
    const { stops, progress, spin, float, tilt, scrollSpin, shimmer, pose, quality, ...gemOptions } = options as GemElementOptions & Record<string, unknown>;
    const m = this.motion;
    if (spin !== undefined) m.spin = spin;
    if (float !== undefined) m.float = float;
    if (tilt !== undefined) m.tilt = tilt;
    if (scrollSpin !== undefined) m.scrollSpin = scrollSpin;
    if (shimmer !== undefined) m.shimmer = shimmer;
    if (pose !== undefined) m.pose = pose;
    this.base = { ...this.base, ...(gemOptions as GemOptions) };
    if (quality !== undefined || initial) this.base.quality = autoQuality(quality);
    if (stops !== undefined || initial) {
      const list = stops && stops.length > 1 ? stops : null;
      if (list) {
        this.recipes = list.map((s) => splitOptions({ ...this.base, ...s }).recipe);
        this.looks = list.map((s) => splitOptions({ ...this.base, ...s }).look);
      } else {
        this.recipes = []; this.looks = [];
      }
      if (initial || progress !== undefined || stops !== undefined) this.progressSource = progress ?? (list ? 'element' : 'none');
    } else if (progress !== undefined) this.progressSource = progress;
    if (this.recipes.length) {
      // base options changed under existing stops: rebuild them on top of the new base
      if (!initial && stops === undefined) {
        const n = this.recipes.length;
        for (let i = 0; i < n; i++) { this.recipes[i] = { ...splitOptions(this.base).recipe, ...this.recipes[i] }; }
      }
      this.applied = -1;
    } else if (!initial) this.gem.set(this.base);
    this.applyProgress();
  }

  /** Returns true when the gem changed and a frame is needed. */
  applyProgress(): boolean {
    const n = this.recipes.length;
    if (n < 2) { this.pop = 1; return false; }
    const p = Math.round(clamp01(this.progress) * 4000) / 4000;
    if (p === this.applied) return false;
    this.applied = p;
    const x = p * (n - 1), i = Math.min(Math.floor(x), n - 2), t = x - i;
    const continuous = this.gem.morph(this.recipes[i], this.recipes[i + 1], t);
    if (continuous) this.pop = 1;
    else { const k = Math.abs(2 * t - 1); this.pop = 0.02 + 0.98 * k * k * (3 - 2 * k); }
    const a = this.looks[i], b = this.looks[i + 1], e = t * t * (3 - 2 * t), look: Partial<GemLook> = { ...(t < 0.5 ? a : b) };
    for (const k of NUMERIC_LOOK) {
      const va = a[k], vb = b[k];
      if (typeof va === 'number' && typeof vb === 'number') look[k] = va + (vb - va) * e;
    }
    this.gem.material.setLook(look);
    return true;
  }

  /** Pointer position relative to the gem, both in -1..1. */
  pointAt(x: number, y: number): void { this.tx = Math.max(-1, Math.min(1, x)); this.ty = Math.max(-1, Math.min(1, y)); }

  /** Advance motion. Returns true while something is still moving. */
  update(time: number, dt: number, still: boolean): boolean {
    const m = this.motion, k = 1 - Math.exp(-dt * 6);
    const dx = this.tx - this.px, dy = this.ty - this.py;
    this.px += dx * k; this.py += dy * k;
    const settling = Math.abs(dx) + Math.abs(dy) > 0.002;
    const spin = still ? 0 : m.spin, bob = still ? 0 : m.float, shimmer = still ? 0 : m.shimmer;
    const cut = CUTS.has(this.gem.recipe.shape);
    const pose = m.pose ?? (cut ? [0.5, 0.08] : this.gem.recipe.shape === 'cluster' ? [0.22, 0] : [0.1, 0.16]);
    this.spinner.rotation.y = time * spin + this.progress * m.scrollSpin * 6.2832 + this.phase;
    this.pivot.rotation.set(pose[0] + this.py * m.tilt * 0.6 + Math.sin(time * 0.7 + this.phase) * 0.04 * bob, this.px * m.tilt * 0.8, pose[1] - this.px * m.tilt * 0.25 + Math.cos(time * 0.53 + this.phase) * 0.03 * bob);
    this.pivot.position.y = this.baseY + Math.sin(time * 0.9 + this.phase) * 0.035 * bob * this.size;
    this.pivot.scale.setScalar(this.size * this.pop);
    if (shimmer) this.gem.material.envRotation = time * shimmer + this.progress * 2;
    return settling || spin !== 0 || bob !== 0 || shimmer !== 0;
  }

  dispose(): void { this.gem.dispose(); }
}

// ───────────────────────── shared frame loop ─────────────────────────
const stages = new Set<Stage>();
let raf = 0, lastNow = 0;
function loop(now: number): void {
  raf = stages.size ? requestAnimationFrame(loop) : 0;
  const dt = Math.min((now - lastNow) / 1000, 0.1);
  lastNow = now;
  if (document.hidden) return;
  for (const s of stages) s.frame(now / 1000, dt);
}

abstract class Stage {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  protected abstract camera: Camera;
  protected dirty = true;
  protected onscreen = true;
  protected paused = false;
  protected readonly still = reducedMotion();
  private scale = 1; private acc = 0; private count = 0; private good = 0;
  private readonly maxDpr: number;
  private readonly adaptive: boolean;
  private readonly cleanup: (() => void)[] = [];
  protected width = 1; protected height = 1;

  constructor(canvas: HTMLCanvasElement, maxPixelRatio = 2, adaptive = true) {
    this.canvas = canvas;
    this.maxDpr = maxPixelRatio;
    this.adaptive = adaptive;
    try {
      this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    } catch (e) {
      canvas.remove();
      throw e;
    }
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.listen(window, 'scroll', () => { this.dirty = true; }, { passive: true, capture: true });
    this.listen(window, 'resize', () => this.resize());
    this.listen(window, 'pointermove', (e) => this.pointer(e as PointerEvent), { passive: true });
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => this.resize());
      ro.observe(canvas);
      this.cleanup.push(() => ro.disconnect());
    }
    if (typeof IntersectionObserver === 'function') {
      const io = new IntersectionObserver((entries) => { this.onscreen = entries[entries.length - 1].isIntersecting; this.dirty = true; }, { rootMargin: '10%' });
      io.observe(canvas);
      this.cleanup.push(() => io.disconnect());
    }
    stages.add(this);
    if (!raf) { lastNow = performance.now(); raf = requestAnimationFrame(loop); }
  }

  protected listen(target: EventTarget, type: string, fn: (e: Event) => void, options?: AddEventListenerOptions): void {
    target.addEventListener(type, fn, options);
    this.cleanup.push(() => target.removeEventListener(type, fn, options));
  }

  protected abstract layout(): void;
  protected abstract tick(time: number, dt: number): boolean;
  protected abstract pointer(e: PointerEvent): void;

  protected resize(): void {
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight);
    this.width = w; this.height = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxDpr) * this.scale);
    this.renderer.setSize(w, h, false);
    this.layout();
    this.dirty = true;
  }

  frame(time: number, dt: number): void {
    if (this.paused || !this.onscreen) return;
    const moving = this.tick(time, dt);
    if (!moving && !this.dirty) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
    if (!this.adaptive || !moving) return;
    // dynamic resolution: back off quickly when frames run long, recover slowly
    this.acc += dt;
    if (++this.count < 30) return;
    const avg = this.acc / this.count;
    this.acc = 0; this.count = 0;
    if (avg > 0.026 && this.scale > 0.5) { this.scale = Math.max(0.5, this.scale * 0.82); this.good = 0; this.resize(); }
    else if (avg < 0.0175 && this.scale < 1 && ++this.good >= 4) { this.scale = Math.min(1, this.scale * 1.12); this.good = 0; this.resize(); }
  }

  /** Draw one frame now. */
  render(): void { this.tick(performance.now() / 1000, 0); this.renderer.render(this.scene, this.camera); this.dirty = false; }
  pause(): void { this.paused = true; }
  resume(): void { this.paused = false; this.dirty = true; }

  dispose(): void {
    stages.delete(this);
    for (const f of this.cleanup) f();
    this.cleanup.length = 0;
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

// ───────────────────────── a gem in a container ─────────────────────────
/** Returned by {@link mountGem}. */
export class GemMount extends Stage {
  protected camera = new PerspectiveCamera(30, 1, 0.1, 50);
  private readonly actor: Actor;
  private readonly target: HTMLElement;
  private fit: number;
  private manual: number | null = null;
  private onProgress?: (progress: number, gem: Gem) => void;

  constructor(target: HTMLElement, canvas: HTMLCanvasElement, options: MountOptions) {
    super(canvas, options.maxPixelRatio, options.adaptive);
    this.target = target;
    this.fit = options.fit ?? 0.8;
    this.onProgress = options.onProgress;
    this.actor = new Actor(options);
    this.scene.add(this.actor.pivot);
    this.resize();
  }

  /** The three.js mesh, for anything this wrapper does not cover. */
  get gem(): Gem { return this.actor.gem; }
  get progress(): number { return this.actor.progress; }

  /** Update gem, stops or motion. Only what you pass changes. */
  set(options: MountOptions): void {
    if (options.fit !== undefined) { this.fit = options.fit; this.layout(); }
    if (options.onProgress !== undefined) this.onProgress = options.onProgress;
    this.actor.configure(options);
    this.dirty = true;
  }

  /** Drive the progress yourself (0..1). Pass null to hand it back to scrolling. */
  setProgress(value: number | null): void { this.manual = value; this.dirty = true; }

  protected layout(): void {
    const a = this.width / this.height, t = Math.tan((this.camera.fov * Math.PI) / 360);
    this.camera.aspect = a;
    this.camera.position.set(0, 0, 0.5 / (this.fit * t * Math.min(1, a)));
    this.camera.updateProjectionMatrix();
  }

  protected pointer(e: PointerEvent): void {
    const r = this.canvas.getBoundingClientRect();
    this.actor.pointAt((e.clientX - (r.left + r.width / 2)) / Math.max(r.width, 320), (e.clientY - (r.top + r.height / 2)) / Math.max(r.height, 320));
  }

  protected tick(time: number, dt: number): boolean {
    const a = this.actor, src = a.progressSource;
    let p = a.progress;
    if (this.manual !== null) p = this.manual;
    else if (typeof src === 'function') p = src();
    else if (src === 'page') p = window.scrollY / Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    else if (src === 'element') {
      const r = this.target.getBoundingClientRect(), vh = window.innerHeight;
      p = (vh - r.top) / (vh + r.height);
    }
    p = clamp01(p);
    const changed = p !== a.progress;
    a.progress = p;
    if (a.applyProgress() || changed) { this.dirty = true; this.onProgress?.(p, a.gem); }
    return a.update(time, dt, this.still);
  }

  override dispose(): void {
    super.dispose();
    this.actor.dispose();
    this.canvas.remove();
  }
}

/**
 * Put a gem inside an element. The canvas is transparent and fills the element; give the element a size
 * (an element with no height becomes a square). Returns null when WebGL2 is not available, so the page
 * keeps working and you can leave a CSS fallback in place.
 *
 * ```ts
 * mountGem('#hero-gem', { species: 'amethyst', shape: 'brilliant' });
 * mountGem(el, { stops: [{ species: 'quartz' }, { species: 'ruby', shape: 'brilliant' }] });
 * ```
 */
export function mountGem(target: HTMLElement | string, options: MountOptions = {}): GemMount | null {
  const el = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
  if (!el) throw new Error(`procedural-gems: mount target ${String(target)} was not found.`);
  if (!isSupported()) return null;
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:100%;';
  canvas.setAttribute('aria-hidden', 'true');
  if (!el.clientHeight) el.style.aspectRatio = '1 / 1';
  el.appendChild(canvas);
  try {
    return new GemMount(el, canvas, options);
  } catch {
    canvas.remove();
    return null;
  }
}

// ───────────────────────── many gems over the page ─────────────────────────
interface Placed { actor: Actor; x: number; y: number; px: number; parallax: number; anchor: Element | null; sx: number; sy: number }

/**
 * One fixed, click-through canvas with any number of gems floating over (or under) the page. Use this
 * instead of several {@link mountGem} calls: browsers allow only a handful of WebGL contexts per page.
 */
export class GemField extends Stage {
  protected camera = new OrthographicCamera(-1, 1, 1, -1, -4000, 4000);
  private readonly placed: Placed[] = [];

  constructor(options: FieldOptions) {
    super(GemField.createCanvas(options), options.maxPixelRatio, options.adaptive);
    for (const g of options.gems) this.add(g);
    this.resize();
  }

  private static createCanvas(options: FieldOptions): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = `position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:${options.zIndex ?? 0};`;
    canvas.setAttribute('aria-hidden', 'true');
    (options.container ?? document.body).appendChild(canvas);
    return canvas;
  }

  /** Add a gem. Returns its index. */
  add(g: FieldGem): number {
    const { x, y, size, parallax, anchor, ...rest } = g;
    const actor = new Actor({ ...rest, progress: rest.progress ?? (rest.stops ? (anchor ? 'element' : 'page') : 'none') });
    const el = typeof anchor === 'string' ? document.querySelector(anchor) : anchor ?? null;
    this.placed.push({ actor, x, y, px: size, parallax: parallax ?? 0, anchor: el, sx: 0, sy: 0 });
    this.scene.add(actor.pivot);
    this.dirty = true;
    return this.placed.length - 1;
  }

  /** The three.js mesh of the gem at `index`. */
  gem(index: number): Gem { return this.placed[index].actor.gem; }

  /** Update one gem: options, stops, motion or placement. */
  set(index: number, g: Partial<FieldGem>): void {
    const p = this.placed[index], { x, y, size, parallax, anchor, ...rest } = g;
    if (x !== undefined) p.x = x;
    if (y !== undefined) p.y = y;
    if (size !== undefined) p.px = size;
    if (parallax !== undefined) p.parallax = parallax;
    if (anchor !== undefined) p.anchor = typeof anchor === 'string' ? document.querySelector(anchor) : anchor;
    p.actor.configure(rest);
    this.dirty = true;
  }

  protected layout(): void {
    const c = this.camera;
    c.left = -this.width / 2; c.right = this.width / 2; c.top = this.height / 2; c.bottom = -this.height / 2;
    c.updateProjectionMatrix();
  }

  protected pointer(e: PointerEvent): void {
    for (const p of this.placed) p.actor.pointAt((e.clientX - p.sx) / 600, (e.clientY - p.sy) / 600);
  }

  protected tick(time: number, dt: number): boolean {
    const w = this.width, h = this.height, sy = window.scrollY;
    const page = sy / Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    let moving = false;
    for (const p of this.placed) {
      const a = p.actor;
      let rect: DOMRect | null = null;
      if (p.anchor) {
        rect = p.anchor.getBoundingClientRect();
        p.sx = rect.left + p.x * rect.width; p.sy = rect.top + p.y * rect.height;
      } else {
        p.sx = p.x * w; p.sy = p.y * h - sy * p.parallax;
      }
      const src = a.progressSource;
      let pr = a.progress;
      if (typeof src === 'function') pr = src();
      else if (src === 'page') pr = page;
      else if (src === 'element') pr = rect ? (h - rect.top) / (h + rect.height) : page;
      a.progress = clamp01(pr);
      if (a.applyProgress()) this.dirty = true;
      const margin = p.px;
      a.pivot.visible = p.sx > -margin && p.sx < w + margin && p.sy > -margin && p.sy < h + margin;
      a.size = p.px;
      a.pivot.position.x = p.sx - w / 2;
      a.baseY = h / 2 - p.sy;
      if (a.update(time, dt, this.still) && a.pivot.visible) moving = true;
    }
    return moving;
  }

  override dispose(): void {
    super.dispose();
    for (const p of this.placed) p.actor.dispose();
    this.placed.length = 0;
    this.canvas.remove();
  }
}

/** Create a {@link GemField}, or null when WebGL2 is not available. */
export function floatGems(options: FieldOptions): GemField | null {
  if (!isSupported()) return null;
  try {
    return new GemField(options);
  } catch {
    return null;
  }
}
