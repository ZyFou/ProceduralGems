// Recipe → convex solids → triangles + the per-solid data the shader reads.
// Pure data in, typed arrays out: no three.js here, so this can run in a worker or on a server.
import { TAU, basisOf, clamp, leanAxis, lerp, makeRng, rad, tiltAxis, v3, type Plane, type Rng, type V3 } from './math';
import { brilliantPlanes, habitPlanes, matrixPlanes, princessPlanes, rosePlanes, scalePlanes, shardPlanes, stepPlanes } from './planes';
import { MATRIX, POLISHED, resolveSpecies, type Species, type SpeciesKey } from './species';

export const SHAPES = ['crystal', 'double', 'cluster', 'burst', 'brilliant', 'oval', 'step', 'princess', 'rose', 'shard'] as const;
export type GemShape = (typeof SHAPES)[number];

/** Linear RGB triple, `#rrggbb` string, or `0xrrggbb` number (the last two are read as sRGB). */
export type ColorInput = V3 | string | number;

export interface GemRecipe {
  /** Mineral: sets colour, optics and the natural habit. */
  species: SpeciesKey | Species;
  /** Natural growth (`crystal`, `double`, `cluster`, `burst`) or a lapidary cut. */
  shape: GemShape;
  /** Same seed, same gem. */
  seed: number;
  /** Diameter of the bounding sphere, in local units. */
  size: number;
  /** Above 1 gives thinner crystals. Natural shapes only. */
  slender: number;
  /** Above 1 gives sharper terminations. Natural shapes only. */
  sharp: number;
  /** Face-to-face irregularity. 0 is a textbook crystal or an ideal cut. */
  irregular: number;
  /** Large crystals in a cluster or burst. 0 picks a number from the seed. */
  count: number;
  /** How far cluster crystals lean apart, in degrees. */
  spread: number;
  /** Grow clusters on a piece of dark host rock. */
  matrix: boolean;
  /** Override the body colour. */
  color?: ColorInput;
  /** Override the refractive index. */
  ior?: number;
  /** Override dispersion. */
  dispersion?: number;
}

export const DEFAULT_RECIPE: GemRecipe = {
  species: 'quartz', shape: 'crystal', seed: 1, size: 1, slender: 1, sharp: 1, irregular: 1, count: 0, spread: 38, matrix: true,
};

export function resolveRecipe(input: Partial<GemRecipe> = {}): GemRecipe {
  const r: GemRecipe = { ...DEFAULT_RECIPE };
  for (const k of Object.keys(input) as (keyof GemRecipe)[]) if (input[k] !== undefined) (r as unknown as Record<string, unknown>)[k] = input[k];
  if (!SHAPES.includes(r.shape)) throw new Error(`procedural-gems: unknown shape "${r.shape}". Known: ${SHAPES.join(', ')}`);
  return r;
}

export function parseColor(c: ColorInput): V3 {
  if (Array.isArray(c)) return [c[0], c[1], c[2]];
  let n: number;
  if (typeof c === 'number') n = c;
  else {
    let h = c.trim().replace(/^#/, '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    n = parseInt(h, 16);
    if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`procedural-gems: cannot read colour "${c}". Use "#rrggbb", 0xrrggbb or [r, g, b].`);
  }
  const lin = (x: number) => { const s = x / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)];
}

/** One convex crystal or cut stone. */
export interface Solid {
  planes: Plane[];
  /** Polygon per visible face; `pi` indexes `planes`. */
  faces: { pi: number; poly: V3[] }[];
  /** Plane 0 is a buried root: rays reaching it see rock instead of escaping. */
  rooted: boolean;
  /** Polished round: vertex normals are averaged across faces instead of following each facet. */
  smooth: boolean;
  base: V3;
  axis: V3;
  length: number;
  radius: number;
  /** Transmission colour at the root and in the body (or reflectance / band colours for opaque kinds). */
  colA: V3;
  colB: V3;
  density: number;
  /** Path length at which `colA` / `colB` are reached. */
  refLen: number;
  zone: number;
  milk: number;
  veil: number;
  stri: number;
  glow: number;
  seed: number;
  ior: number;
  disp: number;
  mat: number;
  rough: number;
  bandFreq: number;
  bump: number;
  veil0: Plane;
  veil1: Plane;
}

// ───────────────────────── convex clipping ─────────────────────────
function clipPoly(poly: V3[], n: ArrayLike<number>, d: number): V3[] {
  const m = poly.length;
  let cut = false;
  for (let i = 0; i < m; i++) if (n[0] * poly[i][0] + n[1] * poly[i][1] + n[2] * poly[i][2] > d) { cut = true; break; }
  if (!cut) return poly;
  const out: V3[] = [];
  for (let i = 0; i < m; i++) {
    const a = poly[i], b = poly[(i + 1) % m];
    const da = n[0] * a[0] + n[1] * a[1] + n[2] * a[2] - d, db = n[0] * b[0] + n[1] * b[1] + n[2] * b[2] - d;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return out;
}

/** Faces of the convex solid `{ p : n_i · p <= d_i }`, wound counter-clockwise seen from outside. */
export function polygonize(pls: Plane[], scale: number): { pi: number; poly: V3[] }[] {
  const faces: { pi: number; poly: V3[] }[] = [], eps = scale * 1e-5, S = scale * 64;
  for (let i = 0; i < pls.length; i++) {
    const n = pls[i], d = n[3], [t, b] = basisOf(n);
    const c: V3 = [n[0] * d, n[1] * d, n[2] * d];
    let poly: V3[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, w]) => [c[0] + (t[0] * u + b[0] * w) * S, c[1] + (t[1] * u + b[1] * w) * S, c[2] + (t[2] * u + b[2] * w) * S]);
    for (let j = 0; j < pls.length && poly.length >= 3; j++) if (j !== i) poly = clipPoly(poly, pls[j], pls[j][3]);
    const clean: V3[] = [];
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k], p = clean.length ? clean[clean.length - 1] : poly[poly.length - 1];
      if (Math.abs(a[0] - p[0]) + Math.abs(a[1] - p[1]) + Math.abs(a[2] - p[2]) > eps) clean.push(a);
    }
    if (clean.length < 3) continue;
    let area = 0;
    for (let k = 1; k < clean.length - 1; k++) area += v3.len(v3.cross(v3.sub(clean[k], clean[0]), v3.sub(clean[k + 1], clean[0])));
    if (area > scale * scale * 1e-6) faces.push({ pi: i, poly: clean });
  }
  return faces;
}

// ───────────────────────── solids ─────────────────────────
interface Frame { base: V3; axis: V3; roll?: number }

/** Clip local planes into faces, drop planes that ended up with no face, and move everything into gem space. */
function makeSolid(S: Species, local: Plane[], rooted: boolean, fr: Frame, L: number, r: number, rf: Rng, cut = false): Solid | null {
  const blocky = S.kind !== 'prism' || cut, smooth = !cut && POLISHED.has(S.kind);
  const lf = polygonize(local, Math.max(L, r));
  if (lf.length < 4) return null;
  const { base, axis } = fr;
  const [e1, e2] = basisOf(axis), roll = fr.roll ?? rf() * TAU, cr = Math.cos(roll), sr = Math.sin(roll);
  const ex = v3.add(v3.mul(e1, cr), v3.mul(e2, sr)), ez = v3.cross(ex, axis);
  const W = (p: ArrayLike<number>): V3 => [base[0] + ex[0] * p[0] + axis[0] * p[1] + ez[0] * p[2], base[1] + ex[1] * p[0] + axis[1] * p[1] + ez[1] * p[2], base[2] + ex[2] * p[0] + axis[2] * p[1] + ez[2] * p[2]];
  const WN = (n: ArrayLike<number>): V3 => [ex[0] * n[0] + axis[0] * n[1] + ez[0] * n[2], ex[1] * n[0] + axis[1] * n[1] + ez[1] * n[2], ex[2] * n[0] + axis[2] * n[1] + ez[2] * n[2]];
  const keep = new Set<number>(rooted ? [0] : []);
  for (const f of lf) keep.add(f.pi);
  const remap = new Map<number, number>(), planes: Plane[] = [];
  for (let i = 0; i < local.length; i++) {
    if (!keep.has(i)) continue;
    const n = WN(local[i]);
    remap.set(i, planes.length);
    planes.push([n[0], n[1], n[2], local[i][3] + v3.dot(n, base)]);
  }
  const faces = lf.map((f) => ({ pi: remap.get(f.pi)!, poly: f.poly.map(W) }));

  const mat = S.mat, opaque = mat !== 0;
  const body = v3.mix(S.col, S.col2, Math.pow(rf(), 1.4));
  let colA = S.zone ? v3.mix(S.colBase, body, S.zone === 2 ? 0 : 0.12) : body, colB = body;
  // cut stones are picked for clarity: far fewer inclusions than rough crystals
  let zone: number = S.zone, milk = S.milk * (0.5 + rf()) * (cut ? 0.1 : 1), veil = S.veil * (0.3 + 1.1 * rf()) * (cut ? 0.12 : 1);
  if (mat === 1) { colA = body; colB = S.tarnishCol; zone = 0; milk = S.tarnish * (0.5 + rf()); }
  else if (mat === 2) { colA = S.col; colB = S.col2; zone = S.band; veil = S.bandThin; }
  else if (mat >= 3) { colA = S.col; colB = S.col2; zone = S.band; milk = S.fire; veil = S.fireHue; }   // body, host rock, rock share, fire, hue
  const size = blocky && !cut ? r * 1.6 : L;
  const mkVeil = (): Plane => {
    const h = size * (0.15 + 0.6 * rf()), [a, b] = basisOf(axis), ph = rf() * TAU;
    const n = v3.norm(v3.add(v3.mul(axis, 0.25 + rf() * 0.9), v3.add(v3.mul(a, Math.cos(ph)), v3.mul(b, Math.sin(ph)))));
    return [n[0], n[1], n[2], v3.dot(n, v3.madd(base, axis, h))];
  };
  let veil0 = mkVeil();
  const veil1 = mkVeil();
  if (mat === 4) {
    // labradorite: this plane is the twinning plane. Keep it near the broad face, so the sheen shows from the front.
    const n = v3.norm(v3.add(ez, v3.add(v3.mul(ex, (rf() - 0.5) * 0.5), v3.mul(axis, (rf() - 0.5) * 0.4))));
    veil0 = [n[0], n[1], n[2], 0];
  }
  return {
    planes, faces, rooted, smooth, base, axis, length: size, radius: r,
    colA, colB, density: S.density, refLen: cut ? 2.4 * r : 2 * r, zone, milk, veil,
    stri: mat >= 3 ? S.fireSpread : blocky && mat !== 1 ? 0 : S.stri, glow: opaque ? 0 : 0.6 + 0.8 * rf(), seed: rf(),
    ior: S.ior, disp: S.disp, mat, rough: S.rough, bandFreq: mat >= 3 ? S.patch : S.bandFreq || 3, bump: mat >= 3 ? S.milk : S.bump, veil0, veil1,
  };
}

function tune(R: GemRecipe): Species {
  const S = resolveSpecies(R.species);
  const out: Species = { ...S, aspect: S.aspect / R.slender, tipAngle: clamp(S.tipAngle / R.sharp, 14, 76), jit: S.jit * R.irregular, alt: S.alt * R.irregular };
  if (R.color !== undefined) {
    const c = parseColor(R.color);
    out.col = c; out.col2 = v3.mix(c, [1, 1, 1], 0.28);
    if (S.mat === 2) out.col2 = v3.mix(c, [1, 1, 1], 0.6);
    if (S.mat >= 3) out.col2 = S.col2;
  }
  if (R.ior !== undefined) out.ior = R.ior;
  if (R.dispersion !== undefined) out.disp = R.dispersion;
  return out;
}

const UP: V3 = [0, 1, 0];

/** Grow the solids of a recipe, centred on the origin and scaled so the bounding sphere has diameter `size`. */
export function buildSolids(input: Partial<GemRecipe> = {}): Solid[] {
  const R = resolveRecipe(input), S = tune(R), rf = makeRng(Math.imul(R.seed | 0, 9781) + 11);
  const solids: Solid[] = [];
  const add = (s: Solid | null) => { if (s) solids.push(s); return !!s; };
  const prism = S.kind === 'prism';

  switch (R.shape) {
    case 'crystal':
    case 'double': {
      const L = 1, r = prism ? L * S.aspect * (0.92 + 0.16 * rf()) : 0.5;
      const ending = R.shape === 'double' || !prism ? 'double' : 'base';
      // polished forms keep their orientation: the broad face looks toward +Z
      add(makeSolid(S, habitPlanes(S, L, r, rf, ending), false, { base: prism ? [0, 0, 0] : [0, -0.55 * r, 0], axis: UP, roll: POLISHED.has(S.kind) ? Math.PI / 2 : undefined }, L, r, rf));
      break;
    }
    case 'cluster': {
      const spread = rad(R.spread), nBig = R.count > 0 ? R.count : 3 + Math.floor(rf() * 4), phi0 = rf() * TAU;
      const grow = (base: V3, axis: V3, L: number, r: number) => add(makeSolid(S, habitPlanes(S, L, r, rf, 'rooted'), true, { base, axis }, L, r, rf));
      for (let i = 0; i < nBig; i++) {
        const phi = phi0 + (i / nBig) * TAU + (rf() - 0.5);
        const L = i === 0 ? 1 : 0.42 + 0.46 * rf(), r = L * S.aspect * (0.8 + 0.45 * rf());
        if (i === 0) { grow([0, 0, 0], tiltAxis(UP, rf() * 0.25 * spread, phi), L, r); continue; }
        const dd = r * (0.9 + 0.9 * rf()) + (prism ? 0.04 : r);
        const base: V3 = [Math.cos(phi) * dd, 0, Math.sin(phi) * dd];
        grow(base, leanAxis(UP, base, spread * (0.45 + 0.8 * rf())), L, r);
      }
      const nSmall = Math.floor(16 * (0.6 + 0.8 * rf()));
      for (let k = 0; k < nSmall; k++) {
        const dd = (0.06 + 0.36 * Math.pow(rf(), 0.8)) * (prism ? 1 : 1.2), a = rf() * TAU;
        const base: V3 = [Math.cos(a) * dd, 0, Math.sin(a) * dd];
        const L = 0.07 + 0.24 * Math.pow(rf(), 2.2), r = L * S.aspect * (1.1 + 0.7 * rf());
        grow(base, leanAxis(UP, base, Math.min(1.1, spread * (0.3 + rf()) + dd * 0.4)), L, r);
      }
      if (R.matrix) {
        // sized to the footprint of the crystals, and sunk so its top sits just above their roots
        let reach = 0.3;
        for (const s of solids) reach = Math.max(reach, Math.hypot(s.base[0], s.base[2]) + s.radius * 1.5);
        const r = Math.min(reach * 0.98, 0.56);
        add(makeSolid(MATRIX, matrixPlanes(rf, r, 0.3), false, { base: [0, -r * 0.3 + 0.03, 0], axis: UP, roll: 0 }, 1, r, rf));
      }
      break;
    }
    case 'burst': {
      const nBig = R.count > 0 ? R.count : 11 + Math.floor(rf() * 6), n = nBig + Math.floor(nBig * 1.1), ph = rf() * TAU;
      for (let i = 0; i < n; i++) {
        const y = 1 - (2 * (i + 0.5)) / n, rr = Math.sqrt(1 - y * y), a = ph + i * 2.39996;
        const dir = v3.norm([Math.cos(a) * rr + (rf() - 0.5) * 0.5, y + (rf() - 0.5) * 0.5, Math.sin(a) * rr + (rf() - 0.5) * 0.5]);
        const big = i % 2 === 0 || !prism;
        const L = big ? (i < 4 ? 0.85 + 0.15 * rf() : 0.5 + 0.45 * rf()) : 0.18 + 0.3 * rf();
        const r = prism ? L * S.aspect * (0.8 + 0.5 * rf()) : L * 0.3;
        add(makeSolid(S, habitPlanes(S, L, r, rf, 'rooted'), true, { base: v3.mul(dir, prism ? 0.03 : 0.12), axis: dir }, L, r, rf));
      }
      break;
    }
    default: {
      const irr = R.irregular * 0.25;
      let planes: Plane[];
      if (R.shape === 'brilliant') planes = brilliantPlanes(rf, irr);
      else if (R.shape === 'oval') planes = scalePlanes(brilliantPlanes(rf, irr), 1.38, 1, 1);
      else if (R.shape === 'step') planes = stepPlanes(rf, irr);
      else if (R.shape === 'princess') planes = princessPlanes(rf, irr);
      else if (R.shape === 'rose') planes = rosePlanes(rf, irr);
      else planes = shardPlanes(rf, R.irregular);
      // find the extent first so zoning and inclusions run from the culet to the table
      let lo = Infinity, hi = -Infinity, rr = 0;
      for (const f of polygonize(planes, 2)) for (const p of f.poly) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); rr = Math.max(rr, Math.hypot(p[0], p[2])); }
      if (!Number.isFinite(lo)) break;
      const shifted: Plane[] = planes.map((p) => [p[0], p[1], p[2], p[3] - p[1] * lo]);
      add(makeSolid(S, shifted, false, { base: [0, lo, 0], axis: UP, roll: Math.PI / 2 }, hi - lo, Math.min(rr, (hi - lo) * 0.75), rf, true));
    }
  }
  if (!solids.length) throw new Error('procedural-gems: this recipe produced no solid. Try a different seed or less extreme parameters.');
  fitSolids(solids, R.size);
  return solids;
}

/** Centre the solids on their bounding box and scale them so the bounding sphere has diameter `size`. */
export function fitSolids(solids: Solid[], size: number): void {
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const s of solids) for (const f of s.faces) for (const p of f.poly) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  const c: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  let r2 = 0;
  for (const s of solids) for (const f of s.faces) for (const p of f.poly) r2 = Math.max(r2, (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2);
  const k = size / 2 / (Math.sqrt(r2) || 1);
  const tp = (p: Plane): Plane => [p[0], p[1], p[2], (p[3] - v3.dot(p, c)) * k];
  for (const s of solids) {
    s.planes = s.planes.map(tp);
    s.veil0 = tp(s.veil0); s.veil1 = tp(s.veil1);
    for (const f of s.faces) f.poly = f.poly.map((p) => [(p[0] - c[0]) * k, (p[1] - c[1]) * k, (p[2] - c[2]) * k] as V3);
    s.base = [(s.base[0] - c[0]) * k, (s.base[1] - c[1]) * k, (s.base[2] - c[2]) * k];
    s.length *= k; s.radius *= k; s.refLen *= k;
  }
}

// ───────────────────────── mesh + shader data ─────────────────────────
/** Texels of header before the plane list in each data row. */
export const HEADER = 10;

export interface GemMeshData {
  /** Non-indexed triangles. */
  positions: Float32Array;
  /** Flat face normals. */
  normals: Float32Array;
  /** Which solid (row of `data`) each vertex belongs to. */
  ids: Float32Array;
  vertexCount: number;
  /** RGBA float rows: one per solid, `HEADER` texels then one texel per plane. */
  data: Float32Array;
  dataWidth: number;
  dataHeight: number;
  /** Bounding sphere radius around the origin. */
  radius: number;
}

export function countVertices(solids: Solid[]): number {
  let n = 0;
  for (const s of solids) for (const f of s.faces) n += (f.poly.length - 2) * 3;
  return n;
}

export function maxPlanes(solids: Solid[]): number {
  let n = 1;
  for (const s of solids) n = Math.max(n, s.planes.length);
  return n;
}

/**
 * Write solids into typed arrays. Pass `into` to reuse buffers (it must be large enough): this is what
 * makes per-frame morphing allocation-free on the GPU side.
 */
export function meshSolids(solids: Solid[], into?: GemMeshData): GemMeshData {
  const nv = countVertices(solids), width = HEADER + maxPlanes(solids);
  const out: GemMeshData = into ?? {
    positions: new Float32Array(nv * 3), normals: new Float32Array(nv * 3), ids: new Float32Array(nv), vertexCount: nv,
    data: new Float32Array(width * solids.length * 4), dataWidth: width, dataHeight: solids.length, radius: 0,
  };
  if (out.positions.length < nv * 3 || out.dataWidth < width || out.dataHeight !== solids.length) throw new Error('procedural-gems: mesh buffers are too small for these solids.');
  const { positions: P, normals: N, ids, data: D } = out, w = out.dataWidth;
  let o = 0, r2 = 0;
  solids.forEach((s, id) => {
    // polished solids: every corner takes the average normal of the faces that meet there
    let corner: Map<string, V3> | null = null;
    const quantum = 1 / (Math.max(s.radius, 1e-6) * 2e-3);
    const keyOf = (p: V3) => `${Math.round(p[0] * quantum)},${Math.round(p[1] * quantum)},${Math.round(p[2] * quantum)}`;
    if (s.smooth) {
      corner = new Map();
      for (const f of s.faces) {
        const n = s.planes[f.pi];
        for (const p of f.poly) {
          const key = keyOf(p), a = corner.get(key);
          if (a) { a[0] += n[0]; a[1] += n[1]; a[2] += n[2]; } else corner.set(key, [n[0], n[1], n[2]]);
        }
      }
      for (const a of corner.values()) { const l = Math.hypot(a[0], a[1], a[2]) || 1; a[0] /= l; a[1] /= l; a[2] /= l; }
    }
    for (const f of s.faces) {
      const flat = s.planes[f.pi], q = f.poly;
      for (let k = 1; k < q.length - 1; k++) for (const p of [q[0], q[k], q[k + 1]]) {
        const n = corner ? corner.get(keyOf(p))! : flat;
        P[o * 3] = p[0]; P[o * 3 + 1] = p[1]; P[o * 3 + 2] = p[2];
        N[o * 3] = n[0]; N[o * 3 + 1] = n[1]; N[o * 3 + 2] = n[2];
        ids[o++] = id;
        r2 = Math.max(r2, p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
      }
    }
    const clear = s.mat === 0;
    // colour → absorption per unit length, referenced to roughly one crystal width
    const sig = (c: V3): V3 => (clear ? (c.map((x) => (-Math.log(clamp(x, 0.02, 0.999)) * s.density) / s.refLen) as V3) : c);
    const a = sig(s.colA), b = sig(s.colB), row = id * w * 4;
    D.fill(0, row, row + w * 4);
    D.set([
      s.base[0], s.base[1], s.base[2], s.length,
      s.axis[0], s.axis[1], s.axis[2], s.radius,
      a[0], a[1], a[2], s.zone,
      b[0], b[1], b[2], s.milk,
      s.planes.length, s.seed, s.glow, s.stri,
      s.veil, s.refLen, s.ior, s.disp,
      s.mat, s.rough, s.bandFreq, s.bump,
      ...s.veil0, ...s.veil1,
      s.rooted ? 1 : 0, s.smooth ? 1 : 0, 0, 0,
    ], row);
    for (let i = 0; i < s.planes.length; i++) D.set(s.planes[i], row + (HEADER + i) * 4);
  });
  out.vertexCount = nv;
  out.radius = Math.sqrt(r2);
  return out;
}

/** Recipe → mesh arrays in one call. */
export function generateGem(recipe: Partial<GemRecipe> = {}): GemMeshData & { solids: Solid[] } {
  const solids = buildSolids(recipe);
  return { ...meshSolids(solids), solids };
}

// ───────────────────────── morphing ─────────────────────────
/** Two single-solid gems with their planes paired up, ready to be blended. */
export interface SolidMorph {
  a: Solid;
  b: Solid;
  pa: Plane[];
  pb: Plane[];
}

const support = (s: Solid, n: ArrayLike<number>): number => {
  let h = -Infinity;
  for (const f of s.faces) for (const p of f.poly) h = Math.max(h, n[0] * p[0] + n[1] * p[1] + n[2] * p[2]);
  return h;
};

/**
 * Pair the faces of two convex gems. Faces pointing the same way are matched; a face with no partner is
 * paired with a plane resting on the other gem's surface, so it grows out of an edge or a corner.
 * Returns null when either gem is not a single free-standing solid.
 */
export function matchSolids(a: Solid, b: Solid): SolidMorph | null {
  if (a.rooted || b.rooted) return null;
  const pairs: [number, number, number][] = [];
  for (let i = 0; i < a.planes.length; i++) for (let j = 0; j < b.planes.length; j++) {
    const d = v3.dot(a.planes[i], b.planes[j]);
    if (d > 0.6) pairs.push([d, i, j]);
  }
  pairs.sort((x, y) => y[0] - x[0]);
  const ua = new Set<number>(), ub = new Set<number>(), pa: Plane[] = [], pb: Plane[] = [];
  for (const [, i, j] of pairs) {
    if (ua.has(i) || ub.has(j)) continue;
    ua.add(i); ub.add(j);
    pa.push(a.planes[i]); pb.push(b.planes[j]);
  }
  a.planes.forEach((p, i) => { if (!ua.has(i)) { pa.push(p); pb.push([p[0], p[1], p[2], support(b, p)]); } });
  b.planes.forEach((p, j) => { if (!ub.has(j)) { pb.push(p); pa.push([p[0], p[1], p[2], support(a, p)]); } });
  return { a, b, pa, pb };
}

/** Blend a matched pair. `t = 0` returns `a`, `t = 1` returns `b`. */
export function mixSolids(m: SolidMorph, t: number): Solid {
  if (t <= 0) return m.a;
  if (t >= 1) return m.b;
  const { a, b } = m, e = t * t * (3 - 2 * t);
  const all: Plane[] = m.pa.map((p, i) => {
    const q = m.pb[i], n = v3.norm([lerp(p[0], q[0], e), lerp(p[1], q[1], e), lerp(p[2], q[2], e)]);
    return [n[0], n[1], n[2], lerp(p[3], q[3], e)];
  });
  const lf = polygonize(all, Math.max(a.length, b.length, a.radius, b.radius) * 2);
  const remap = new Map<number, number>(), planes: Plane[] = [];
  for (const f of lf) if (!remap.has(f.pi)) { remap.set(f.pi, planes.length); planes.push(all[f.pi]); }
  const mixP = (p: Plane, q: Plane): Plane => { const n = v3.norm(v3.mix([p[0], p[1], p[2]], [q[0], q[1], q[2]], e)); return [n[0], n[1], n[2], lerp(p[3], q[3], e)]; };
  const near = e < 0.5 ? a : b;
  // absorption is logarithmic in colour, so blend colours in that space to keep the hue path clean
  const mixC = (x: V3, y: V3): V3 => x.map((c, k) => Math.exp(lerp(Math.log(Math.max(c, 0.004)), Math.log(Math.max(y[k], 0.004)), e))) as V3;
  const sameKind = a.mat === b.mat;
  return {
    planes, faces: lf.map((f) => ({ pi: remap.get(f.pi)!, poly: f.poly })), rooted: false, smooth: near.smooth,
    base: v3.mix(a.base, b.base, e), axis: v3.norm(v3.mix(a.axis, b.axis, e)), length: lerp(a.length, b.length, e), radius: lerp(a.radius, b.radius, e),
    colA: sameKind ? mixC(a.colA, b.colA) : near.colA, colB: sameKind ? mixC(a.colB, b.colB) : near.colB,
    density: lerp(a.density, b.density, e), refLen: lerp(a.refLen, b.refLen, e), zone: near.zone,
    milk: sameKind ? lerp(a.milk, b.milk, e) : near.milk, veil: sameKind && near.mat !== 2 ? lerp(a.veil, b.veil, e) : near.veil, stri: sameKind ? lerp(a.stri, b.stri, e) : near.stri, glow: lerp(a.glow, b.glow, e), seed: near.seed,
    ior: lerp(a.ior, b.ior, e), disp: lerp(a.disp, b.disp, e), mat: near.mat, rough: lerp(a.rough, b.rough, e), bandFreq: near.bandFreq, bump: lerp(a.bump, b.bump, e),
    veil0: mixP(a.veil0, b.veil0), veil1: mixP(a.veil1, b.veil1),
  };
}
