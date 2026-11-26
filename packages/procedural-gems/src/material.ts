import { DataTexture, FloatType, Matrix3, RGBAFormat, ShaderMaterial, Vector3, Vector4, type Texture } from 'three';
import { resolveEnvironment, type Environment, type EnvironmentName } from './environments';
import { GEM_FRAGMENT, GEM_VERTEX } from './shaders/gem';

export type GemQuality = 'low' | 'medium' | 'high';
/** `off`: no colour splitting. `fast`: split where the ray leaves the stone. `full`: trace red, green and blue separately. */
export type DispersionMode = 'off' | 'fast' | 'full';

export const QUALITY: Record<GemQuality, { bounces: number; dispersion: DispersionMode }> = {
  low: { bounces: 2, dispersion: 'off' },
  medium: { bounces: 3, dispersion: 'fast' },
  high: { bounces: 5, dispersion: 'full' },
};

/** Everything about how a gem is lit and shaded. None of these rebuild geometry. */
export interface GemLook {
  /** Preset for `bounces` and `dispersionMode`. */
  quality: GemQuality;
  /** Internal reflections followed before giving up (1..8). Overrides `quality`. */
  bounces?: number;
  /** Overrides `quality`. */
  dispersionMode?: DispersionMode;
  /** Built-in lighting rig, or your own values. */
  environment: EnvironmentName | Partial<Environment>;
  /** Use a cube map or an equirectangular texture instead of the built-in rig. */
  envMap: Texture | null;
  /** Brightness of everything the gem reflects and refracts. */
  envIntensity: number;
  /** Turn the environment around the vertical axis, in radians. Animating this makes a still gem scintillate. */
  envRotation: number;
  /** Colour density multiplier. 0 is water-clear. */
  density: number;
  /** Hue shift in degrees. */
  hue: number;
  /** Multiplier for the species' dispersion. */
  fire: number;
  /** Added to the species' refractive index. */
  iorOffset: number;
  /** Edge highlight width. */
  bevel: number;
  /** Healed-fracture veils. */
  veils: number;
  /** Milky inclusions. */
  milk: number;
  /** Growth striations. */
  striation: number;
  /** Thin-film colours on veils, and opal fire. */
  iridescence: number;
  /** Self-illumination tinted by the body colour. */
  glow: number;
  // ── surface: metals, banded stones, and the polish of opal and labradorite ──
  /** Surface roughness multiplier. Below 1 is more polished. */
  roughness: number;
  /** Depth of dents and hammering on metals and stones. 0 is perfectly flat. */
  relief: number;
  /** Scale of the surface noise. Above 1 is finer. */
  grain: number;
  /** Tarnish on metals: how much patina gathers. */
  patina: number;
  // ── pattern: bands, opal patches, labradorite zones ──
  /** Pattern scale. Above 1 gives more, smaller bands, patches or zones. */
  pattern: number;
  /** Pattern contrast: band sharpness, or how abruptly opal patches switch on and off. */
  contrast: number;
  /** Fine parallel lines: labradorite twinning, and the grain inside opal patches. */
  lines: number;
  /** Labradorite crack network. */
  cracks: number;
  /** Dull inclusions in labradorite, host rock in boulder opal. */
  inclusions: number;
  // ── play of colour: opal and labradorite ──
  /** Brightness of the play of colour. */
  play: number;
  /** Shift along the spectrum: negative toward violet, positive toward red. 0.3 turns blue labradorite gold. */
  playHue: number;
  /** How many different hues appear. 0 is one colour. */
  playSpread: number;
  /** How far under the surface the colour sits (parallax). */
  depth: number;
}

export const DEFAULT_LOOK: GemLook = {
  quality: 'high', environment: 'studio', envMap: null, envIntensity: 1, envRotation: 0,
  density: 1, hue: 0, fire: 1, iorOffset: 0, bevel: 1, veils: 1, milk: 1, striation: 1, iridescence: 0.35, glow: 0,
  roughness: 1, relief: 1, grain: 1, patina: 1, pattern: 1, contrast: 1, lines: 1, cracks: 1, inclusions: 1, play: 1, playHue: 0, playSpread: 1, depth: 1,
};

export const LOOK_KEYS = ['quality', 'bounces', 'dispersionMode', 'environment', 'envMap', 'envIntensity', 'envRotation', 'density', 'hue', 'fire', 'iorOffset', 'bevel', 'veils', 'milk', 'striation', 'iridescence', 'glow', 'roughness', 'relief', 'grain', 'patina', 'pattern', 'contrast', 'lines', 'cracks', 'inclusions', 'play', 'playHue', 'playSpread', 'depth'] as const satisfies readonly (keyof GemLook)[];

const DISP: Record<DispersionMode, number> = { off: 0, fast: 1, full: 2 };

let placeholder: DataTexture | null = null;

/**
 * Ray-traced gem shading for meshes built by {@link GemGeometry}. Opaque, single pass, no render targets:
 * the gem refracts its environment (the built-in rig or `envMap`), not the scene behind it.
 */
export class GemMaterial extends ShaderMaterial {
  readonly isGemMaterial = true;
  private _look: GemLook;

  constructor(look: Partial<GemLook> & { data?: DataTexture } = {}) {
    const { data, ...rest } = look;
    if (!placeholder) { placeholder = new DataTexture(new Float32Array(44), 11, 1, RGBAFormat, FloatType); placeholder.needsUpdate = true; }
    super({
      vertexShader: GEM_VERTEX,
      fragmentShader: GEM_FRAGMENT,
      uniforms: {
        uData: { value: data ?? placeholder },
        uHue: { value: new Matrix3() },
        uOptics: { value: new Vector4(1, 1, 1, 1) },
        uOptics2: { value: new Vector4(1, 0.35, 0, 1) },
        uTrace: { value: new Vector4(5, 2, 1, 0) },
        uSurface: { value: new Vector4(1, 1, 1, 1) },
        uPattern: { value: new Vector4(1, 1, 1, 1) },
        uPlay: { value: new Vector4(1, 0, 1, 1) },
        uDepth: { value: 1 },
        uLightDir: { value: new Vector3(0.5, 0.8, 0.45) },
        uLightColor: { value: new Vector3(2, 2, 2) },
        uAmbient: { value: new Vector3(0.18, 0.18, 0.18) },
        uRoot: { value: new Vector3(0.03, 0.03, 0.03) },
        uEnvSky: { value: new Vector3() },
        uEnvHorizon: { value: new Vector3() },
        uEnvGround: { value: new Vector3() },
        uEnvKey: { value: new Vector3() },
        uEnvStrip: { value: new Vector3() },
        uEnvParams: { value: new Vector4(0, 30, 0.6, 0) },
        uEnvMap: { value: null },
      },
    });
    this.name = 'GemMaterial';
    this._look = { ...DEFAULT_LOOK };
    this.setLook(rest);
  }

  /** The float texture holding every solid's planes and optical constants. Comes from `GemGeometry.data`. */
  get data(): DataTexture { return this.uniforms.uData.value as DataTexture; }
  set data(t: DataTexture) { this.uniforms.uData.value = t; this.uniformsNeedUpdate = true; }

  get look(): Readonly<GemLook> { return this._look; }

  /** Change any part of the look. Cheap: only uniforms move, unless `envMap` switches type. */
  setLook(patch: Partial<GemLook>): this {
    const L = this._look;
    for (const k of Object.keys(patch) as (keyof GemLook)[]) if (patch[k] !== undefined || k === 'envMap') (L as unknown as Record<string, unknown>)[k] = patch[k];
    const u = this.uniforms, q = QUALITY[L.quality] ?? QUALITY.high;
    const bounces = Math.min(8, Math.max(1, Math.round(L.bounces ?? q.bounces)));
    (u.uTrace.value as Vector4).set(bounces, DISP[L.dispersionMode ?? q.dispersion] ?? 0, L.fire, L.iorOffset);
    (u.uOptics.value as Vector4).set(L.density, L.veils, L.milk, L.striation);
    (u.uOptics2.value as Vector4).set(L.bevel, L.iridescence, L.glow, L.envIntensity);
    (u.uSurface.value as Vector4).set(L.roughness, L.relief, Math.max(L.grain, 0.05), L.patina);
    (u.uPattern.value as Vector4).set(Math.max(L.pattern, 0.05), Math.max(L.contrast, 0.1), L.lines, L.cracks);
    (u.uPlay.value as Vector4).set(L.play, L.playHue, L.playSpread, L.inclusions);
    u.uDepth.value = L.depth;

    // hue: rotation about the grey axis
    const a = (L.hue * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), t = (1 - c) / 3, w = s / Math.sqrt(3);
    (u.uHue.value as Matrix3).set(c + t, t - w, t + w, t + w, c + t, t - w, t - w, t + w, c + t);

    const e = resolveEnvironment(L.environment);
    (u.uEnvSky.value as Vector3).fromArray(e.sky);
    (u.uEnvHorizon.value as Vector3).fromArray(e.horizon);
    (u.uEnvGround.value as Vector3).fromArray(e.ground);
    (u.uEnvKey.value as Vector3).fromArray(e.key);
    (u.uEnvStrip.value as Vector3).fromArray(e.strip);
    (u.uEnvParams.value as Vector4).set(L.envRotation, e.sparkle, e.flags, 0);
    (u.uLightDir.value as Vector3).fromArray(e.lightDirection).normalize();
    (u.uLightColor.value as Vector3).fromArray(e.lightColor);
    (u.uAmbient.value as Vector3).fromArray(e.ambient);
    (u.uRoot.value as Vector3).fromArray(e.root);

    const map = L.envMap ?? null;
    const mode = !map ? '' : (map as Texture & { isCubeTexture?: boolean }).isCubeTexture ? 'GEM_ENV_CUBE' : 'GEM_ENV_EQUIRECT';
    const current = this.defines?.GEM_ENV_CUBE !== undefined ? 'GEM_ENV_CUBE' : this.defines?.GEM_ENV_EQUIRECT !== undefined ? 'GEM_ENV_EQUIRECT' : '';
    u.uEnvMap.value = map;
    if (mode !== current) {
      this.defines = mode ? { [mode]: '' } : {};
      this.needsUpdate = true;
    }
    this.uniformsNeedUpdate = true;
    return this;
  }

  /** Environment rotation in radians; the one value worth animating every frame. */
  get envRotation(): number { return this._look.envRotation; }
  set envRotation(v: number) {
    this._look.envRotation = v;
    (this.uniforms.uEnvParams.value as Vector4).x = v;
    this.uniformsNeedUpdate = true;
  }

  override copy(source: this): this {
    super.copy(source);
    this._look = { ...source._look };
    this.setLook({});
    this.data = source.data;
    return this;
  }
}
