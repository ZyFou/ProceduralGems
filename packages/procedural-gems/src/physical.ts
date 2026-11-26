import { Color, MeshPhysicalMaterial, MeshStandardMaterial, type Material } from 'three';
import { parseColor, resolveRecipe, type GemRecipe } from './build';
import { v3 } from './math';
import { resolveSpecies } from './species';

/**
 * A standard three.js material approximating a species: transmission and attenuation for clear stones,
 * metalness for native metals. Use it where {@link GemMaterial} cannot go: WebGPURenderer, path tracers,
 * glTF export, or when the gem has to refract the scene behind it.
 */
export function createPhysicalMaterial(recipe: Partial<GemRecipe> = {}): Material {
  const R = resolveRecipe(recipe), S = resolveSpecies(R.species);
  const col = R.color !== undefined ? parseColor(R.color) : v3.mix(S.col, S.col2, 0.4);
  const color = new Color().setRGB(col[0], col[1], col[2]);
  if (S.mat === 1) return new MeshStandardMaterial({ name: S.name, color, metalness: 1, roughness: S.rough, flatShading: true });
  if (S.mat === 2) return new MeshStandardMaterial({ name: S.name, color: new Color().setRGB(...v3.mix(S.col, S.col2, 0.5)), metalness: 0, roughness: Math.max(S.rough, 0.2), flatShading: true });
  if (S.mat >= 3) return new MeshPhysicalMaterial({ name: S.name, color, metalness: 0, roughness: 0.15, flatShading: true, iridescence: 1, iridescenceIOR: 1.45 });
  const ior = R.ior ?? S.ior, disp = R.dispersion ?? S.disp;
  const m = new MeshPhysicalMaterial({
    name: S.name, color: 0xffffff, metalness: 0, roughness: 0.02, flatShading: true,
    transmission: 1, ior: Math.min(ior, 2.333), thickness: R.size * 0.6,
    attenuationColor: color, attenuationDistance: (R.size * 0.45) / Math.max(S.density, 0.05),
    specularIntensity: 1,
  });
  // KHR_materials_dispersion, available from three r164
  if ('dispersion' in m) (m as MeshPhysicalMaterial & { dispersion: number }).dispersion = (20 * disp) / Math.max(ior - 1, 0.1);
  return m;
}
