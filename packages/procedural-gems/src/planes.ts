// Every gem is a convex solid described by half-spaces. The same plane list is used twice:
// the CPU clips it into faces for the mesh, and the fragment shader traces rays against it.
import { TAU, rad, v3, randomRotation, rotate, type Plane, type Rng, type V3 } from './math';
import { POLISHED, type HabitKind, type Species } from './species';

export type Ending = 'rooted' | 'base' | 'double';

/**
 * Natural crystal habit, growing along +Y from the origin.
 * `ending` decides the lower end: buried root (plane 0), a flat polished base, or a second termination.
 */
export function habitPlanes(S: Species, L: number, r: number, rf: Rng, ending: Ending): Plane[] {
  const pl: Plane[] = [];
  const j = () => (rf() - 0.5) * 2;

  if (S.kind === 'prism') {
    if (ending === 'rooted') pl.push([0, -1, 0, Math.min(r * 1.3 + 0.02 * L, L * 0.45)]);
    else if (ending === 'base') pl.push([0, -1, 0, 0]);
    const N = S.sides, ph = rf() * TAU, dist: number[] = [];
    for (let k = 0; k < N; k++) {
      const a = ph + (k / N) * TAU, ca = Math.cos(a), sa = Math.sin(a);
      const ds = r * Math.hypot(ca, S.flat * sa) * (1 + S.jit * j() * 0.55);
      dist.push(ds);
      // a double-terminated crystal cannot taper, or one end would pinch shut
      const n = v3.norm([ca, ending === 'double' ? 0 : S.taper, sa]);
      pl.push([n[0], n[1], n[2], ds * (n[0] * ca + n[2] * sa)]);
    }
    // `dir` is +1 for the upper termination at y = L and -1 for a lower one at y = 0
    const tip = (dir: number) => {
      const y0 = dir > 0 ? L : 0;
      if (S.tip === 'pyramid') {
        const al = rad(S.tipAngle * (0.88 + 0.24 * rf())), cA = Math.cos(al), sA = Math.sin(al);
        const apex: V3 = [j() * r * S.jit * 1.4, y0, j() * r * S.jit * 1.4];
        for (let k = 0; k < N; k++) {
          const a = ph + (k / N) * TAU, n: V3 = [Math.cos(a) * cA, sA * dir, Math.sin(a) * cA];
          const off = -(k % 2 ? S.alt : 0) * r * 0.4 * rf() - S.jit * r * 0.5 * rf();
          pl.push([n[0], n[1], n[2], v3.dot(n, apex) + off]);
        }
      } else if (S.tip === 'chisel') {
        const a0 = ph + rf() * TAU, a1 = rad(22 + 30 * rf()), a2 = rad(38 + 38 * rf());
        const n1: V3 = [Math.cos(a0) * Math.cos(a1), Math.sin(a1) * dir, Math.sin(a0) * Math.cos(a1)];
        const n2: V3 = [-Math.cos(a0) * Math.cos(a2), Math.sin(a2) * dir, -Math.sin(a0) * Math.cos(a2)];
        pl.push([n1[0], n1[1], n1[2], n1[1] * y0], [n2[0], n2[1], n2[2], n2[1] * y0 - rf() * r * 0.6]);
      } else {
        pl.push([0, dir, 0, dir * y0]);
        const al = rad(S.tipAngle * (0.9 + 0.2 * rf())), cA = Math.cos(al), sA = Math.sin(al);
        for (let k = 0; k < N; k++) {
          const a = ph + (k / N) * TAU, ca = Math.cos(a), sa = Math.sin(a), n: V3 = [ca * cA, sA * dir, sa * cA];
          const rho = dist[k] * (1 - S.bevel * (0.4 + 1.2 * rf() * (k % 2 ? 1 : 1 - S.alt * 0.6)));
          pl.push([n[0], n[1], n[2], n[0] * ca * rho + n[1] * y0 + n[2] * sa * rho]);
        }
      }
    };
    tip(1);
    if (ending === 'double') tip(-1);
    return pl;
  }

  const rooted = ending === 'rooted';
  if (POLISHED.has(S.kind)) return polishedPlanes(S, r, rf, rooted);
  // Blocky habits sit on a random orientation; r is the half-size.
  if (rooted) pl.push([0, -1, 0, r * 0.9]);
  const q = randomRotation(rf), c: V3 = [0, rooted ? r * 0.55 : 0, 0];
  const push = (n0: V3, d: number) => {
    const n = rotate(q, n0);
    pl.push([n[0], n[1], n[2], v3.dot(n, c) + d]);
  };
  const kind: HabitKind = S.altKind && rf() < S.altShare ? S.altKind : S.kind;
  if (kind === 'cube') {
    const sc = [1 + S.jit * j(), 1 + S.jit * j(), 1 + S.jit * j()];
    for (let a = 0; a < 3; a++) for (const s of [1, -1]) { const n: V3 = [0, 0, 0]; n[a] = s; push(n, r * sc[a]); }
  } else if (kind === 'octa') {
    for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) push(v3.norm([sx, sy, sz]), r * 0.66 * (1 + S.jit * j() * 0.5));
  } else if (kind === 'dodeca' || kind === 'pyrito') {
    // rhombic dodecahedron {110} (garnet) or pyritohedron {210}: twelve faces from cyclic permutations
    const a = kind === 'dodeca' ? 1 : 2, w = kind === 'dodeca' ? 0.78 : 0.82;
    for (let ax = 0; ax < 3; ax++) for (const s1 of [1, -1]) for (const s2 of [1, -1]) {
      const n: V3 = [0, 0, 0];
      n[ax] = s1 * a; n[(ax + 1) % 3] = s2;
      push(v3.norm(n), r * w * (1 + S.jit * j() * 0.35));
    }
  } else if (kind === 'nugget') {
    // irregular lump: faces spread over a sphere, stretched along one axis
    const nF = S.facets || 14, el = S.elong || 1;
    for (let k = 0; k < nF; k++) {
      const y = 1 - (2 * (k + 0.5)) / nF, rr = Math.sqrt(1 - y * y), a = k * 2.39996;
      const n = v3.norm([Math.cos(a) * rr + j() * S.jit * 0.6, y + j() * S.jit * 0.6, Math.sin(a) * rr + j() * S.jit * 0.6]);
      push(n, r * (1 + j() * S.jit * 0.4) * Math.hypot(n[0], n[1] * el, n[2]));
    }
  } else {
    const phi = rad(40 + 10 * rf());
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU, n: V3 = [Math.cos(a) * Math.cos(phi), Math.sin(phi), Math.sin(a) * Math.cos(phi)];
      const w = r * 0.8 * (1 + S.jit * j());
      push(n, w); push([-n[0], -n[1], -n[2]], w);
    }
  }
  return pl;
}

/**
 * Polished forms: a cabochon dome, a tumbled pebble, a free-standing slab. Each is a smooth convex body
 * (octants of superellipsoids, glued) sampled by many tangent planes; the mesh is then shaded smooth.
 * The broad face looks along +Z, so the stone faces the viewer by default.
 */
export function polishedPlanes(S: Species, r: number, rf: Rng, rooted = false): Plane[] {
  const n = rooted ? 46 : 150, ph = rf() * TAU, k = Math.min(S.jit, 2);
  const j = (amount: number) => 1 + (rf() - 0.5) * 2 * amount * k;
  // semi-axes on the positive and negative side of each axis
  let ax: [number, number], ay: [number, number], az: [number, number], q = 2, base = 0, lean = 0;
  if (S.kind === 'cabochon') {
    ax = [j(0.05), j(0.05)]; ay = [0.76 * j(0.06), 0.76 * j(0.06)]; az = [0.46 * j(0.1), 0.13]; q = 2;
  } else if (S.kind === 'tumbled') {
    ax = [0.95 * j(0.14), 0.95 * j(0.14)]; ay = [0.78 * j(0.16), 0.72 * j(0.16)]; az = [0.66 * j(0.16), 0.6 * j(0.16)]; q = 1.9;
  } else {
    const h = S.elong || 1, t = S.flat || 1;
    ax = [0.82 * j(0.2), 0.82 * j(0.2)]; ay = [1.08 * h * j(0.14), 0.7 * h]; az = [0.36 * t * j(0.18), 0.36 * t * j(0.18)]; q = 1.62;
    base = 0.46 * h; lean = (rf() - 0.5) * 0.5 * k;
  }
  const c: V3 = rooted ? [0, r * 0.3, 0] : [0, 0, 0], pl: Plane[] = [];
  if (rooted) pl.push([0, -1, 0, r * 0.5]);
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, rr = Math.sqrt(1 - y * y), a = ph + i * 2.39996;
    const d: V3 = [Math.cos(a) * rr, y, Math.sin(a) * rr];
    const sx = d[0] >= 0 ? ax[0] : ax[1], sy = d[1] >= 0 ? ay[0] : ay[1], sz = d[2] >= 0 ? az[0] : az[1];
    const h = r * Math.pow(Math.pow(Math.abs(sx * d[0]), q) + Math.pow(Math.abs(sy * d[1]), q) + Math.pow(Math.abs(sz * d[2]), q), 1 / q);
    pl.push([d[0], d[1], d[2], h + v3.dot(d, c)]);
  }
  if (base && !rooted) pl.push([0, -1, 0, r * base]);   // a slab stands on a sawn base
  if (!lean) return pl;
  // shear x by y: the slab leans, and stays convex
  return pl.map((p) => {
    const m: V3 = [p[0], p[1] - lean * p[0], p[2]], l = v3.len(m);
    return [m[0] / l, m[1] / l, m[2] / l, p[3] / l];
  });
}

// ───────────────────────── cut gems ─────────────────────────
// All cuts are built around a unit girdle (radius 1 at y = 0), table up, and fitted to size later.

const tilt = (az: number, ang: number, up: number): V3 => [Math.sin(ang) * Math.cos(az), Math.cos(ang) * up, Math.sin(ang) * Math.sin(az)];

export interface BrilliantOptions {
  /** Crown angle in degrees. */
  crown?: number;
  /** Pavilion angle in degrees. */
  pavilion?: number;
  /** Table width as a share of the girdle. */
  table?: number;
  /** Half thickness of the girdle. */
  girdle?: number;
  /** How far star facets reach toward the girdle (0..1). */
  star?: number;
  /** How far lower-girdle facets reach toward the culet (0..1). */
  lower?: number;
}

/** Round brilliant: table, 8 stars, 8 bezels, 16 upper girdle, 16 girdle, 16 lower girdle, 8 pavilion mains. */
export function brilliantPlanes(rf: Rng, irregular = 0, o: BrilliantOptions = {}): Plane[] {
  const j = (s: number) => (rf() - 0.5) * 2 * s * irregular;
  const aC = rad((o.crown ?? 34.5) + j(2)), aP = rad((o.pavilion ?? 40.75) + j(1.2));
  const hg = o.girdle ?? 0.03, d = Math.PI / 16, R = 1, Rv = R / Math.cos(d);
  const Rt = (o.table ?? 0.56) * Rv, T = (Rv - Rt) * Math.tan(aC);
  const c8 = Math.cos(Math.PI / 8);
  // star tip sits on the ridge between two bezels; upper-girdle facets meet it there
  const rhoS = Rt * c8, rhoTip = Rt + (o.star ?? 0.5) * (Rv - Rt), yTip = (Rv - rhoTip * c8) * Math.tan(aC);
  const beta = Math.atan2(T - yTip, rhoTip - rhoS), gC = Math.atan2(yTip, R - rhoTip * Math.cos(d));
  const rhoL = (1 - (o.lower ?? 0.77)) * Rv, yL = (Rv - rhoL * c8) * Math.tan(aP), gP = Math.atan2(yL, R - rhoL * Math.cos(d));
  const pl: Plane[] = [[0, 1, 0, hg + T]];
  const add = (n: V3, dd: number) => pl.push([n[0], n[1], n[2], dd * (1 + j(0.012))]);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU;
    add(tilt(a + Math.PI / 8, beta, 1), rhoS * Math.sin(beta) + (hg + T) * Math.cos(beta));   // star
    add(tilt(a, aC, 1), Rv * Math.sin(aC) + hg * Math.cos(aC));                               // bezel
    add(tilt(a, aP, -1), Rv * Math.sin(aP) + hg * Math.cos(aP));                              // pavilion main
  }
  for (let k = 0; k < 16; k++) {
    const a = d + (k / 16) * TAU;
    add(tilt(a, gC, 1), R * Math.sin(gC) + hg * Math.cos(gC));     // upper girdle
    add([Math.cos(a), 0, Math.sin(a)], R);                         // girdle
    add(tilt(a, gP, -1), R * Math.sin(gP) + hg * Math.cos(gP));    // lower girdle
  }
  return pl;
}

/** Step (emerald) cut: a cut-cornered rectangle with three terraced tiers above and below the girdle. */
export function stepPlanes(rf: Rng, irregular = 0, ratio = 0.72, corner = 0.3): Plane[] {
  const j = (s: number) => (rf() - 0.5) * 2 * s * irregular;
  const ex = 1, ez = ratio, hg = 0.03, s2 = Math.SQRT1_2;
  const sides: [number, number, number][] = [
    [1, 0, ex], [-1, 0, ex], [0, 1, ez], [0, -1, ez],
    [s2, s2, (ex + ez - corner) * s2], [-s2, s2, (ex + ez - corner) * s2], [s2, -s2, (ex + ez - corner) * s2], [-s2, -s2, (ex + ez - corner) * s2],
  ];
  const pl: Plane[] = [];
  const crown = [[50, 0.11], [38, 0.09], [25, 0.07]], pav = [[60, 0.2], [48, 0.2], [36, 1]];
  const top = hg + crown.reduce((s, [, h]) => s + h, 0);
  pl.push([0, 1, 0, top]);
  for (const [hx, hz, d0] of sides) {
    pl.push([hx, 0, hz, d0]);
    let rho = d0 + j(0.01), y = hg;
    for (const [a, h] of crown) {
      const t = rad(a + j(1.5));
      pl.push([hx * Math.sin(t), Math.cos(t), hz * Math.sin(t), rho * Math.sin(t) + y * Math.cos(t)]);
      rho -= h / Math.tan(t); y += h;
    }
    rho = d0; y = hg;
    for (const [a, h] of pav) {
      const t = rad(a + j(1.5));
      pl.push([hx * Math.sin(t), -Math.cos(t), hz * Math.sin(t), rho * Math.sin(t) + y * Math.cos(t)]);
      rho -= h / Math.tan(t); y += h;
    }
  }
  return pl;
}

/** Princess cut: square outline, chevron pavilion. */
export function princessPlanes(rf: Rng, irregular = 0): Plane[] {
  const j = (s: number) => (rf() - 0.5) * 2 * s * irregular;
  const hg = 0.03, pl: Plane[] = [];
  const aC = rad(36 + j(2)), T = 0.34 * Math.tan(aC);
  pl.push([0, 1, 0, hg + T]);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU, ad = a + Math.PI / 4;
    pl.push([Math.cos(a), 0, Math.sin(a), 1]);                                                       // girdle
    { const n = tilt(a, aC, 1); pl.push([n[0], n[1], n[2], Math.sin(aC) + hg * Math.cos(aC)]); }     // crown main
    { const t = rad(27 + j(2)), n = tilt(ad, t, 1); pl.push([n[0], n[1], n[2], Math.SQRT2 * Math.sin(t) + hg * Math.cos(t)]); }   // corner bezel
    for (const s of [-1, 1]) {                                                                       // crown halves
      const t = rad(31 + j(2)), n = tilt(a + s * 0.42, t, 1);
      pl.push([n[0], n[1], n[2], (1 / Math.cos(0.42)) * Math.sin(t) * 0.985 + hg * Math.cos(t)]);
    }
    { const t = rad(39.5 + j(1)), n = tilt(ad, t, -1); pl.push([n[0], n[1], n[2], Math.SQRT2 * Math.sin(t) + hg * Math.cos(t)]); }   // pavilion main from the corner
    { const t = rad(62 + j(2)), n = tilt(a, t, -1); pl.push([n[0], n[1], n[2], Math.sin(t) + hg * Math.cos(t)]); }                   // chevron tier 1
    { const t = rad(50 + j(2)), n = tilt(a, t, -1); pl.push([n[0], n[1], n[2], 0.88 * Math.sin(t) + (hg + 0.225) * Math.cos(t)]); }  // chevron tier 2
  }
  return pl;
}

/** Rose cut: flat back, faceted dome. */
export function rosePlanes(rf: Rng, irregular = 0): Plane[] {
  const j = (s: number) => (rf() - 0.5) * 2 * s * irregular;
  const pl: Plane[] = [[0, -1, 0, 0]], H = 0.6;
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU;
    { const t = rad(26 + j(2)), n = tilt(a, t, 1); pl.push([n[0], n[1], n[2], H * Math.cos(t)]); }                 // crown star
    { const t = rad(44 + j(2)), n = tilt(a + Math.PI / 6, t, 1); pl.push([n[0], n[1], n[2], 0.93 * Math.sin(t) + 0.08 * Math.cos(t)]); }
    for (const s of [-1, 1]) {
      const t = rad(63 + j(2)), n = tilt(a + s * (Math.PI / 12), t, 1);
      pl.push([n[0], n[1], n[2], Math.sin(t)]);
    }
  }
  return pl;
}

/** Shard: a random convex splinter. Good for abstract decoration. */
export function shardPlanes(rf: Rng, irregular = 1, faces = 11, elong = 1.9): Plane[] {
  const j = () => (rf() - 0.5) * 2;
  const pl: Plane[] = [];
  const jit = 0.45 * Math.max(irregular, 0.15), ph = rf() * TAU;
  // faces spread over a sphere with a golden-angle spiral, then stretched along Y so the splinter stands upright
  for (let k = 0; k < faces; k++) {
    const y = 1 - (2 * (k + 0.5)) / faces, rr = Math.sqrt(1 - y * y), a = ph + k * 2.39996;
    const n = v3.norm([Math.cos(a) * rr + j() * jit, y + j() * jit, Math.sin(a) * rr + j() * jit]);
    pl.push([n[0], n[1], n[2], (0.55 + 0.45 * rf()) * Math.hypot(n[0], n[1] * elong, n[2]) * 0.5]);
  }
  return pl;
}

/** Host rock under a cluster: a low slab with a flat underside, kept level. */
export function matrixPlanes(rf: Rng, r: number, flat = 0.36, faces = 15): Plane[] {
  const j = () => (rf() - 0.5) * 2, pl: Plane[] = [[0, -1, 0, r * flat * 0.7]], ph = rf() * TAU;
  for (let k = 0; k < faces; k++) {
    const y = 1 - (2 * (k + 0.5)) / faces, rr = Math.sqrt(1 - y * y), a = ph + k * 2.39996;
    const n = v3.norm([Math.cos(a) * rr + j() * 0.25, y + j() * 0.2, Math.sin(a) * rr + j() * 0.25]);
    pl.push([n[0], n[1], n[2], r * (0.85 + 0.3 * rf()) * Math.hypot(n[0], n[1] * flat, n[2])]);
  }
  return pl;
}

/** Stretch a plane set: `p' = diag(sx, sy, sz) · p`. Turns a round brilliant into an oval, for example. */
export function scalePlanes(planes: Plane[], sx: number, sy: number, sz: number): Plane[] {
  return planes.map((p) => {
    const n: V3 = [p[0] / sx, p[1] / sy, p[2] / sz], l = v3.len(n);
    return [n[0] / l, n[1] / l, n[2] / l, p[3] / l];
  });
}
