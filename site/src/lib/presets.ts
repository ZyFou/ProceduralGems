import { DEFAULT_LOOK, DEFAULT_RECIPE, ENVIRONMENT_NAMES, SHAPES, SPECIES, type GemOptions, type SpeciesKey } from 'procedural-gems';

/** Everything the playground can change, with the library defaults filled in. */
export type PlaygroundState = Required<Omit<GemOptions, 'envMap' | 'bounces' | 'dispersionMode' | 'color' | 'ior' | 'dispersion'>> & {
  species: SpeciesKey;
  /** Custom body colour; empty means "use the species colour". */
  color: string;
  spin: number;
  shimmer: number;
};

const { envMap: _envMap, bounces: _b, dispersionMode: _d, ...look } = DEFAULT_LOOK;
void _envMap; void _b; void _d;

export const DEFAULT_STATE: PlaygroundState = {
  ...DEFAULT_RECIPE, ...look, species: 'amethyst', shape: 'brilliant', seed: 7, color: '', spin: 0.25, shimmer: 0.12,
};

export interface Preset { id: string; name: string; sub?: string; state: Partial<PlaygroundState> }

export const PRESETS: Preset[] = [
  { id: 'amethyst', name: 'Amethyst brilliant', state: { species: 'amethyst', shape: 'brilliant', seed: 7 } },
  { id: 'diamond', name: 'Diamond', state: { species: 'diamond', shape: 'brilliant', seed: 1, environment: 'void' } },
  { id: 'emerald', name: 'Emerald cut', state: { species: 'emerald', shape: 'step', seed: 4 } },
  { id: 'quartz', name: 'Quartz cluster', state: { species: 'quartz', shape: 'cluster', seed: 12 } },
  { id: 'ruby', name: 'Ruby oval', state: { species: 'ruby', shape: 'oval', seed: 3 } },
  { id: 'citrine', name: 'Citrine burst', state: { species: 'citrine', shape: 'burst', seed: 5, environment: 'ember' } },
  { id: 'sapphire', name: 'Sapphire princess', state: { species: 'sapphire', shape: 'princess', seed: 2, environment: 'glacier' } },
  { id: 'tourmaline', name: 'Tourmaline point', state: { species: 'tourmaline', shape: 'crystal', seed: 9 } },
  { id: 'rose', name: 'Rose quartz', state: { species: 'rose', shape: 'rose', seed: 6 } },
  { id: 'fluorite', name: 'Fluorite cube', state: { species: 'fluorite', shape: 'crystal', seed: 8 } },
  { id: 'opal', name: 'Black opal', sub: 'Cabochon', state: { species: 'blackOpal', shape: 'crystal', seed: 11 } },
  { id: 'labradorite', name: 'Labradorite', sub: 'Polished freeform', state: { species: 'labradorite', shape: 'crystal', seed: 4 } },
  { id: 'whiteOpal', name: 'White opal', sub: 'Tumbled', state: { species: 'opal', shape: 'crystal', seed: 6 } },
  { id: 'gold', name: 'Gold nugget', state: { species: 'gold', shape: 'crystal', seed: 14 } },
];

/** Playground state → options for the library. Leaves out anything still at its default. */
export function toOptions(s: PlaygroundState, minimal = false): GemOptions {
  const { spin: _s, shimmer: _h, color, ...rest } = s;
  void _s; void _h;
  const o: Record<string, unknown> = { ...rest };
  if (color) o.color = color;
  if (!minimal) return o as GemOptions;
  const base = { ...DEFAULT_RECIPE, ...look } as Record<string, unknown>;
  for (const k of Object.keys(o)) if (o[k] === base[k]) delete o[k];
  o.species = s.species;
  // options that do nothing for this shape only add noise to exported code
  const natural = ['crystal', 'double', 'cluster', 'burst'].includes(s.shape);
  if (!natural) { delete o.slender; delete o.sharp; }
  if (s.shape !== 'cluster' && s.shape !== 'burst') { delete o.count; delete o.spread; delete o.matrix; }
  return o as GemOptions;
}

export const speciesOptions = (Object.keys(SPECIES) as SpeciesKey[]).map((k) => ({ value: k, label: SPECIES[k].name }));

export function encodeState(s: PlaygroundState): string {
  const diff: Record<string, unknown> = {};
  for (const k of Object.keys(s) as (keyof PlaygroundState)[]) if (s[k] !== DEFAULT_STATE[k]) diff[k] = s[k];
  return encodeURIComponent(JSON.stringify(diff));
}

export function decodeState(text: string | null): PlaygroundState {
  if (!text) return DEFAULT_STATE;
  try {
    const diff = JSON.parse(decodeURIComponent(text)) as Record<string, unknown>, out = { ...DEFAULT_STATE } as Record<string, unknown>;
    // only accept known keys of the right type: this comes from a URL
    for (const k of Object.keys(DEFAULT_STATE)) if (typeof diff[k] === typeof out[k]) out[k] = diff[k];
    if (!(String(out.species) in SPECIES)) out.species = DEFAULT_STATE.species;
    if (!(SHAPES as readonly string[]).includes(String(out.shape))) out.shape = DEFAULT_STATE.shape;
    if (!(ENVIRONMENT_NAMES as string[]).includes(String(out.environment))) out.environment = DEFAULT_STATE.environment;
    if (!['low', 'medium', 'high'].includes(String(out.quality))) out.quality = DEFAULT_STATE.quality;
    if (out.color && !/^#[0-9a-f]{6}$/i.test(String(out.color))) out.color = '';
    return out as unknown as PlaygroundState;
  } catch {
    return DEFAULT_STATE;
  }
}
