import { describe, expect, it } from 'vitest';
import { HEADER, SHAPES, buildSolids, generateGem, matchSolids, meshSolids, mixSolids, parseColor, type Solid } from '../src/build';
import { SPECIES_KEYS } from '../src/species';

const EPS = 1e-4;

/** Every vertex of a convex solid lies on or inside all of its planes. */
function expectConvex(s: Solid, label = '') {
  let worst = -Infinity;
  for (const f of s.faces) for (const p of f.poly) for (const pl of s.planes) worst = Math.max(worst, pl[0] * p[0] + pl[1] * p[1] + pl[2] * p[2] - pl[3]);
  expect(worst, label).toBeLessThan(EPS);
}

/** Closed shell: every directed edge is matched by the opposite edge of a neighbouring face. */
function expectClosed(s: Solid) {
  const key = (p: number[]) => p.map((x) => Math.round(x * 2e4)).join(',');
  const edges = new Map<string, number>();
  for (const f of s.faces) {
    for (let i = 0; i < f.poly.length; i++) {
      const a = key(f.poly[i]), b = key(f.poly[(i + 1) % f.poly.length]);
      if (a === b) continue;
      edges.set(`${a}>${b}`, (edges.get(`${a}>${b}`) ?? 0) + 1);
    }
  }
  let open = 0;
  for (const [e, n] of edges) {
    const [a, b] = e.split('>');
    if ((edges.get(`${b}>${a}`) ?? 0) !== n) open++;
  }
  // slivers below the weld tolerance can leave a stray edge on very irregular solids
  expect(open).toBeLessThanOrEqual(2);
}

function volume(s: Solid): number {
  let v = 0;
  for (const f of s.faces) for (let k = 1; k < f.poly.length - 1; k++) {
    const [a, b, c] = [f.poly[0], f.poly[k], f.poly[k + 1]];
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return v;
}

describe('generator', () => {
  it('builds every species in every shape', () => {
    for (const species of SPECIES_KEYS) for (const shape of SHAPES) {
      const solids = buildSolids({ species, shape, seed: 3 });
      expect(solids.length, `${species}/${shape}`).toBeGreaterThan(0);
      for (const s of solids) {
        expect(s.faces.length).toBeGreaterThanOrEqual(4);
        expect(volume(s), `${species}/${shape} winds outward`).toBeGreaterThan(0);
        expectConvex(s);
      }
    }
  });

  it('single stones are closed shells', () => {
    for (const shape of ['crystal', 'double', 'brilliant', 'oval', 'step', 'princess', 'rose', 'shard'] as const) {
      for (const seed of [1, 2, 3, 4, 5]) expectClosed(buildSolids({ species: 'quartz', shape, seed })[0]);
    }
  });

  it('is deterministic for a seed and differs across seeds', () => {
    const a = generateGem({ species: 'amethyst', shape: 'cluster', seed: 42 });
    const b = generateGem({ species: 'amethyst', shape: 'cluster', seed: 42 });
    const c = generateGem({ species: 'amethyst', shape: 'cluster', seed: 43 });
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
    expect(Array.from(a.positions)).not.toEqual(Array.from(c.positions));
  });

  it('fits the bounding sphere to the requested size', () => {
    for (const shape of SHAPES) for (const size of [1, 3.5]) {
      const g = generateGem({ species: 'emerald', shape, size, seed: 9 });
      expect(g.radius).toBeCloseTo(size / 2, 3);
    }
  });

  it('a round brilliant has the full facet set', () => {
    const [s] = buildSolids({ species: 'diamond', shape: 'brilliant', irregular: 0 });
    // table + 8 star + 8 bezel + 16 upper girdle + 16 girdle + 16 lower girdle + 8 pavilion mains
    expect(s.planes.length).toBe(73);
    expect(s.faces.length).toBe(73);
  });

  it('packs one data row per solid with the plane count in the header', () => {
    const g = generateGem({ species: 'quartz', shape: 'burst', seed: 5 });
    expect(g.dataHeight).toBe(g.solids.length);
    expect(g.data.length).toBe(g.dataWidth * g.dataHeight * 4);
    g.solids.forEach((s, id) => {
      const row = id * g.dataWidth * 4;
      expect(g.data[row + 16]).toBe(s.planes.length);
      expect(g.data[row + 36]).toBe(s.rooted ? 1 : 0);
      expect(g.dataWidth).toBeGreaterThanOrEqual(HEADER + s.planes.length);
      const first = row + HEADER * 4;
      expect(Math.hypot(g.data[first], g.data[first + 1], g.data[first + 2])).toBeCloseTo(1, 5);
    });
    expect(Math.max(...g.ids)).toBe(g.solids.length - 1);
    expect(g.vertexCount % 3).toBe(0);
  });

  it('normals are unit length and face away from the centre of each solid', () => {
    const g = generateGem({ species: 'ruby', shape: 'step', seed: 2 });
    for (let i = 0; i < g.vertexCount; i++) {
      const n = [g.normals[i * 3], g.normals[i * 3 + 1], g.normals[i * 3 + 2]], p = [g.positions[i * 3], g.positions[i * 3 + 1], g.positions[i * 3 + 2]];
      expect(Math.hypot(n[0], n[1], n[2])).toBeCloseTo(1, 5);
      expect(n[0] * p[0] + n[1] * p[1] + n[2] * p[2]).toBeGreaterThan(-1e-3);
    }
  });

  it('reuses buffers when they are large enough and refuses when they are not', () => {
    const big = generateGem({ species: 'diamond', shape: 'brilliant' });
    const small = buildSolids({ species: 'diamond', shape: 'crystal' });
    const out = meshSolids(small, big);
    expect(out.positions).toBe(big.positions);
    expect(out.vertexCount).toBeLessThan(big.positions.length / 3);
    const tiny = generateGem({ species: 'diamond', shape: 'crystal' });
    expect(() => meshSolids(buildSolids({ species: 'diamond', shape: 'brilliant' }), tiny)).toThrow(/too small/);
  });

  it('rejects unknown species, shapes and colours with a helpful message', () => {
    expect(() => buildSolids({ species: 'kryptonite' as never })).toThrow(/unknown species/);
    expect(() => buildSolids({ shape: 'blob' as never })).toThrow(/unknown shape/);
    expect(() => parseColor('teal')).toThrow(/cannot read colour/);
    expect(parseColor('#fff')).toEqual([1, 1, 1]);
    expect(parseColor(0x000000)).toEqual([0, 0, 0]);
  });
});

describe('morph', () => {
  const a = buildSolids({ species: 'quartz', shape: 'crystal', seed: 1 })[0];
  const b = buildSolids({ species: 'ruby', shape: 'brilliant', seed: 1 })[0];

  it('pairs every plane of both gems', () => {
    const m = matchSolids(a, b)!;
    expect(m.pa.length).toBe(m.pb.length);
    expect(m.pa.length).toBeGreaterThanOrEqual(Math.max(a.planes.length, b.planes.length));
    expect(m.pa.length).toBeLessThanOrEqual(a.planes.length + b.planes.length);
  });

  it('returns the endpoints exactly and valid convex solids in between', () => {
    const m = matchSolids(a, b)!;
    expect(mixSolids(m, 0)).toBe(a);
    expect(mixSolids(m, 1)).toBe(b);
    let last = volume(a);
    for (const t of [0.02, 0.1, 0.25, 0.5, 0.75, 0.9, 0.98]) {
      const s = mixSolids(m, t);
      expectConvex(s);
      expect(s.faces.length).toBeGreaterThanOrEqual(4);
      expect(volume(s)).toBeGreaterThan(0);
      expect(s.ior).toBeGreaterThan(Math.min(a.ior, b.ior) - 1e-6);
      expect(s.ior).toBeLessThan(Math.max(a.ior, b.ior) + 1e-6);
      last = volume(s);
    }
    expect(last).toBeGreaterThan(0);
  });

  it('starts and ends without a jump in volume', () => {
    const m = matchSolids(a, b)!;
    expect(volume(mixSolids(m, 0.001)) / volume(a)).toBeCloseTo(1, 1);
    expect(volume(mixSolids(m, 0.999)) / volume(b)).toBeCloseTo(1, 1);
  });

  it('refuses rooted cluster crystals', () => {
    const c = buildSolids({ species: 'quartz', shape: 'cluster', seed: 1 })[0];
    expect(c.rooted).toBe(true);
    expect(matchSolids(c, b)).toBeNull();
  });
});
