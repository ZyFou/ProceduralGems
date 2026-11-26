import type { V3 } from './math';

/**
 * The built-in lighting rig: a gradient backdrop, an overhead softbox, strip lights, dark flags and a few
 * pin lights. It is evaluated in the shader, so there is no image to download and nothing to prefilter.
 * All colours are linear RGB and may exceed 1.
 */
export interface Environment {
  sky: V3;
  horizon: V3;
  ground: V3;
  /** Overhead softbox and pin lights. */
  key: V3;
  /** Upright strip lights and the low rim light. */
  strip: V3;
  /** Brightness of the pin lights that dispersion splits into fire. */
  sparkle: number;
  /** Strength of the dark flag (0..1). Gives facets something to contrast against on bright backdrops. */
  flags: number;
  /** Fill light that milky inclusions, veils and opaque minerals pick up. */
  ambient: V3;
  /** Direct light: direction it comes from (world space) and colour. Adds crisp highlights on facets. */
  lightDirection: V3;
  lightColor: V3;
  /** What a ray sees when it reaches the buried root of a cluster crystal. */
  root: V3;
}

const g = (x: number): V3 => [x, x, x];

export const ENVIRONMENTS = {
  /** Neutral dark studio. The default; sits well on dark pages. */
  studio: { sky: g(0.1), horizon: g(0.035), ground: g(0.012), key: g(3.2), strip: g(2.2), sparkle: 30, flags: 0.6, ambient: g(0.18), lightDirection: [0.5, 0.8, 0.45], lightColor: g(2.0), root: g(0.11) },
  /** Almost black with hard lights: maximum drama and fire. */
  void: { sky: g(0.02), horizon: g(0.008), ground: g(0.003), key: g(2.8), strip: g(2.6), sparkle: 46, flags: 0.4, ambient: g(0.07), lightDirection: [0.4, 0.7, 0.6], lightColor: g(2.4), root: g(0.05) },
  /** Bright, even light with dark flags. Use on light pages. */
  paper: { sky: g(1.15), horizon: g(0.92), ground: g(0.5), key: g(2.4), strip: g(1.0), sparkle: 14, flags: 0.9, ambient: g(0.62), lightDirection: [0.45, 0.85, 0.35], lightColor: g(1.6), root: g(0.25) },
  /** Blue sky over warm ground. */
  daylight: { sky: [0.42, 0.62, 0.95], horizon: [0.85, 0.88, 0.92], ground: [0.2, 0.18, 0.16], key: [4.2, 3.9, 3.4], strip: g(0.6), sparkle: 20, flags: 0.3, ambient: [0.4, 0.44, 0.5], lightDirection: [0.5, 0.75, 0.3], lightColor: [2.6, 2.4, 2.0], root: g(0.1) },
  /** Low warm light, like a lamp-lit display case. */
  ember: { sky: [0.09, 0.06, 0.04], horizon: [0.05, 0.025, 0.012], ground: [0.012, 0.008, 0.006], key: [3.6, 2.5, 1.5], strip: [2.6, 1.5, 0.7], sparkle: 30, flags: 0.5, ambient: [0.2, 0.13, 0.08], lightDirection: [0.55, 0.6, 0.5], lightColor: [2.4, 1.6, 0.9], root: [0.13, 0.085, 0.05] },
  /** Cold teal and blue. */
  glacier: { sky: [0.04, 0.09, 0.14], horizon: [0.02, 0.04, 0.06], ground: [0.006, 0.01, 0.014], key: [2.2, 3.0, 3.5], strip: [1.1, 2.3, 2.1], sparkle: 34, flags: 0.5, ambient: [0.09, 0.15, 0.2], lightDirection: [-0.4, 0.8, 0.45], lightColor: [1.4, 1.9, 2.3], root: [0.04, 0.075, 0.1] },
} satisfies Record<string, Environment>;

export type EnvironmentName = keyof typeof ENVIRONMENTS;
export const ENVIRONMENT_NAMES = Object.keys(ENVIRONMENTS) as EnvironmentName[];

export function resolveEnvironment(e: EnvironmentName | Partial<Environment> | undefined): Environment {
  if (!e) return ENVIRONMENTS.studio;
  if (typeof e === 'string') {
    const env = (ENVIRONMENTS as Record<string, Environment>)[e];
    if (!env) throw new Error(`procedural-gems: unknown environment "${e}". Known: ${ENVIRONMENT_NAMES.join(', ')}`);
    return env;
  }
  return { ...ENVIRONMENTS.studio, ...e };
}
