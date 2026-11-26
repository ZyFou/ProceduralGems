import { describe, expect, it } from 'vitest';
import { DataTexture, FloatType, Mesh, MeshPhysicalMaterial, MeshStandardMaterial } from 'three';
import { DEFAULT_LOOK, ENVIRONMENT_NAMES, Gem, GemGeometry, GemMaterial, HEADER, SPECIES, createPhysicalMaterial, defineSpecies, splitOptions } from '../src/index';
import { parseStop, parseStops } from '../src/element';
import { toCode, toJSON, toOBJ, toSTL } from '../src/export';

describe('Gem', () => {
  it('is a mesh with gem geometry, gem material and a float data texture', () => {
    const gem = new Gem({ species: 'amethyst', shape: 'brilliant', seed: 7 });
    expect(gem).toBeInstanceOf(Mesh);
    expect(gem.geometry).toBeInstanceOf(GemGeometry);
    expect(gem.material).toBeInstanceOf(GemMaterial);
    expect(gem.material.data).toBe(gem.geometry.data);
    expect(gem.geometry.data).toBeInstanceOf(DataTexture);
    expect(gem.geometry.data.type).toBe(FloatType);
    expect(gem.geometry.data.image.width).toBeGreaterThanOrEqual(HEADER + 73);
    for (const k of ['position', 'normal', 'gemId']) expect(gem.geometry.getAttribute(k)).toBeDefined();
    expect(gem.geometry.boundingSphere!.radius).toBeCloseTo(0.5, 3);
    expect(gem.geometry.drawRange.count).toBe(gem.geometry.toArrays().positions.length / 3);
  });

  it('regrows on shape options and only moves uniforms on look options', () => {
    const gem = new Gem({ species: 'quartz' });
    const before = gem.geometry.drawRange.count, version = gem.material.version;
    gem.set({ hue: 90, glow: 0.4, quality: 'low' });
    expect(gem.geometry.drawRange.count).toBe(before);
    expect(gem.material.version).toBe(version);
    expect(gem.material.uniforms.uTrace.value.x).toBe(2);
    expect(gem.material.uniforms.uTrace.value.y).toBe(0);
    expect(gem.material.uniforms.uOptics2.value.z).toBeCloseTo(0.4);
    gem.set({ shape: 'brilliant' });
    expect(gem.geometry.drawRange.count).not.toBe(before);
    expect(gem.recipe.shape).toBe('brilliant');
    expect(gem.material.data).toBe(gem.geometry.data);
  });

  it('morphs single stones continuously and switches clusters at the midpoint', () => {
    const gem = new Gem();
    const a = { species: 'quartz', shape: 'crystal' } as const, b = { species: 'emerald', shape: 'step' } as const;
    expect(gem.morph(a, b, 0.5)).toBe(true);
    expect(gem.solids).toHaveLength(1);
    const mid = gem.solids[0].ior;
    expect(mid).toBeGreaterThan(SPECIES.quartz.ior);
    expect(mid).toBeLessThan(SPECIES.emerald.ior);
    expect(gem.material.data).toBe(gem.geometry.data);
    const c = { species: 'quartz', shape: 'cluster' } as const;
    expect(gem.morph(a, c, 0.4)).toBe(false);
    expect(gem.solids).toHaveLength(1);
    expect(gem.morph(a, c, 0.6)).toBe(false);
    expect(gem.solids.length).toBeGreaterThan(1);
  });

  it('splits flat options into recipe and look', () => {
    const { recipe, look } = splitOptions({ species: 'ruby', seed: 3, hue: 10, environment: 'void' });
    expect(recipe).toEqual({ species: 'ruby', seed: 3 });
    expect(look).toEqual({ hue: 10, environment: 'void' });
  });
});

describe('GemMaterial', () => {
  it('applies every built-in environment and keeps the look readable', () => {
    const m = new GemMaterial();
    expect(m.look).toMatchObject(DEFAULT_LOOK);
    for (const environment of ENVIRONMENT_NAMES) {
      m.setLook({ environment });
      expect(m.uniforms.uLightDir.value.length()).toBeCloseTo(1, 5);
    }
    expect(() => m.setLook({ environment: 'nope' as never })).toThrow(/unknown environment/);
  });

  it('recompiles only when the environment map type changes', () => {
    const m = new GemMaterial();
    const v0 = m.version;
    m.setLook({ envRotation: 1, density: 2 });
    expect(m.version).toBe(v0);
    const tex = new DataTexture(new Uint8Array(4), 1, 1);
    m.setLook({ envMap: tex });
    expect(m.defines).toHaveProperty('GEM_ENV_EQUIRECT');
    expect(m.version).toBeGreaterThan(v0);
    const v1 = m.version;
    m.setLook({ envMap: null });
    expect(m.defines).toEqual({});
    expect(m.version).toBeGreaterThan(v1);
  });

  it('hue matrix is the identity at 0 and a rotation elsewhere', () => {
    const m = new GemMaterial({ hue: 0 });
    expect(m.uniforms.uHue.value.elements.map((x: number) => +x.toFixed(6))).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    m.setLook({ hue: 120 });
    // 120 degrees about the grey axis cycles the channels
    const e = m.uniforms.uHue.value.elements.map((x: number) => +x.toFixed(5));
    expect(e.filter((x: number) => x === 1)).toHaveLength(3);
    expect(e.filter((x: number) => x === 0)).toHaveLength(6);
  });
});

describe('polished stones and material settings', () => {
  it('opal and labradorite are smooth: corners share one averaged normal', () => {
    for (const species of ['opal', 'blackOpal', 'boulderOpal', 'labradorite'] as const) {
      const gem = new Gem({ species, seed: 4 }), [s] = gem.solids;
      expect(s.smooth, species).toBe(true);
      expect(s.planes.length).toBeGreaterThan(100);
      const { positions, normals } = gem.geometry.toArrays(), seen = new Map<string, string>();
      let shared = 0;
      for (let i = 0; i < positions.length; i += 3) {
        const key = [0, 1, 2].map((k) => positions[i + k].toFixed(4)).join(','), n = [0, 1, 2].map((k) => normals[i + k].toFixed(4)).join(',');
        expect(Math.hypot(normals[i], normals[i + 1], normals[i + 2])).toBeCloseTo(1, 4);
        if (seen.has(key)) { expect(seen.get(key)).toBe(n); shared++; } else seen.set(key, n);
      }
      expect(shared).toBeGreaterThan(positions.length / 6);
      // the header tells the shader to skip the facet bevel
      expect(gem.geometry.data.image.data[9 * 4 + 1]).toBe(1);
    }
    expect(new Gem({ species: 'labradorite', shape: 'brilliant' }).solids[0].smooth).toBe(false);
    expect(new Gem({ species: 'quartz' }).solids[0].smooth).toBe(false);
  });

  it('surface, pattern and play-of-colour settings reach their uniforms without recompiling', () => {
    const gem = new Gem({ species: 'labradorite' }), v = gem.material.version, u = gem.material.uniforms;
    gem.set({ roughness: 2, relief: 0.5, grain: 3, patina: 0.2, pattern: 1.5, contrast: 2, lines: 0.3, cracks: 0.7, inclusions: 0.1, play: 1.4, playHue: 0.5, playSpread: 2, depth: 3 });
    expect(u.uSurface.value.toArray()).toEqual([2, 0.5, 3, 0.2]);
    expect(u.uPattern.value.toArray()).toEqual([1.5, 2, 0.3, 0.7]);
    expect(u.uPlay.value.toArray()).toEqual([1.4, 0.5, 2, 0.1]);
    expect(u.uDepth.value).toBe(3);
    expect(gem.material.version).toBe(v);
    expect(new GemMaterial().uniforms.uPlay.value.toArray()).toEqual([1, 0, 1, 1]);
  });
});

describe('helpers', () => {
  it('defines custom species from a built-in one', () => {
    const s = defineSpecies({ name: 'Paraiba', col: [0.1, 0.9, 0.85] }, 'tourmaline');
    expect(s.sides).toBe(SPECIES.tourmaline.sides);
    expect(new Gem({ species: s, shape: 'oval' }).solids[0].colB[0]).toBeLessThan(0.5);
  });

  it('physical fallback picks transmission for clear stones and metalness for metals', () => {
    const clear = createPhysicalMaterial({ species: 'sapphire' }) as MeshPhysicalMaterial;
    expect(clear).toBeInstanceOf(MeshPhysicalMaterial);
    expect(clear.transmission).toBe(1);
    expect(clear.ior).toBeCloseTo(1.77);
    const metal = createPhysicalMaterial({ species: 'gold' }) as MeshStandardMaterial;
    expect(metal.metalness).toBe(1);
  });

  it('parses element stop shorthand', () => {
    expect(parseStop('amethyst brilliant seed=7 hue=20 #8844ff')).toEqual({ species: 'amethyst', shape: 'brilliant', seed: 7, hue: 20, color: '#8844ff' });
    expect(parseStop('labradorite playHue=0.5 lines=2')).toEqual({ species: 'labradorite', playHue: 0.5, lines: 2 });
    expect(parseStops('quartz crystal, ruby:brilliant, void')).toEqual([{ species: 'quartz', shape: 'crystal' }, { species: 'ruby', shape: 'brilliant' }, { environment: 'void' }]);
    expect(parseStops('[{"species":"opal"}]')).toEqual([{ species: 'opal' }]);
  });
});

describe('export', () => {
  const recipe = { species: 'diamond', shape: 'brilliant', seed: 1 } as const;

  it('writes a welded OBJ', () => {
    const obj = toOBJ(recipe, 'stone');
    const count = (re: RegExp) => (obj.match(re) ?? []).length;
    expect(obj).toContain('o stone');
    expect(count(/^vn /gm)).toBe(73);
    expect(count(/^v /gm)).toBeLessThan(count(/^f /gm));
    for (const line of obj.split('\n').filter((l) => l.startsWith('f '))) expect(line).toMatch(/^f \d+\/\/\d+ \d+\/\/\d+ \d+\/\/\d+$/);
  });

  it('writes a binary STL of the right length', () => {
    const stl = toSTL(recipe), tris = new DataView(stl).getUint32(80, true);
    expect(tris).toBeGreaterThan(73);
    expect(stl.byteLength).toBe(84 + tris * 50);
  });

  it('accepts a live Gem as well as a recipe', () => {
    const gem = new Gem(recipe);
    expect(toSTL(gem).byteLength).toBe(toSTL(recipe).byteLength);
  });

  it('generates code for each target', () => {
    const options = { species: 'amethyst' as const, shape: 'brilliant' as const, seed: 7, hue: 12 };
    expect(toCode(options, 'three')).toContain("new Gem({ species: 'amethyst', shape: 'brilliant', seed: 7, hue: 12 })");
    expect(toCode(options, 'element')).toContain('<procedural-gem species="amethyst" shape="brilliant" seed="7" hue="12">');
    const dom = toCode({ ...options, stops: [{ species: 'quartz' }, { species: 'ruby' }] }, 'dom');
    expect(dom).toContain("mountGem('#gem', {");
    expect(dom).toContain("{ species: 'ruby' },");
    expect(toCode({ ...options, stops: [{ species: 'quartz' }, { species: 'ruby' }] }, 'field')).toContain('floatGems({');
    expect(JSON.parse(toJSON(options))).toEqual(options);
  });
});
