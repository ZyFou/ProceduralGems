import { BufferAttribute, BufferGeometry, DataTexture, DynamicDrawUsage, FloatType, NearestFilter, RGBAFormat, Sphere, Vector3 } from 'three';
import { HEADER, buildSolids, countVertices, maxPlanes, meshSolids, type GemMeshData, type GemRecipe, type Solid } from './build';

/**
 * Triangles for one gem (a single stone or a whole cluster) plus the float texture the material traces
 * against. Attributes: `position`, flat `normal`, and `gemId` (which solid a vertex belongs to).
 *
 * The geometry works with any three.js material. Pair it with {@link GemMaterial} for the ray-traced look,
 * or with a standard material when you only need the shape.
 */
export class GemGeometry extends BufferGeometry {
  readonly isGemGeometry = true;
  /** One row per solid: optical constants, then its planes. Bind it to `GemMaterial.data`. */
  data!: DataTexture;
  solids: Solid[] = [];
  private mesh: GemMeshData | null = null;

  constructor(source: Partial<GemRecipe> | Solid[] = {}) {
    super();
    this.name = 'GemGeometry';
    this.setSolids(Array.isArray(source) ? source : buildSolids(source));
  }

  /** Rebuild from a recipe. Buffers are reused when they are large enough. */
  setRecipe(recipe: Partial<GemRecipe>): this {
    return this.setSolids(buildSolids(recipe));
  }

  /** Replace the solids. This is what morphing calls every frame, so it avoids reallocating. */
  setSolids(solids: Solid[]): this {
    const nv = countVertices(solids), width = HEADER + maxPlanes(solids);
    let m = this.mesh;
    const fits = m && m.positions.length >= nv * 3 && m.dataWidth >= width && m.dataHeight === solids.length;
    if (!m || !fits) {
      // leave headroom: a morph in progress usually needs a few more faces than either end
      const cap = Math.ceil(nv * (m ? 1.6 : 1.25)) + 24, w = Math.ceil((width + (m ? 12 : 4)) / 8) * 8;
      m = this.mesh = {
        positions: new Float32Array(cap * 3), normals: new Float32Array(cap * 3), ids: new Float32Array(cap), vertexCount: 0,
        data: new Float32Array(w * solids.length * 4), dataWidth: w, dataHeight: solids.length, radius: 0,
      };
      const attr = (a: Float32Array, n: number) => new BufferAttribute(a, n).setUsage(DynamicDrawUsage);
      this.setAttribute('position', attr(m.positions, 3));
      this.setAttribute('normal', attr(m.normals, 3));
      this.setAttribute('gemId', attr(m.ids, 1));
      this.data?.dispose();
      this.data = new DataTexture(m.data, m.dataWidth, m.dataHeight, RGBAFormat, FloatType);
      this.data.minFilter = this.data.magFilter = NearestFilter;
      this.data.generateMipmaps = false;
    }
    meshSolids(solids, m);
    this.solids = solids;
    this.setDrawRange(0, m.vertexCount);
    for (const k of ['position', 'normal', 'gemId']) (this.getAttribute(k) as BufferAttribute).needsUpdate = true;
    this.data.needsUpdate = true;
    this.boundingSphere = new Sphere(new Vector3(), m.radius);
    this.boundingBox = null;
    return this;
  }

  /** Radius of the bounding sphere around the gem's centre. */
  get radius(): number { return this.mesh?.radius ?? 0; }

  /** Tight copies of the vertex data, for exporters. */
  toArrays(): { positions: Float32Array; normals: Float32Array; ids: Float32Array } {
    const m = this.mesh!, n = m.vertexCount;
    return { positions: m.positions.slice(0, n * 3), normals: m.normals.slice(0, n * 3), ids: m.ids.slice(0, n) };
  }

  override dispose(): void {
    this.data?.dispose();
    super.dispose();
  }
}
