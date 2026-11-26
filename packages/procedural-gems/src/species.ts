import type { V3 } from './math';

/** Crystal habit: the set of faces a species grows when left alone. */
export type HabitKind = 'prism' | 'cube' | 'rhomb' | 'octa' | 'dodeca' | 'pyrito' | 'nugget' | 'cabochon' | 'tumbled' | 'freeform';
/** Habits that are cut and polished round rather than grown: shaded smooth, not faceted. */
export const POLISHED: ReadonlySet<HabitKind> = new Set<HabitKind>(['cabochon', 'tumbled', 'freeform']);
export type TipKind = 'pyramid' | 'chisel' | 'flat';

/**
 * Material class.
 * 0 clear (refractive), 1 native metal, 2 banded stone, 3 opal (play of colour), 4 labradorite (sheen).
 */
export type MaterialKind = 0 | 1 | 2 | 3 | 4;

export interface Species {
  name: string;
  kind: HabitKind;
  /** Prism side count. */
  sides: number;
  /** Radius over length for the natural habit. */
  aspect: number;
  tip: TipKind;
  /** Termination angle in degrees. */
  tipAngle: number;
  /** How much alternate tip faces are set back (quartz rhombohedral look). */
  alt: number;
  /** Face-to-face irregularity. */
  jit: number;
  /** Cross-section flattening: below 1 gives bladed crystals. */
  flat: number;
  taper: number;
  /** Size of the bevel ring on flat terminations. */
  bevel: number;
  /** Body colour seen through roughly one crystal width (linear RGB, 0..1). */
  col: V3;
  /** Second body colour; each gem lands somewhere between `col` and `col2`. */
  col2: V3;
  /** Colour at the root for zoned species. */
  colBase: V3;
  /** Colour density multiplier. */
  density: number;
  /** Refractive index. */
  ior: number;
  /** Dispersion: index difference between red and blue. */
  disp: number;
  /** Milky inclusions near the root. */
  milk: number;
  /** Healed-fracture veils. */
  veil: number;
  /** Growth striations. Positive runs across the prism, negative along it. */
  stri: number;
  /** Colour zoning: 0 none, 1 along the length, 2 concentrated in the core. */
  zone: 0 | 1 | 2;
  mat: MaterialKind;
  rough: number;
  bump: number;
  /** Metals: how much patina gathers, and its colour. */
  tarnish: number;
  tarnishCol: V3;
  /** Banded stones: 1 parallel layers, 2 concentric shells. */
  band: number;
  bandFreq: number;
  bandThin: number;
  /** Opal and labradorite: brightness of the play of colour, its centre hue (0..1) and how far hues stray from it. */
  fire: number;
  fireHue: number;
  fireSpread: number;
  /** Opal and labradorite: patch scale. Higher is finer. */
  patch: number;
  /** Nuggets: face count and stretch along the growth axis. */
  facets: number;
  elong: number;
  /** Some species occasionally grow a second habit. */
  altKind?: HabitKind;
  altShare: number;
}

const BASE: Species = {
  name: '', kind: 'prism', sides: 6, aspect: 0.2, tip: 'flat', tipAngle: 45, alt: 0, jit: 0.15, flat: 1, taper: 0, bevel: 0.2,
  col: [0.9, 0.95, 0.98], col2: [0.98, 0.97, 0.94], colBase: [1, 1, 1], density: 1, ior: 1.5, disp: 0.01, milk: 0, veil: 0, stri: 0, zone: 0,
  mat: 0, rough: 0.1, bump: 0, tarnish: 0, tarnishCol: [0, 0, 0], band: 0, bandFreq: 3, bandThin: 1, fire: 1, fireHue: 0.5, fireSpread: 1, patch: 3, facets: 14, elong: 1, altShare: 0,
};

const def = (s: Partial<Species> & { name: string }): Species => ({ ...BASE, ...s });

/** Built-in species. Add your own with {@link defineSpecies}. */
export const SPECIES = {
  quartz: def({ name: 'Clear quartz', aspect: 0.125, tip: 'pyramid', tipAngle: 40, alt: 0.6, jit: 0.16, taper: 0.035, col: [0.9, 0.95, 0.98], col2: [0.98, 0.97, 0.94], density: 0.5, ior: 1.55, disp: 0.014, milk: 0.4, veil: 0.75, stri: 0.6 }),
  smoky: def({ name: 'Smoky quartz', aspect: 0.15, tip: 'pyramid', tipAngle: 40, alt: 0.6, jit: 0.16, taper: 0.03, col: [0.46, 0.33, 0.23], col2: [0.72, 0.62, 0.52], density: 1.15, ior: 1.55, disp: 0.014, milk: 0.3, veil: 0.6, stri: 0.6 }),
  amethyst: def({ name: 'Amethyst', aspect: 0.24, tip: 'pyramid', tipAngle: 43, alt: 0.5, jit: 0.14, taper: 0.02, col: [0.44, 0.16, 0.74], col2: [0.62, 0.33, 0.85], colBase: [0.94, 0.88, 0.97], density: 1.5, ior: 1.55, disp: 0.014, milk: 0.45, veil: 0.5, stri: 0.35, zone: 1 }),
  citrine: def({ name: 'Citrine', aspect: 0.17, tip: 'pyramid', tipAngle: 41, alt: 0.55, jit: 0.15, taper: 0.03, col: [0.98, 0.66, 0.14], col2: [1.0, 0.84, 0.46], colBase: [0.99, 0.95, 0.84], density: 1.2, ior: 1.55, disp: 0.014, milk: 0.35, veil: 0.6, stri: 0.5, zone: 1 }),
  rose: def({ name: 'Rose quartz', aspect: 0.2, tip: 'pyramid', tipAngle: 46, alt: 0.4, jit: 0.2, taper: 0.03, col: [0.98, 0.58, 0.66], col2: [0.99, 0.78, 0.8], density: 0.9, ior: 1.55, disp: 0.015, milk: 1.1, veil: 0.8, stri: 0.3 }),
  selenite: def({ name: 'Selenite', aspect: 0.07, tip: 'chisel', tipAngle: 40, alt: 0.2, jit: 0.12, flat: 0.45, taper: 0.006, col: [0.93, 0.94, 0.9], col2: [0.98, 0.96, 0.9], density: 0.5, ior: 1.52, disp: 0.012, milk: 0.6, veil: 0.9, stri: -0.8 }),
  aquamarine: def({ name: 'Aquamarine', aspect: 0.13, tip: 'flat', bevel: 0.14, tipAngle: 45, alt: 0.2, jit: 0.1, taper: 0.004, col: [0.4, 0.85, 0.92], col2: [0.62, 0.92, 0.9], density: 1.0, ior: 1.58, disp: 0.016, milk: 0.2, veil: 0.45, stri: -0.5 }),
  emerald: def({ name: 'Emerald', aspect: 0.2, tip: 'flat', bevel: 0.08, tipAngle: 45, alt: 0.2, jit: 0.1, col: [0.07, 0.7, 0.34], col2: [0.2, 0.8, 0.5], density: 1.5, ior: 1.58, disp: 0.016, milk: 0.25, veil: 1.0, stri: -0.3 }),
  tourmaline: def({ name: 'Tourmaline', aspect: 0.085, tip: 'flat', bevel: 0.4, tipAngle: 62, alt: 0.8, jit: 0.34, taper: 0.004, col: [0.1, 0.62, 0.36], col2: [0.16, 0.5, 0.42], colBase: [0.96, 0.32, 0.54], density: 1.5, ior: 1.63, disp: 0.02, milk: 0.1, veil: 0.4, stri: -0.9, zone: 1 }),
  fluorite: def({ name: 'Fluorite', kind: 'cube', sides: 4, aspect: 0.24, jit: 0.2, col: [0.16, 0.7, 0.5], col2: [0.2, 0.6, 0.72], colBase: [0.45, 0.2, 0.72], density: 1.8, ior: 1.43, disp: 0.008, milk: 0.25, veil: 0.7, zone: 2 }),
  calcite: def({ name: 'Calcite', kind: 'rhomb', sides: 3, aspect: 0.26, jit: 0.15, col: [1.0, 0.8, 0.44], col2: [1.0, 0.92, 0.74], density: 0.9, ior: 1.6, disp: 0.025, milk: 0.35, veil: 0.9 }),
  diamond: def({ name: 'Diamond', kind: 'octa', sides: 4, aspect: 0.26, jit: 0.1, col: [0.96, 0.98, 1.0], col2: [0.99, 0.99, 0.97], density: 0.3, ior: 2.42, disp: 0.055, veil: 0.12 }),
  garnet: def({ name: 'Garnet', kind: 'dodeca', aspect: 0.25, jit: 0.12, col: [0.6, 0.05, 0.09], col2: [0.74, 0.12, 0.1], density: 1.9, ior: 1.79, disp: 0.022, milk: 0.05, veil: 0.15 }),
  ruby: def({ name: 'Ruby', aspect: 0.25, tip: 'flat', bevel: 0.28, tipAngle: 58, alt: 0.5, jit: 0.14, col: [0.9, 0.05, 0.2], col2: [0.95, 0.16, 0.34], density: 1.7, ior: 1.77, disp: 0.018, milk: 0.04, veil: 0.3, stri: 0.25 }),
  sapphire: def({ name: 'Sapphire', aspect: 0.2, tip: 'flat', bevel: 0.3, tipAngle: 66, alt: 0.3, jit: 0.12, taper: 0.11, col: [0.07, 0.2, 0.82], col2: [0.2, 0.42, 0.9], colBase: [0.55, 0.7, 0.95], density: 1.8, ior: 1.77, disp: 0.018, milk: 0.06, veil: 0.3, stri: 0.5, zone: 1 }),
  // Opal and labradorite: an opaque body plus a play of colour, on a polished form. `fireHue` runs along the spectrum
  // (0 violet, 0.2 blue, 0.35 cyan, 0.5 green, 0.7 yellow, 0.85 orange, 1 red). `band` is the share of host rock or dull
  // inclusions, `milk` how milky the body is, `elong` and `flat` the proportions of the polished form.
  opal: def({ name: 'White opal', kind: 'tumbled', aspect: 0.26, jit: 1, col: [0.4, 0.43, 0.5], mat: 3, rough: 0.09, milk: 1, fire: 1.8, fireHue: 0.42, fireSpread: 0.95, patch: 5 }),
  blackOpal: def({ name: 'Black opal', kind: 'cabochon', aspect: 0.26, jit: 1, col: [0.006, 0.01, 0.03], mat: 3, rough: 0.07, fire: 1.35, fireHue: 0.27, fireSpread: 0.3, patch: 2.4 }),
  boulderOpal: def({ name: 'Boulder opal', kind: 'freeform', elong: 0.78, flat: 0.62, aspect: 0.26, jit: 1, col: [0.012, 0.03, 0.17], col2: [0.2, 0.115, 0.055], mat: 3, band: 0.4, rough: 0.1, fire: 1.0, fireHue: 0.21, fireSpread: 0.22, patch: 3.2 }),
  labradorite: def({ name: 'Labradorite', kind: 'freeform', elong: 1, flat: 1, aspect: 0.26, jit: 1, col: [0.04, 0.05, 0.046], mat: 4, band: 0.45, rough: 0.07, fire: 1.0, fireHue: 0.16, fireSpread: 0.14, patch: 1 }),
  obsidian: def({ name: 'Obsidian', kind: 'nugget', facets: 9, elong: 1.5, aspect: 0.26, jit: 0.55, col: [0.05, 0.04, 0.035], col2: [0.1, 0.07, 0.05], density: 2.6, ior: 1.49, disp: 0.008 }),
  // Opaque minerals. For metals `col` is the reflectance; for banded stones `col` / `col2` are the band colours.
  onyx: def({ name: 'Onyx', kind: 'nugget', facets: 14, elong: 1.25, aspect: 0.26, jit: 0.3, col: [0.015, 0.015, 0.02], col2: [0.86, 0.84, 0.8], mat: 2, band: 1, bandFreq: 2.2, bandThin: 5, rough: 0.16, bump: 0.12 }),
  malachite: def({ name: 'Malachite', kind: 'nugget', facets: 20, elong: 0.9, aspect: 0.3, jit: 0.2, col: [0.004, 0.09, 0.05], col2: [0.07, 0.5, 0.3], mat: 2, band: 2, bandFreq: 5.5, bandThin: 1, rough: 0.3, bump: 0.18 }),
  pyrite: def({ name: 'Pyrite', kind: 'cube', altKind: 'pyrito', altShare: 0.3, aspect: 0.24, jit: 0.16, col: [0.9, 0.78, 0.5], col2: [0.82, 0.72, 0.48], mat: 1, rough: 0.14, bump: 0.04, stri: -0.9, tarnish: 0.08, tarnishCol: [0.12, 0.1, 0.07] }),
  gold: def({ name: 'Gold', kind: 'nugget', altKind: 'octa', altShare: 0.2, facets: 15, elong: 1.3, aspect: 0.24, jit: 0.45, col: [1.0, 0.7, 0.24], col2: [1.0, 0.64, 0.2], mat: 1, rough: 0.2, bump: 0.45 }),
  silver: def({ name: 'Silver', sides: 5, aspect: 0.06, tip: 'pyramid', tipAngle: 62, alt: 0.6, jit: 0.5, flat: 0.8, taper: 0.03, col: [0.97, 0.96, 0.93], col2: [0.9, 0.9, 0.88], mat: 1, rough: 0.18, bump: 0.25, stri: -0.6, tarnish: 0.3, tarnishCol: [0.05, 0.05, 0.06] }),
  copper: def({ name: 'Copper', kind: 'nugget', facets: 12, elong: 1.7, aspect: 0.22, jit: 0.5, col: [0.96, 0.5, 0.33], col2: [0.9, 0.42, 0.27], mat: 1, rough: 0.26, bump: 0.45, tarnish: 0.3, tarnishCol: [0.07, 0.26, 0.21] }),
} satisfies Record<string, Species>;

export type SpeciesKey = keyof typeof SPECIES;
export const SPECIES_KEYS = Object.keys(SPECIES) as SpeciesKey[];

/** Dark host rock a cluster grows on. Not listed in {@link SPECIES}. */
export const MATRIX: Species = def({ name: 'Matrix', kind: 'nugget', facets: 15, elong: 0.36, aspect: 0.5, jit: 0.45, col: [0.035, 0.034, 0.036], col2: [0.06, 0.058, 0.056], mat: 2, band: 1, bandFreq: 0.6, bandThin: 1, rough: 0.7, bump: 0.7 });

/** Build a custom species from a built-in one (or from scratch) and a few overrides. */
export function defineSpecies(overrides: Partial<Species> & { name: string }, from: SpeciesKey | Species = 'quartz'): Species {
  const base = typeof from === 'string' ? SPECIES[from] : from;
  return { ...base, ...overrides };
}

export function resolveSpecies(species: SpeciesKey | Species | undefined): Species {
  if (!species) return SPECIES.quartz;
  if (typeof species === 'string') {
    const s = (SPECIES as Record<string, Species>)[species];
    if (!s) throw new Error(`procedural-gems: unknown species "${species}". Known: ${SPECIES_KEYS.join(', ')}`);
    return s;
  }
  return species;
}
