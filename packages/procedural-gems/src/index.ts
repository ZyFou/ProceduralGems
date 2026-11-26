export { Gem, splitOptions, type GemOptions } from './gem';
export { GemGeometry } from './geometry';
export { GemMaterial, DEFAULT_LOOK, QUALITY, type GemLook, type GemQuality, type DispersionMode } from './material';
export { createPhysicalMaterial } from './physical';
export { SPECIES, SPECIES_KEYS, MATRIX, defineSpecies, resolveSpecies, type Species, type SpeciesKey, type HabitKind, type TipKind, type MaterialKind } from './species';
export { ENVIRONMENTS, ENVIRONMENT_NAMES, resolveEnvironment, type Environment, type EnvironmentName } from './environments';
export {
  SHAPES, DEFAULT_RECIPE, HEADER, buildSolids, fitSolids, generateGem, meshSolids, matchSolids, mixSolids, polygonize, parseColor, resolveRecipe,
  type GemRecipe, type GemShape, type GemMeshData, type Solid, type SolidMorph, type ColorInput,
} from './build';
export { habitPlanes, brilliantPlanes, stepPlanes, princessPlanes, rosePlanes, shardPlanes, scalePlanes, type BrilliantOptions, type Ending } from './planes';
export { makeRng, kelvin, type Plane, type V3, type Rng } from './math';
export { GEM_VERTEX, GEM_FRAGMENT } from './shaders/gem';

/** Package version, replaced at build time. */
export const VERSION: string = typeof __GEMS_VERSION__ === 'string' ? __GEMS_VERSION__ : '0.0.0-dev';
declare const __GEMS_VERSION__: string | undefined;
