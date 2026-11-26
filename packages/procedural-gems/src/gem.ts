import { Mesh } from 'three';
import { buildSolids, matchSolids, mixSolids, resolveRecipe, type GemRecipe, type Solid, type SolidMorph } from './build';
import { GemGeometry } from './geometry';
import { GemMaterial, LOOK_KEYS, type GemLook } from './material';

/** Shape (`GemRecipe`) and shading (`GemLook`) in one flat object. */
export type GemOptions = Partial<GemRecipe> & Partial<GemLook>;

const RECIPE_KEYS = ['species', 'shape', 'seed', 'size', 'slender', 'sharp', 'irregular', 'count', 'spread', 'matrix', 'color', 'ior', 'dispersion'] as const satisfies readonly (keyof GemRecipe)[];

/** Split a flat options object into the part that rebuilds geometry and the part that only moves uniforms. */
export function splitOptions(o: GemOptions): { recipe: Partial<GemRecipe>; look: Partial<GemLook> } {
  const recipe: Record<string, unknown> = {}, look: Record<string, unknown> = {};
  for (const k of RECIPE_KEYS) if (o[k] !== undefined) recipe[k] = o[k];
  for (const k of LOOK_KEYS) if (o[k] !== undefined) look[k] = o[k];
  return { recipe: recipe as Partial<GemRecipe>, look: look as Partial<GemLook> };
}

interface MorphCache { key: string; a: Solid[]; b: Solid[]; match: SolidMorph | null }

/**
 * A procedural gem, ready to add to a scene.
 *
 * ```ts
 * const gem = new Gem({ species: 'amethyst', shape: 'brilliant', seed: 7 });
 * scene.add(gem);
 * gem.set({ species: 'emerald', hue: 12 });
 * ```
 */
export class Gem extends Mesh<GemGeometry, GemMaterial> {
  readonly isGem = true;
  recipe: GemRecipe;
  private cache: MorphCache | null = null;

  constructor(options: GemOptions = {}) {
    const { recipe, look } = splitOptions(options);
    const full = resolveRecipe(recipe), geometry = new GemGeometry(full);
    super(geometry, new GemMaterial({ ...look, data: geometry.data }));
    this.recipe = full;
    this.name = 'Gem';
  }

  /** Change anything. Shape options regrow the gem (about a millisecond); look options only touch uniforms. */
  set(options: GemOptions): this {
    const { recipe, look } = splitOptions(options);
    if (Object.keys(recipe).length) {
      this.recipe = resolveRecipe({ ...this.recipe, ...recipe });
      this.geometry.setRecipe(this.recipe);
      this.material.data = this.geometry.data;
    }
    if (Object.keys(look).length) this.material.setLook(look);
    return this;
  }

  /**
   * Show the gem a fraction `t` of the way from recipe `from` to recipe `to`.
   *
   * Two single stones blend face by face: matching facets rotate into place and new ones grow out of
   * edges. Clusters and bursts cannot blend that way, so they switch at the halfway point; the return
   * value tells you which happened (`true` = continuous) so you can cover a switch with a scale dip.
   */
  morph(from: Partial<GemRecipe>, to: Partial<GemRecipe>, t: number): boolean {
    const key = JSON.stringify([from, to]);
    let c = this.cache;
    if (!c || c.key !== key) {
      const a = buildSolids(from), b = buildSolids(to);
      c = this.cache = { key, a, b, match: a.length === 1 && b.length === 1 ? matchSolids(a[0], b[0]) : null };
    }
    const solids = c.match ? [mixSolids(c.match, t)] : t < 0.5 ? c.a : c.b;
    if (solids !== this.geometry.solids) {
      this.geometry.setSolids(solids);
      this.material.data = this.geometry.data;
    }
    this.recipe = resolveRecipe(t < 0.5 ? from : to);
    return c.match !== null;
  }

  /** Solids currently shown: planes, faces and optical constants. */
  get solids(): Solid[] { return this.geometry.solids; }

  /** Free GPU resources. Call when you remove the gem for good. */
  override dispose(): void {
    // Object3D.dispose only exists in recent three releases
    (Mesh.prototype as { dispose?: () => void }).dispose?.call(this);
    this.geometry.dispose();
    this.material.dispose();
    this.cache = null;
  }
}
