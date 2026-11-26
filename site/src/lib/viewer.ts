// The playground's viewport: a plain three.js scene with one Gem in it, a drag-to-turn pivot and
// render-on-demand. This is deliberately ordinary three.js code, since it doubles as a usage example.
import { ACESFilmicToneMapping, Group, PerspectiveCamera, SRGBColorSpace, Scene, Vector2, WebGLRenderer } from 'three';
import { Gem, type GemOptions } from 'procedural-gems';

export interface ViewerStats { fps: number; width: number; height: number; solids: number; triangles: number; planes: number; buildMs: number }

export class Viewer {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(30, 1, 0.05, 50);
  readonly pivot = new Group();
  gem: Gem;
  spin = 0.25;
  shimmer = 0.12;
  onStats?: (s: ViewerStats) => void;
  private yaw = 0.6; private pitch = 0.3; private dist = 2.9; private goalDist = 2.9;
  private vyaw = 0; private vpitch = 0;
  private dirty = true; private raf = 0; private last = performance.now(); private time = 0;
  private frames = 0; private acc = 0; private buildMs = 0;
  private lastInput = -1e9;
  private readonly bufferSize = new Vector2();
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private readonly ro: ResizeObserver;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  private readonly canvas: HTMLCanvasElement;

  /** The viewer owns its canvas, so disposing it can release the WebGL context for good. */
  constructor(container: HTMLElement, options: GemOptions) {
    const canvas = (this.canvas = document.createElement('canvas'));
    canvas.className = 'block size-full cursor-grab touch-none active:cursor-grabbing';
    canvas.setAttribute('aria-label', 'Rendered gem. Drag to turn, scroll to zoom.');
    canvas.setAttribute('role', 'img');
    container.appendChild(canvas);
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    const t0 = performance.now();
    this.gem = new Gem(options);
    this.buildMs = performance.now() - t0;
    this.pivot.add(this.gem);
    this.scene.add(this.pivot);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.up);
    canvas.addEventListener('wheel', this.wheel, { passive: false });
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  set(options: GemOptions): void {
    const t0 = performance.now();
    this.gem.set(options);
    this.buildMs = performance.now() - t0;
    this.dirty = true;
  }

  /** Throw the gem away and build a new one from a complete option set. */
  replace(options: GemOptions): void {
    const t0 = performance.now(), next = new Gem(options);
    this.pivot.remove(this.gem);
    this.gem.dispose();
    this.gem = next;
    this.pivot.add(next);
    this.buildMs = performance.now() - t0;
    this.dirty = true;
  }

  resetView(): void { this.yaw = 0.6; this.pitch = 0.3; this.goalDist = 2.9; this.dirty = true; }
  invalidate(): void { this.dirty = true; }

  private down = (e: PointerEvent) => { this.canvas.setPointerCapture(e.pointerId); this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.lastInput = performance.now(); };
  private up = (e: PointerEvent) => { this.pointers.delete(e.pointerId); };
  private move = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (this.pointers.size === 2) {
      const o = [...this.pointers.entries()].find(([id]) => id !== e.pointerId)![1];
      const d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      if (d0 > 1) this.goalDist = Math.min(8, Math.max(1.2, (this.goalDist * d0) / d1));
    } else {
      this.vyaw = dx * 0.008; this.vpitch = dy * 0.006;
      this.yaw += this.vyaw; this.pitch = Math.min(1.5, Math.max(-1.5, this.pitch + this.vpitch));
    }
    p.x = e.clientX; p.y = e.clientY;
    this.lastInput = performance.now();
    this.dirty = true;
  };
  private wheel = (e: WheelEvent) => { e.preventDefault(); this.goalDist = Math.min(8, Math.max(1.2, this.goalDist * Math.exp(e.deltaY * 0.0012))); this.dirty = true; };

  private resize(): void {
    const w = Math.max(2, this.canvas.clientWidth), h = Math.max(2, this.canvas.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    if (document.hidden) return;
    const idle = now - this.lastInput > 1800 && this.pointers.size === 0;
    const spin = this.still ? 0 : this.spin, shimmer = this.still ? 0 : this.shimmer;
    if (idle && spin) this.yaw += dt * spin;
    const k = 1 - Math.exp(-dt * 8), zooming = Math.abs(this.goalDist - this.dist) > 1e-3;
    this.dist += (this.goalDist - this.dist) * k;
    if (shimmer) { this.time += dt; this.gem.material.envRotation = this.time * shimmer; }
    if (!(this.dirty || zooming || (idle && spin) || shimmer)) return;
    this.dirty = false;
    this.pivot.rotation.set(this.pitch, this.yaw, 0);
    // on tall screens pull back so the gem keeps its margins
    this.camera.position.set(0, 0, this.dist / Math.min(1, this.camera.aspect * 1.15));
    this.renderer.render(this.scene, this.camera);
    this.acc += dt; this.frames++;
    if (this.acc >= 0.5) {
      const size = this.renderer.getDrawingBufferSize(this.bufferSize);
      const solids = this.gem.solids;
      this.onStats?.({
        fps: Math.round(this.frames / this.acc), width: size.x, height: size.y, solids: solids.length,
        triangles: this.gem.geometry.drawRange.count / 3, planes: solids.reduce((n, s) => n + s.planes.length, 0), buildMs: this.buildMs,
      });
      this.acc = 0; this.frames = 0;
    }
  };

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.down); c.removeEventListener('pointermove', this.move);
    c.removeEventListener('pointerup', this.up); c.removeEventListener('pointercancel', this.up);
    c.removeEventListener('wheel', this.wheel);
    this.gem.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    c.remove();
  }
}
