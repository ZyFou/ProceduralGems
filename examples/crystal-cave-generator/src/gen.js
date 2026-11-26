// ───────────────────────── crystal species ─────────────────────────
// Habit = set of crystal faces (half-spaces). col = body colour seen through ~one crystal width.
const SPECIES = {
  quartz:     { name: 'Clear quartz', kind: 'prism', sides: 6, aspect: 0.125, tip: 'pyramid', tipAngle: 40, alt: 0.6, jit: 0.16, flat: 1, taper: 0.035, col: [0.90, 0.95, 0.98], col2: [0.98, 0.97, 0.94], density: 0.5, ior: 1.55, disp: 0.014, milk: 0.4, veil: 0.75, stri: 0.6, zone: 0 },
  smoky:      { name: 'Smoky quartz', kind: 'prism', sides: 6, aspect: 0.15, tip: 'pyramid', tipAngle: 40, alt: 0.6, jit: 0.16, flat: 1, taper: 0.03, col: [0.46, 0.33, 0.23], col2: [0.72, 0.62, 0.52], density: 1.15, ior: 1.55, disp: 0.014, milk: 0.3, veil: 0.6, stri: 0.6, zone: 0 },
  amethyst:   { name: 'Amethyst', kind: 'prism', sides: 6, aspect: 0.24, tip: 'pyramid', tipAngle: 43, alt: 0.5, jit: 0.14, flat: 1, taper: 0.02, col: [0.44, 0.16, 0.74], col2: [0.62, 0.33, 0.85], colBase: [0.94, 0.88, 0.97], density: 1.5, ior: 1.55, disp: 0.014, milk: 0.45, veil: 0.5, stri: 0.35, zone: 1 },
  citrine:    { name: 'Citrine', kind: 'prism', sides: 6, aspect: 0.17, tip: 'pyramid', tipAngle: 41, alt: 0.55, jit: 0.15, flat: 1, taper: 0.03, col: [0.98, 0.66, 0.14], col2: [1.0, 0.84, 0.46], colBase: [0.99, 0.95, 0.84], density: 1.2, ior: 1.55, disp: 0.014, milk: 0.35, veil: 0.6, stri: 0.5, zone: 1 },
  rose:       { name: 'Rose quartz', kind: 'prism', sides: 6, aspect: 0.2, tip: 'pyramid', tipAngle: 46, alt: 0.4, jit: 0.2, flat: 1, taper: 0.03, col: [0.98, 0.58, 0.66], col2: [0.99, 0.78, 0.8], density: 0.9, ior: 1.55, disp: 0.015, milk: 1.1, veil: 0.8, stri: 0.3, zone: 0 },
  selenite:   { name: 'Selenite', kind: 'prism', sides: 6, aspect: 0.07, tip: 'chisel', tipAngle: 40, alt: 0.2, jit: 0.12, flat: 0.45, taper: 0.006, col: [0.93, 0.94, 0.9], col2: [0.98, 0.96, 0.9], density: 0.5, ior: 1.52, disp: 0.012, milk: 0.6, veil: 0.9, stri: -0.8, zone: 0 },
  aquamarine: { name: 'Aquamarine', kind: 'prism', sides: 6, aspect: 0.13, tip: 'flat', bevel: 0.14, tipAngle: 45, alt: 0.2, jit: 0.1, flat: 1, taper: 0.004, col: [0.4, 0.85, 0.92], col2: [0.62, 0.92, 0.9], density: 1.0, ior: 1.58, disp: 0.016, milk: 0.2, veil: 0.45, stri: -0.5, zone: 0 },
  emerald:    { name: 'Emerald', kind: 'prism', sides: 6, aspect: 0.2, tip: 'flat', bevel: 0.08, tipAngle: 45, alt: 0.2, jit: 0.1, flat: 1, taper: 0.0, col: [0.07, 0.7, 0.34], col2: [0.2, 0.8, 0.5], density: 1.5, ior: 1.58, disp: 0.016, milk: 0.25, veil: 1.0, stri: -0.3, zone: 0 },
  tourmaline: { name: 'Tourmaline', kind: 'prism', sides: 6, aspect: 0.085, tip: 'flat', bevel: 0.4, tipAngle: 62, alt: 0.8, jit: 0.34, flat: 1, taper: 0.004, col: [0.1, 0.62, 0.36], col2: [0.16, 0.5, 0.42], colBase: [0.96, 0.32, 0.54], density: 1.5, ior: 1.63, disp: 0.02, milk: 0.1, veil: 0.4, stri: -0.9, zone: 1 },
  fluorite:   { name: 'Fluorite', kind: 'cube', sides: 4, aspect: 0.24, tip: 'flat', tipAngle: 45, alt: 0, jit: 0.2, flat: 1, taper: 0, col: [0.16, 0.7, 0.5], col2: [0.2, 0.6, 0.72], colBase: [0.45, 0.2, 0.72], density: 1.8, ior: 1.43, disp: 0.008, milk: 0.25, veil: 0.7, stri: 0.0, zone: 2 },
  calcite:    { name: 'Calcite', kind: 'rhomb', sides: 3, aspect: 0.26, tip: 'flat', tipAngle: 45, alt: 0, jit: 0.15, flat: 1, taper: 0, col: [1.0, 0.8, 0.44], col2: [1.0, 0.92, 0.74], density: 0.9, ior: 1.6, disp: 0.025, milk: 0.35, veil: 0.9, stri: 0.0, zone: 0 },
  diamond:    { name: 'Diamond', kind: 'octa', sides: 4, aspect: 0.26, tip: 'flat', tipAngle: 45, alt: 0, jit: 0.1, flat: 1, taper: 0, col: [0.96, 0.98, 1.0], col2: [0.99, 0.99, 0.97], density: 0.3, ior: 2.42, disp: 0.055, milk: 0.0, veil: 0.12, stri: 0.0, zone: 0 },
  garnet:     { name: 'Garnet', kind: 'dodeca', aspect: 0.25, jit: 0.12, col: [0.6, 0.05, 0.09], col2: [0.74, 0.12, 0.1], density: 1.9, ior: 1.79, disp: 0.022, milk: 0.05, veil: 0.15 },
  ruby:       { name: 'Ruby', kind: 'prism', sides: 6, aspect: 0.25, tip: 'flat', bevel: 0.28, tipAngle: 58, alt: 0.5, jit: 0.14, col: [0.9, 0.05, 0.2], col2: [0.95, 0.16, 0.34], density: 1.7, ior: 1.77, disp: 0.018, milk: 0.04, veil: 0.3, stri: 0.25 },
  sapphire:   { name: 'Sapphire', kind: 'prism', sides: 6, aspect: 0.2, tip: 'flat', bevel: 0.3, tipAngle: 66, alt: 0.3, jit: 0.12, taper: 0.11, col: [0.07, 0.2, 0.82], col2: [0.2, 0.42, 0.9], colBase: [0.55, 0.7, 0.95], density: 1.8, ior: 1.77, disp: 0.018, milk: 0.06, veil: 0.3, stri: 0.5, zone: 1 },
  opal:       { name: 'Opal', kind: 'nugget', facets: 18, elong: 1.1, aspect: 0.26, jit: 0.25, col: [0.8, 0.9, 0.97], col2: [0.93, 0.92, 0.9], density: 0.7, ior: 1.45, disp: 0.01, milk: 1.0, veil: 0.2, mat: 3 },
  obsidian:   { name: 'Obsidian', kind: 'nugget', facets: 9, elong: 1.5, aspect: 0.26, jit: 0.55, col: [0.05, 0.04, 0.035], col2: [0.1, 0.07, 0.05], density: 2.6, ior: 1.49, disp: 0.008 },
  // opaque minerals: mat 1 = native metal (col is its reflectance), mat 2 = banded stone (col / col2 are the band colours)
  onyx:       { name: 'Onyx', kind: 'nugget', facets: 14, elong: 1.25, aspect: 0.26, jit: 0.3, col: [0.015, 0.015, 0.02], col2: [0.86, 0.84, 0.8], mat: 2, band: 1, bandFreq: 2.2, bandThin: 5, rough: 0.16, bump: 0.12 },
  malachite:  { name: 'Malachite', kind: 'nugget', facets: 20, elong: 0.9, aspect: 0.3, jit: 0.2, col: [0.004, 0.09, 0.05], col2: [0.07, 0.5, 0.3], mat: 2, band: 2, bandFreq: 5.5, bandThin: 1, rough: 0.3, bump: 0.18 },
  pyrite:     { name: 'Pyrite', kind: 'cube', altKind: 'pyrito', altShare: 0.3, aspect: 0.24, jit: 0.16, col: [0.9, 0.78, 0.5], col2: [0.82, 0.72, 0.48], mat: 1, rough: 0.14, bump: 0.04, stri: -0.9, tarnish: 0.08, tarnishCol: [0.12, 0.1, 0.07] },
  gold:       { name: 'Gold', kind: 'nugget', altKind: 'octa', altShare: 0.2, facets: 15, elong: 1.3, aspect: 0.24, jit: 0.45, col: [1.0, 0.78, 0.34], col2: [1.0, 0.72, 0.3], mat: 1, rough: 0.2, bump: 0.45 },
  silver:     { name: 'Silver', kind: 'prism', sides: 5, aspect: 0.06, tip: 'pyramid', tipAngle: 62, alt: 0.6, jit: 0.5, flat: 0.8, taper: 0.03, col: [0.97, 0.96, 0.93], col2: [0.9, 0.9, 0.88], mat: 1, rough: 0.18, bump: 0.25, stri: -0.6, tarnish: 0.3, tarnishCol: [0.05, 0.05, 0.06] },
  copper:     { name: 'Copper', kind: 'nugget', facets: 12, elong: 1.7, aspect: 0.22, jit: 0.5, col: [0.97, 0.62, 0.48], col2: [0.9, 0.5, 0.36], mat: 1, rough: 0.26, bump: 0.45, tarnish: 0.5, tarnishCol: [0.18, 0.5, 0.42] },
};
// fields a species may leave out
for (const k in SPECIES) SPECIES[k] = { sides: 6, tip: 'flat', tipAngle: 45, alt: 0, jit: 0.15, flat: 1, taper: 0, density: 1, ior: 1.5, disp: 0.01, milk: 0, veil: 0, stri: 0, zone: 0, mat: 0, rough: 0.1, bump: 0, tarnish: 0, tarnishCol: [0, 0, 0], ...SPECIES[k] };


// ───────────────────────── cave shape ─────────────────────────
// The cave is star-shaped around its centre C: one radius per direction. Water level is y = 0.
function buildCave(P) {
  const nz = makePerlin(P.seed * 13 + 7);
  const R = P.radius, H = R * P.height, el = P.elong, cy = H * 0.36;
  const Rx = R * el, Rz = R, Ry = H - cy;
  const islandH = P.hero > 0 ? P.poolDepth + 0.3 + 0.1 * P.hero : 0;
  const islandR = 0.9 + 0.5 * P.hero;
  const ws = P.wallScale;
  let occ = 1;

  function floorY(x, z) {
    const rr = Math.hypot(x / el, z) / R;
    const w = nz.n3(x * 0.13 + 11.3, 3.7, z * 0.13 - 5.1);
    const shore = sstep(P.pool, P.pool + 0.26, rr + w * 0.09);
    let y = -P.poolDepth + (P.shoreH + P.poolDepth) * shore;
    y += nz.fbm(x * 0.42 + 4.1, 7.1, z * 0.42 - 2.2, 4) * P.floorRelief * 0.9;
    y += islandH * Math.exp(-(x * x + z * z) / (islandR * islandR));
    const edge = Math.max(0, rr - 0.7) / 0.3;
    y += edge * edge * R * 0.22;
    return y;
  }

  function radius(dx, dy, dz, smooth) {
    let r = 1 / Math.sqrt((dx / Rx) ** 2 + (dy / Ry) ** 2 + (dz / Rz) ** 2);
    const big = nz.fbm(dx * ws + 31.4, dy * ws + 17.2, dz * ws - 8.8, 5);
    r *= 1 + P.roughness * 0.42 * big;
    occ = clamp(0.62 - big * 1.7 * Math.min(P.roughness * 1.6, 1), 0.12, 1);   // recesses read darker than bulges
    if (!smooth && dy > 0.15 && P.stalactites > 0) {
      const s = nz.n3(dx * 11 + 3.1, dy * 11 + 9.2, dz * 11 - 4.4) * 0.7 + nz.n3(dx * 21 - 1.1, dy * 21 + 2.2, dz * 21 + 6.4) * 0.3;
      const m = Math.max(0, (s - 0.12) / 0.5);
      r -= Math.pow(m, 1.7) * P.stalactites * H * 0.42 * sstep(0.15, 0.55, dy);
      occ = Math.min(1, occ + m * 0.8);
    }
    if (dy < -0.01) {
      // first crossing of the ray with the floor heightfield: coarse march, then bisection
      const g = (t) => cy + dy * t - floorY(dx * t, dz * t);
      const tmax = r * 1.2, n = dy < -0.6 ? 6 : 12;
      let a = 0, b = -1;
      for (let i = 1; i <= n; i++) { const t = (tmax * i) / n; if (g(t) < 0) { b = t; break; } a = t; }
      if (b > 0) {
        for (let i = 0; i < 5; i++) { const m = (a + b) * 0.5; if (g(m) < 0) b = m; else a = m; }
        const t = (a + b) * 0.5, k = 1.1, h = Math.max(k - Math.abs(r - t), 0) / k;
        if (t < r) occ = lerp(occ, 1, clamp((r - t) / 1.5, 0, 1));
        r = Math.min(r, t) - h * h * k * 0.25;
      }
    }
    return Math.max(r, 0.5);
  }

  const surf = (d) => { const r = radius(d[0], d[1], d[2]); return [d[0] * r, cy + d[1] * r, d[2] * r]; };

  // crystals root on the surface without stalactite spikes, so none can float off a spike the mesh is too coarse to hold
  const surfS = (d) => { const r = radius(d[0], d[1], d[2], true); return [d[0] * r, cy + d[1] * r, d[2] * r]; };
  function frame(d) {
    const r = radius(d[0], d[1], d[2], true);
    const p = [d[0] * r, cy + d[1] * r, d[2] * r];
    const [t1, t2] = basisOf(d);
    const e = 0.006;
    const p1 = surfS(v3.norm(v3.madd(d, t1, e))), p2 = surfS(v3.norm(v3.madd(d, t2, e)));
    let n = v3.norm(v3.cross(v3.sub(p1, p), v3.sub(p2, p)));
    if (v3.dot(n, d) > 0) n = v3.mul(n, -1);
    return { p, n, d, r };
  }
  const dirToFloor = (x, z) => v3.norm([x, floorY(x, z) - cy, z]);

  return { nz, floorY, radius, surf, frame, dirToFloor, occlusion: () => occ, C: [0, cy, 0], radii: [Rx, Ry, Rz], R, H, el, cy, poolRadius: P.pool * R };
}

function caveMesh(cave, res) {
  const FACES = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [1, 0, 0], [0, 1, 0]],
  ];
  const n1 = res + 1, pad = res + 3;
  const v = new Float32Array(6 * n1 * n1 * 7), idx = new Uint32Array(6 * res * res * 6);
  const grid = new Float64Array(pad * pad * 3), occ = new Float32Array(pad * pad);
  let vo = 0, io = 0;
  for (let f = 0; f < 6; f++) {
    const [A, U, V] = FACES[f];
    for (let j = -1; j <= res + 1; j++) for (let i = -1; i <= res + 1; i++) {
      const a = Math.tan((-1 + (2 * i) / res) * Math.PI * 0.25), b = Math.tan((-1 + (2 * j) / res) * Math.PI * 0.25);
      const d = v3.norm([A[0] + U[0] * a + V[0] * b, A[1] + U[1] * a + V[1] * b, A[2] + U[2] * a + V[2] * b]);
      const p = cave.surf(d), g = ((j + 1) * pad + (i + 1)) * 3;
      grid[g] = p[0]; grid[g + 1] = p[1]; grid[g + 2] = p[2]; occ[g / 3] = cave.occlusion();
    }
    const base = vo / 7;
    const G = (i, j) => { const g = ((j + 1) * pad + (i + 1)) * 3; return [grid[g], grid[g + 1], grid[g + 2]]; };
    for (let j = 0; j <= res; j++) for (let i = 0; i <= res; i++) {
      const p = G(i, j);
      let n = v3.norm(v3.cross(v3.sub(G(i + 1, j), G(i - 1, j)), v3.sub(G(i, j + 1), G(i, j - 1))));
      if (v3.dot(n, v3.sub(p, cave.C)) > 0) n = v3.mul(n, -1);
      v[vo++] = p[0]; v[vo++] = p[1]; v[vo++] = p[2]; v[vo++] = n[0]; v[vo++] = n[1]; v[vo++] = n[2]; v[vo++] = -Math.max(occ[(j + 1) * pad + (i + 1)], 0.02);   // negative = cave shell, magnitude = openness
    }
    // winding: front faces look inward
    const m = res >> 1, pa = G(m, m), pb = G(m + 1, m), pc = G(m, m + 1);
    const gn = v3.cross(v3.sub(pb, pa), v3.sub(pc, pa));
    const flip = v3.dot(gn, v3.sub(cave.C, pa)) < 0;
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
      const a = base + j * n1 + i, b = a + 1, c = a + n1, d = c + 1;
      if (flip) { idx[io++] = a; idx[io++] = c; idx[io++] = b; idx[io++] = b; idx[io++] = c; idx[io++] = d; }
      else { idx[io++] = a; idx[io++] = b; idx[io++] = c; idx[io++] = b; idx[io++] = d; idx[io++] = c; }
    }
  }
  return { v, i: idx };
}

// ───────────────────────── boulders ─────────────────────────
function icosphere(sub) {
  const t = (1 + Math.sqrt(5)) / 2;
  let vs = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(v3.norm);
  let fs = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < sub; s++) {
    const cache = new Map(), nf = [];
    const mid = (a, b) => {
      const k = a < b ? a * 65536 + b : b * 65536 + a;
      let m = cache.get(k);
      if (m === undefined) { m = vs.length; vs.push(v3.norm(v3.add(vs[a], vs[b]))); cache.set(k, m); }
      return m;
    };
    for (const [a, b, c] of fs) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    fs = nf;
  }
  return { v: vs, f: fs };
}
const ICO = [0, 1, 2, 3].map(icosphere);

function randomRot(rf) {
  const u1 = rf(), u2 = rf() * TAU, u3 = rf() * TAU;
  const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
  const x = a * Math.sin(u2), y = a * Math.cos(u2), z = b * Math.sin(u3), w = b * Math.cos(u3);
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
  ]; // columns
}
const rotApply = (q, p) => [q[0][0] * p[0] + q[1][0] * p[1] + q[2][0] * p[2], q[0][1] * p[0] + q[1][1] * p[1] + q[2][1] * p[2], q[0][2] * p[0] + q[1][2] * p[1] + q[2][2] * p[2]];

function rockChunk(nz, center, s, sub, rf) {
  const ico = ICO[sub], q = randomRot(rf);
  const sc = [s * (0.8 + 0.5 * rf()), s * (0.5 + 0.4 * rf()), s * (0.8 + 0.5 * rf())];
  const off = [rf() * 50, rf() * 50, rf() * 50], nV = ico.v.length;
  const v = new Float32Array(nV * 7), i = new Uint32Array(ico.f.length * 3), mat = 0.3 + 0.7 * rf();
  for (let k = 0; k < nV; k++) {
    const d = ico.v[k];
    const rr = 1 + 0.5 * nz.fbm(d[0] * 1.2 + off[0], d[1] * 1.2 + off[1], d[2] * 1.2 + off[2], 3) + (sub > 1 ? 0.1 * nz.n3(d[0] * 4.3 + off[1], d[1] * 4.3 + off[2], d[2] * 4.3 + off[0]) : 0);
    const w = rotApply(q, [d[0] * rr * sc[0], d[1] * rr * sc[1], d[2] * rr * sc[2]]);
    v[k * 7] = center[0] + w[0]; v[k * 7 + 1] = center[1] + w[1]; v[k * 7 + 2] = center[2] + w[2]; v[k * 7 + 6] = mat;
  }
  let o = 0;
  for (const [a, b, c] of ico.f) {
    i[o++] = a; i[o++] = b; i[o++] = c;
    const pa = [v[a * 7], v[a * 7 + 1], v[a * 7 + 2]], pb = [v[b * 7], v[b * 7 + 1], v[b * 7 + 2]], pc = [v[c * 7], v[c * 7 + 1], v[c * 7 + 2]];
    const n = v3.cross(v3.sub(pb, pa), v3.sub(pc, pa));
    for (const k of [a, b, c]) { v[k * 7 + 3] += n[0]; v[k * 7 + 4] += n[1]; v[k * 7 + 5] += n[2]; }
  }
  for (let k = 0; k < nV; k++) {
    const n = v3.norm([v[k * 7 + 3], v[k * 7 + 4], v[k * 7 + 5]]);
    v[k * 7 + 3] = n[0]; v[k * 7 + 4] = n[1]; v[k * 7 + 5] = n[2];
  }
  return { v, i };
}

function placeRocks(cave, P, rf, chunks) {
  const R = cave.R, el = cave.el, k = P.boulders;
  const put = (x, z, s, sub, sink) => {
    const fr = cave.frame(cave.dirToFloor(x, z));
    chunks.push(rockChunk(cave.nz, [fr.p[0], fr.p[1] - s * sink, fr.p[2]], s, sub, rf));
  };
  const ring = (n, r0, r1, s0, s1, sub, sink) => {
    for (let i = 0; i < n; i++) {
      const a = rf() * TAU, rr = lerp(r0, r1, Math.sqrt(rf()));
      put(Math.cos(a) * rr * el, Math.sin(a) * rr, lerp(s0, s1, rf() * rf()), sub, sink);
    }
  };
  if (P.hero > 0) {
    ring(Math.round(12 * k), 0.5, 1.2 + P.hero * 0.5, 0.16, 0.5, 2, 0.35);     // stones around the hero mound
    ring(Math.round(70 * k), 0.2, 1.4 + P.hero * 0.55, 0.03, 0.12, 1, 0.3);    // pebbles
  }
  ring(Math.round(9 * k), cave.poolRadius * 0.25, cave.poolRadius * 0.95, 0.3, 0.8, 3, 0.3);   // stepping stones
  ring(Math.round(34 * k), cave.poolRadius * 0.85, R * 0.78, 0.3, 1.4, 3, 0.4);  // shoreline boulders
  ring(Math.round(260 * k), cave.poolRadius * 0.5, R * 0.75, 0.04, 0.2, 1, 0.3); // scree
}

// ───────────────────────── crystals ─────────────────────────
function clipPoly(poly, n, d) {
  const out = [], m = poly.length;
  for (let i = 0; i < m; i++) {
    const a = poly[i], b = poly[(i + 1) % m];
    const da = n[0] * a[0] + n[1] * a[1] + n[2] * a[2] - d, db = n[0] * b[0] + n[1] * b[1] + n[2] * b[2] - d;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  }
  return out;
}

// faces of the convex solid { p : n_i·p ≤ d_i }
function facesFromPlanes(pls, scale) {
  const faces = [], eps = scale * 1e-5;
  for (let i = 0; i < pls.length; i++) {
    const n = pls[i], d = n[3], [t, b] = basisOf(n), S = 400;
    const c = [n[0] * d, n[1] * d, n[2] * d];
    let poly = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, w]) => [c[0] + (t[0] * u + b[0] * w) * S, c[1] + (t[1] * u + b[1] * w) * S, c[2] + (t[2] * u + b[2] * w) * S]);
    for (let j = 0; j < pls.length && poly.length >= 3; j++) if (j !== i) poly = clipPoly(poly, pls[j], pls[j][3]);
    const clean = [];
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

function habitPlanes(S, L, r, rf) {
  const pl = [];
  const j = () => (rf() - 0.5) * 2;
  if (S.kind === 'prism') {
    pl.push([0, -1, 0, Math.min(r * 1.3 + 0.02, L * 0.45)]);
    const N = S.sides, ph = rf() * TAU, dist = [];
    for (let k = 0; k < N; k++) {
      const a = ph + (k / N) * TAU, ca = Math.cos(a), sa = Math.sin(a);
      const ds = r * Math.hypot(ca, S.flat * sa) * (1 + S.jit * j() * 0.55);
      dist.push(ds);
      const n = v3.norm([ca, S.taper, sa]);
      pl.push([n[0], n[1], n[2], ds * (n[0] * ca + n[2] * sa)]);
    }
    if (S.tip === 'pyramid') {
      const al = rad(S.tipAngle * (0.88 + 0.24 * rf())), cA = Math.cos(al), sA = Math.sin(al);
      const apex = [j() * r * S.jit * 1.4, L, j() * r * S.jit * 1.4];
      for (let k = 0; k < N; k++) {
        const a = ph + (k / N) * TAU, n = [Math.cos(a) * cA, sA, Math.sin(a) * cA];
        const off = -(k % 2 ? S.alt : 0) * r * 0.4 * rf() - S.jit * r * 0.5 * rf();
        pl.push([n[0], n[1], n[2], v3.dot(n, apex) + off]);
      }
    } else if (S.tip === 'chisel') {
      const a0 = ph + rf() * TAU, a1 = rad(22 + 30 * rf()), a2 = rad(38 + 38 * rf());
      const n1 = [Math.cos(a0) * Math.cos(a1), Math.sin(a1), Math.sin(a0) * Math.cos(a1)];
      const n2 = [-Math.cos(a0) * Math.cos(a2), Math.sin(a2), -Math.sin(a0) * Math.cos(a2)];
      pl.push([n1[0], n1[1], n1[2], n1[1] * L], [n2[0], n2[1], n2[2], n2[1] * L - rf() * r * 0.6]);
    } else {
      pl.push([0, 1, 0, L]);
      const al = rad(S.tipAngle * (0.9 + 0.2 * rf())), cA = Math.cos(al), sA = Math.sin(al);
      for (let k = 0; k < N; k++) {
        const a = ph + (k / N) * TAU, ca = Math.cos(a), sa = Math.sin(a), n = [ca * cA, sA, sa * cA];
        const rho = dist[k] * (1 - S.bevel * (0.4 + 1.2 * rf() * (k % 2 ? 1 : 1 - S.alt * 0.6)));
        pl.push([n[0], n[1], n[2], n[0] * ca * rho + n[1] * L + n[2] * sa * rho]);
      }
    }
    return pl;
  }
  // blocky habits sit on a random orientation; r is the half-size
  pl.push([0, -1, 0, r * 0.9]);
  const q = randomRot(rf), c = [0, r * 0.55, 0];
  const push = (n0, d) => { const n = rotApply(q, n0); pl.push([n[0], n[1], n[2], v3.dot(n, c) + d]); };
  const kind = S.altKind && rf() < S.altShare ? S.altKind : S.kind;
  if (kind === 'cube') {
    const sc = [1 + S.jit * j(), 1 + S.jit * j(), 1 + S.jit * j()];
    for (let a = 0; a < 3; a++) for (const s of [1, -1]) { const n = [0, 0, 0]; n[a] = s; push(n, r * sc[a]); }
  } else if (kind === 'octa') {
    for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) push(v3.norm([sx, sy, sz]), r * 0.66 * (1 + S.jit * j() * 0.5));
  } else if (kind === 'dodeca' || kind === 'pyrito') {
    // rhombic dodecahedron {110} (garnet) or pyritohedron {210}: twelve faces from cyclic permutations
    const a = kind === 'dodeca' ? 1 : 2, w = kind === 'dodeca' ? 0.78 : 0.82;
    for (let ax = 0; ax < 3; ax++) for (const s1 of [1, -1]) for (const s2 of [1, -1]) {
      const n = [0, 0, 0];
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
      const a = (k / 3) * TAU, n = [Math.cos(a) * Math.cos(phi), Math.sin(phi), Math.sin(a) * Math.cos(phi)];
      const w = r * 0.8 * (1 + S.jit * j());
      push(n, w); push([-n[0], -n[1], -n[2]], w);
    }
  }
  return pl;
}

class CrystalSet {
  constructor(max) { this.max = max; this.v = []; this.ids = []; this.vO = []; this.idsO = []; this.hdr = []; this.pl = []; this.count = 0; this.clusters = []; }
  add(base, axis, L, r, S, rf) {
    if (this.count >= this.max || L < 0.01 || r < 0.004) return false;
    const blocky = S.kind !== 'prism';
    const local = habitPlanes(S, L, r, rf);
    const faces = facesFromPlanes(local, Math.max(L, r));
    if (faces.length < 4) return false;
    const [e1, e2] = basisOf(axis), roll = rf() * TAU, cr = Math.cos(roll), sr = Math.sin(roll);
    const ex = v3.add(v3.mul(e1, cr), v3.mul(e2, sr)), ez = v3.cross(ex, axis);
    const W = (p) => [base[0] + ex[0] * p[0] + axis[0] * p[1] + ez[0] * p[2], base[1] + ex[1] * p[0] + axis[1] * p[1] + ez[1] * p[2], base[2] + ex[2] * p[0] + axis[2] * p[1] + ez[2] * p[2]];
    const WN = (n) => [ex[0] * n[0] + axis[0] * n[1] + ez[0] * n[2], ex[1] * n[0] + axis[1] * n[1] + ez[1] * n[2], ex[2] * n[0] + axis[2] * n[1] + ez[2] * n[2]];
    const keep = new Set([0]);
    for (const f of faces) keep.add(f.pi);
    const start = this.pl.length / 4;
    let cnt = 0;
    for (let i = 0; i < local.length; i++) {
      if (!keep.has(i)) continue;
      const n = WN(local[i]);
      this.pl.push(n[0], n[1], n[2], local[i][3] + v3.dot(n, base));
      cnt++;
    }
    const id = this.count, mat = S.mat, opaque = mat === 1 || mat === 2;
    const vv = opaque ? this.vO : this.v, vi = opaque ? this.idsO : this.ids;   // opaque solids are kept apart: they cast full shadows
    for (const f of faces) {
      const n = WN(local[f.pi]), w = f.poly.map(W);
      for (let k = 1; k < w.length - 1; k++) for (const p of [w[0], w[k], w[k + 1]]) { vv.push(p[0], p[1], p[2], n[0], n[1], n[2]); vi.push(id); }
    }
    // colour → absorption per metre, referenced to roughly one crystal width
    const refLen = lerp(0.4, 2 * r, 0.7);
    const sig = (c) => c.map((x) => (-Math.log(clamp(x, 0.02, 0.999)) * S.density) / refLen);
    const body = v3.mix(S.col, S.col2, Math.pow(rf(), 1.4));
    let sA = sig(S.zone ? v3.mix(S.colBase, body, S.zone === 2 ? 0 : 0.12) : body), sB = sig(body);
    let slotZone = S.zone, slotMilk = S.milk * (0.5 + rf()), slotVeil = S.veil * (0.3 + 1.1 * rf());
    if (mat === 1) { sA = body; sB = S.tarnishCol; slotZone = 0; slotMilk = S.tarnish * (0.5 + rf()); }          // reflectance, patina colour and amount
    else if (mat === 2) { sA = S.col; sB = S.col2; slotZone = S.band; slotVeil = S.bandThin; }                    // band colours, layout and sharpness
    const size = blocky ? r * 1.6 : L;
    const veil = (k) => {
      const h = size * (0.15 + 0.6 * rf()), [a, b] = basisOf(axis), ph = rf() * TAU;
      const n = v3.norm(v3.add(v3.mul(axis, 0.25 + rf() * 0.9), v3.add(v3.mul(a, Math.cos(ph)), v3.mul(b, Math.sin(ph)))));
      return [n[0], n[1], n[2], v3.dot(n, v3.madd(base, axis, h))];
    };
    const v0 = veil(0), v1 = veil(1);
    this.hdr.push(
      base[0], base[1], base[2], size,
      axis[0], axis[1], axis[2], r,
      sA[0], sA[1], sA[2], slotZone,
      start, cnt, rf(), opaque ? 0 : 0.6 + 0.8 * rf(),
      v0[0], v0[1], v0[2], v0[3],
      v1[0], v1[1], v1[2], v1[3],
      sB[0], sB[1], sB[2], slotMilk,
      blocky && mat !== 1 ? 0 : S.stri, slotVeil, refLen, S.ior - this.baseIor,
      mat, S.rough, S.bandFreq || 3, S.bump
    );
    this.count++;
    return true;
  }
  finish() {
    const nO = this.idsO.length, n = nO + this.ids.length, buf = new ArrayBuffer(Math.max(n, 3) * 28), f = new Float32Array(buf), u = new Uint32Array(buf);
    for (let i = 0; i < nO; i++) { for (let k = 0; k < 6; k++) f[i * 7 + k] = this.vO[i * 6 + k]; u[i * 7 + 6] = this.idsO[i]; }
    for (let i = nO; i < n; i++) { const q = i - nO; for (let k = 0; k < 6; k++) f[i * 7 + k] = this.v[q * 6 + k]; u[i * 7 + 6] = this.ids[q]; }
    return { vbuf: buf, vertCount: n, opaqueVerts: nO, hdr: new Float32Array(this.hdr.length ? this.hdr : new Array(36).fill(0)), planes: new Float32Array(this.pl.length ? this.pl : [0, 1, 0, 0]), count: this.count };
  }
}

function leanAxis(n, toward, ang) {
  const t = v3.sub(toward, v3.mul(n, v3.dot(toward, n))), l = v3.len(t);
  if (l < 1e-5) return n;
  return v3.norm(v3.add(v3.mul(n, Math.cos(ang)), v3.mul(t, Math.sin(ang) / l)));
}
function tiltAxis(n, ang, phi) {
  const [t1, t2] = basisOf(n);
  return leanAxis(n, v3.add(v3.mul(t1, Math.cos(phi)), v3.mul(t2, Math.sin(phi))), ang);
}
function offsetDir(fr, dist, phi) {
  const [t1, t2] = basisOf(fr.d), k = dist / fr.r, c = Math.cos(phi) * k, s = Math.sin(phi) * k;
  return v3.norm([fr.d[0] + t1[0] * c + t2[0] * s, fr.d[1] + t1[1] * c + t2[1] * s, fr.d[2] + t1[2] * c + t2[2] * s]);
}

function growCluster(cs, cave, d, size, S, P, rf, o = {}) {
  const fr = cave.frame(d), spread = rad(P.spread) * (o.spread || 1), blocky = S.kind !== 'prism';
  // floor clusters grow mostly upward whatever the local slope
  const nC = v3.norm(v3.add(fr.n, [0, d[1] < -0.3 ? 1.2 : 0, 0]));
  const nBig = o.big || 3 + Math.floor(rf() * 4), phi0 = rf() * TAU;
  for (let i = 0; i < nBig; i++) {
    const phi = phi0 + (i / nBig) * TAU + (rf() - 0.5) * 1.0;
    const L = size * (i === 0 ? 1 : 0.42 + 0.46 * rf()), r = L * S.aspect * (0.8 + 0.45 * rf());
    if (i === 0) { cs.add(fr.p, tiltAxis(nC, rf() * 0.25 * spread, phi), L, r, S, rf); continue; }
    const fr2 = cave.frame(offsetDir(fr, r * (0.7 + 0.9 * rf()) + (blocky ? r : 0), phi));
    cs.add(fr2.p, leanAxis(nC, v3.sub(fr2.p, fr.p), spread * (0.45 + 0.8 * rf())), L, r, S, rf);
  }
  const nSmall = Math.floor((o.small === undefined ? 30 : o.small) * (0.6 + 0.8 * rf()));
  for (let k = 0; k < nSmall; k++) {
    const dd = size * (0.05 + 0.4 * Math.pow(rf(), 0.8)) * (blocky ? 1.3 : 1);
    const fr2 = cave.frame(offsetDir(fr, dd, rf() * TAU));
    const ang = Math.min(1.1, spread * (0.3 + 1.0 * rf()) + (dd / size) * 0.4);
    const L = size * (0.05 + 0.26 * Math.pow(rf(), 2.2)), r = L * S.aspect * (1.1 + 0.7 * rf());
    const out = v3.add(v3.sub(fr2.p, fr.p), v3.mul(basisOf(fr2.n)[0], (rf() - 0.5) * dd));
    cs.add(fr2.p, leanAxis(v3.norm(v3.add(nC, fr2.n)), out, ang), L, r, S, rf);
  }
  cs.clusters.push({ p: v3.madd(fr.p, fr.n, size * 0.4), size, col: S.col, glow: S.mat !== 1 && S.mat !== 2 });
}

function growDruse(cs, cave, d, radius, count, S, P, rf) {
  // an irregular crust: elongated like a vein, a few larger points among many small ones
  const fr = cave.frame(d), squash = 0.3 + 0.7 * rf(), th = rf() * TAU;
  for (let k = 0; k < count; k++) {
    const dd = radius * Math.pow(rf(), 0.7), a = rf() * TAU, x = Math.cos(a) * dd, y = Math.sin(a) * dd * squash;
    const fr2 = cave.frame(offsetDir(fr, Math.hypot(x, y), Math.atan2(y, x) + th)), fall = 1 - dd / radius;
    const L = P.size * (0.04 + 0.42 * Math.pow(rf(), 3)) * (0.35 + 0.95 * fall), r = L * S.aspect * (1.3 + 0.8 * rf());
    cs.add(fr2.p, tiltAxis(fr2.n, rad(P.spread) * 0.6 * rf(), rf() * TAU), L, r, S, rf);
  }
  cs.clusters.push({ p: v3.madd(fr.p, fr.n, 0.3), size: radius * 0.35, col: S.col, glow: S.mat !== 1 && S.mat !== 2 });
}

// parameters that shape the rock; when none of them change, the cave mesh and boulders are reused
const CAVE_KEYS = ['seed', 'radius', 'height', 'elong', 'roughness', 'wallScale', 'stalactites', 'floorRelief', 'pool', 'poolDepth', 'shoreH', 'boulders', 'hero', 'meshRes'];

// cache (optional) remembers which cave was last built so a crystal-only change skips the rock.
function generate(P, cache) {
  const t0 = performance.now();
  const cave = buildCave(P), rf = makeRng(P.seed * 9781 + 11);
  const key = CAVE_KEYS.map((k) => P[k]).join('|');
  let opaque = null, rockTris = 0;
  if (cache && cache.key === key) {
    for (let i = 0; i < cache.calls; i++) rf();   // skip the random numbers the boulders used, so crystals come out identical
    rockTris = cache.tris;
  } else {
    let calls = 0;
    const counted = () => { calls++; return rf(); };
    const chunks = [caveMesh(cave, P.meshRes)];
    placeRocks(cave, P, counted, chunks);
    let nv = 0, ni = 0;
    for (const c of chunks) { nv += c.v.length; ni += c.i.length; }
    const ov = new Float32Array(nv), oi = new Uint32Array(ni);
    let vo = 0, io = 0;
    for (const c of chunks) { ov.set(c.v, vo); const b = vo / 7; for (let k = 0; k < c.i.length; k++) oi[io + k] = c.i[k] + b; vo += c.v.length; io += c.i.length; }
    opaque = { v: ov, i: oi };
    rockTris = oi.length / 3;
    if (cache) { cache.key = key; cache.calls = calls; cache.tris = rockTris; }
  }

  const tune = (key) => {
    const S = SPECIES[key];
    return { ...S, aspect: S.aspect / P.slender, tipAngle: clamp(S.tipAngle / P.sharp, 14, 76), jit: S.jit * P.irregular, alt: S.alt * P.irregular };
  };
  const S1 = tune(P.species), S2 = P.species2 !== 'none' ? tune(P.species2) : null;
  const pick = () => (S2 && rf() < P.mix ? S2 : S1);
  const cs = new CrystalSet(P.maxCrystals);
  cs.baseIor = S1.ior;
  const R = cave.R, el = cave.el;
  const dirBand = (y0, y1) => { const y = lerp(y0, y1, rf()), a = rf() * TAU, s = Math.sqrt(1 - y * y); return [Math.cos(a) * s, y, Math.sin(a) * s]; };

  if (P.hero > 0) growCluster(cs, cave, cave.dirToFloor(0, 0), P.hero, S1, P, rf, { big: 5 + Math.floor(rf() * 3), small: 70 });
  for (let i = 0; i < P.giants; i++) {
    // beams rise from the floor and lower walls toward the far roof
    const d1 = dirBand(-0.8, -0.12), f1 = cave.frame(d1);
    const d2 = v3.norm([-d1[0] * 0.7 + (rf() - 0.5) * 1.5, 0.35 + rf() * 1.2, -d1[2] * 0.7 + (rf() - 0.5) * 1.5]);
    const span = v3.sub(cave.surf(d2), f1.p), len = v3.len(span), axis = v3.mul(span, 1 / len);
    if (v3.dot(axis, f1.n) < 0.15) continue;
    const S = pick(), L = len * (rf() < 0.35 ? 1.04 : 0.4 + 0.42 * rf());
    cs.add(f1.p, axis, L, clamp(L * 0.5 * S.aspect * (0.7 + 0.6 * rf()), 0.14, 0.85), { ...S, taper: S.taper * 0.3 }, rf);
    cs.clusters.push({ p: v3.madd(f1.p, axis, L * 0.5), size: L * 0.4, col: S.col, glow: S.mat !== 1 && S.mat !== 2 });
  }
  for (let i = 0; i < P.clusters; i++) {
    const a = rf() * TAU, rr = R * lerp(0.2, 0.8, Math.sqrt(rf()));
    growCluster(cs, cave, cave.dirToFloor(Math.cos(a) * rr * el, Math.sin(a) * rr), P.size * (0.45 + 0.9 * rf()), pick(), P, rf);
  }
  for (let i = 0; i < P.ceiling; i++) growCluster(cs, cave, dirBand(0.35, 0.97), P.size * (0.4 + 0.8 * rf()), pick(), P, rf, { big: 2 + Math.floor(rf() * 3), small: 12, spread: 0.7 });
  for (let i = 0; i < P.druse; i++) growDruse(cs, cave, dirBand(-0.35, 0.75), 0.5 + 0.9 * rf(), Math.floor(90 + 110 * rf()), pick(), P, rf);
  for (let i = 0; i < P.scatter; i++) {
    const fr = cave.frame(dirBand(-1, -0.12)), S = pick(), L = P.size * (0.06 + 0.3 * rf() * rf());
    cs.add(fr.p, tiltAxis(fr.n, rf() * 0.7, rf() * TAU), L, L * S.aspect * (1 + 0.6 * rf()), S, rf);
  }
  const cr = cs.finish();
  const lights = cs.clusters.filter((c) => c.glow).sort((a, b) => b.size - a.size).slice(0, 8);
  return { opaque, crystals: cr, lights, stats: { crystals: cr.count, tris: rockTris + cr.vertCount / 3, ms: performance.now() - t0 } };
}

// the same generator runs in a worker so the page never stalls while a cave grows
const WORKER_MAIN = `
const cache = {};
onmessage = (e) => {
  try {
    const g = generate(e.data.P, cache);
    const tr = [g.crystals.vbuf, g.crystals.hdr.buffer, g.crystals.planes.buffer];
    if (g.opaque) tr.push(g.opaque.v.buffer, g.opaque.i.buffer);
    postMessage({ id: e.data.id, g }, tr);
  } catch (err) {
    cache.key = null;
    postMessage({ id: e.data.id, error: String((err && err.message) || err) });
  }
};
`;

// ───────────────────────── noise texture (rgba16f, tileable, mipped) ─────────────────────────
// r: rock height, gb: its gradient, a: independent fbm
function makeNoiseTexture(size) {
  const nz = makePerlin(1337), h = new Float32Array(size * size), a = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    let s = 0, s2 = 0, amp = 0.5, f = 4, w = 1;
    for (let o = 0; o < 6; o++) {
      const n = nz.p2(u * f, v * f, f, o * 17);
      // first octave is smooth, the rest are ridged so the surface breaks into creases and plates
      const rdg = o === 0 ? n : (0.42 - Math.abs(n)) * 1.9 * w;
      s += amp * rdg;
      w = clamp(0.55 + rdg * 1.2, 0.2, 1.3);
      if (o < 5) s2 += amp * nz.p2(u * f * 0.75 + 0.5, v * f * 0.75 + 0.5, f * 0.75, 101 + o * 13);
      amp *= 0.5; f *= 2;
    }
    h[y * size + x] = s; a[y * size + x] = s2;
  }
  let lv = new Float32Array(size * size * 4);
  const gs = size / 2 / 28;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, xp = (x + 1) % size, xm = (x + size - 1) % size, yp = (y + 1) % size, ym = (y + size - 1) % size;
    lv[i * 4] = h[i]; lv[i * 4 + 1] = (h[y * size + xp] - h[y * size + xm]) * gs; lv[i * 4 + 2] = (h[yp * size + x] - h[ym * size + x]) * gs; lv[i * 4 + 3] = a[i];
  }
  const mips = [];
  let s = size;
  for (;;) {
    const out = new Uint16Array(s * s * 4);
    for (let i = 0; i < out.length; i++) out[i] = toHalf(lv[i]);
    mips.push({ size: s, data: out });
    if (s === 1) break;
    const s2 = s >> 1, nx = new Float32Array(s2 * s2 * 4);
    for (let y = 0; y < s2; y++) for (let x = 0; x < s2; x++) for (let c = 0; c < 4; c++)
      nx[(y * s2 + x) * 4 + c] = (lv[(2 * y * s + 2 * x) * 4 + c] + lv[(2 * y * s + 2 * x + 1) * 4 + c] + lv[((2 * y + 1) * s + 2 * x) * 4 + c] + lv[((2 * y + 1) * s + 2 * x + 1) * 4 + c]) * 0.25;
    lv = nx; s = s2;
  }
  return mips;
}
