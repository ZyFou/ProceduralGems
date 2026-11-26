// Getting a gem out of the page: mesh files, a still image, or the few lines of code that rebuild it.
import { ACESFilmicToneMapping, BufferAttribute, BufferGeometry, Color, Group, Mesh, PerspectiveCamera, SRGBColorSpace, Scene, WebGLRenderer } from 'three';
import { generateGem, resolveRecipe, type GemRecipe } from './build';
import { Gem, splitOptions, type GemOptions } from './gem';
import { createPhysicalMaterial } from './physical';

type Source = Gem | Partial<GemRecipe>;

function arrays(source: Source): { positions: Float32Array; normals: Float32Array; count: number } {
  if (source instanceof Gem) {
    const a = source.geometry.toArrays();
    return { positions: a.positions, normals: a.normals, count: a.positions.length / 3 };
  }
  const g = generateGem(source);
  return { positions: g.positions.subarray(0, g.vertexCount * 3), normals: g.normals.subarray(0, g.vertexCount * 3), count: g.vertexCount };
}

const recipeOf = (source: Source): GemRecipe => (source instanceof Gem ? source.recipe : resolveRecipe(source));

/** Wavefront OBJ with flat normals. Vertices are welded, so the file stays small. */
export function toOBJ(source: Source, name = 'gem'): string {
  const { positions: P, normals: N, count } = arrays(source);
  const f = (x: number) => (Math.abs(x) < 5e-7 ? '0' : x.toFixed(6).replace(/\.?0+$/, ''));
  const vi = new Map<string, number>(), ni = new Map<string, number>(), v: string[] = [], vn: string[] = [], faces: string[] = [];
  const idx = (map: Map<string, number>, list: string[], tag: string, a: Float32Array, o: number) => {
    const key = `${f(a[o])} ${f(a[o + 1])} ${f(a[o + 2])}`;
    let i = map.get(key);
    if (i === undefined) { i = list.length + 1; map.set(key, i); list.push(`${tag} ${key}`); }
    return i;
  };
  for (let t = 0; t < count; t += 3) {
    const c: string[] = [];
    for (let k = 0; k < 3; k++) c.push(`${idx(vi, v, 'v', P, (t + k) * 3)}//${idx(ni, vn, 'vn', N, (t + k) * 3)}`);
    faces.push(`f ${c.join(' ')}`);
  }
  return `# procedural-gems\no ${name}\n${v.join('\n')}\n${vn.join('\n')}\ns off\n${faces.join('\n')}\n`;
}

/** Binary STL, for slicers and 3D printing. Every solid is a closed convex shell. */
export function toSTL(source: Source): ArrayBuffer {
  const { positions: P, normals: N, count } = arrays(source), tris = count / 3;
  const buf = new ArrayBuffer(84 + tris * 50), dv = new DataView(buf);
  const header = 'procedural-gems';
  for (let i = 0; i < header.length; i++) dv.setUint8(i, header.charCodeAt(i));
  dv.setUint32(80, tris, true);
  let o = 84;
  for (let t = 0; t < tris; t++) {
    for (let k = 0; k < 3; k++) dv.setFloat32(o + k * 4, N[t * 9 + k], true);
    for (let k = 0; k < 9; k++) dv.setFloat32(o + 12 + k * 4, P[t * 9 + k], true);
    o += 50;
  }
  return buf;
}

/**
 * Binary glTF with a physically based material (transmission, IOR, volume attenuation, dispersion),
 * so the gem looks right in Blender, model viewers and other engines. The ray-traced GemMaterial itself
 * cannot be stored in glTF.
 */
export async function toGLB(source: Source, name = 'gem'): Promise<ArrayBuffer> {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const { positions, normals } = arrays(source);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions.slice(), 3));
  geometry.setAttribute('normal', new BufferAttribute(normals.slice(), 3));
  const mesh = new Mesh(geometry, createPhysicalMaterial(recipeOf(source)));
  mesh.name = name;
  const scene = new Scene();
  scene.add(mesh);
  try {
    return (await new GLTFExporter().parseAsync(scene, { binary: true })) as ArrayBuffer;
  } finally {
    geometry.dispose();
    (mesh.material as { dispose(): void }).dispose();
  }
}

/** The options as formatted JSON: paste it back into `new Gem(...)` or `mountGem(...)`. */
export function toJSON(options: GemOptions): string {
  return JSON.stringify(options, null, 2);
}

export type CodeTarget = 'three' | 'dom' | 'element' | 'field';

const literal = (o: Record<string, unknown>, indent = ''): string => {
  const keys = Object.keys(o).filter((k) => o[k] !== undefined);
  if (!keys.length) return '{}';
  const one = `{ ${keys.map((k) => `${k}: ${JSON.stringify(o[k])}`).join(', ')} }`.replace(/"/g, "'");
  if (one.length <= 78 - indent.length) return one;
  return `{\n${keys.map((k) => `${indent}  ${k}: ${JSON.stringify(o[k]).replace(/"/g, "'")},`).join('\n')}\n${indent}}`;
};

/** A ready-to-paste snippet that recreates the gem. */
export function toCode(options: GemOptions & { stops?: GemOptions[] }, target: CodeTarget = 'three'): string {
  const { stops, ...gem } = options as GemOptions & { stops?: GemOptions[] } & Record<string, unknown>;
  const base = literal(gem as Record<string, unknown>);
  if (target === 'three') {
    return `import { Gem } from 'procedural-gems';\n\nconst gem = new Gem(${base});\nscene.add(gem);\n`;
  }
  if (target === 'element') {
    const g = gem as Record<string, unknown>;
    const attrs = Object.keys(g).filter((k) => g[k] !== undefined && typeof g[k] !== 'object').map((k) => `${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${String(g[k])}"`);
    if (stops?.length) attrs.push(`stops='${JSON.stringify(stops)}'`);
    return `<script type="module">import 'procedural-gems/element';</script>\n\n<procedural-gem ${attrs.join(' ')}></procedural-gem>\n`;
  }
  const withStops = stops?.length ? `${base.replace(/\s*}$/, '')}${base === '{}' ? '' : ','}\n  stops: [\n${stops.map((s) => `    ${literal(s as Record<string, unknown>, '    ')},`).join('\n')}\n  ],\n}`.replace(/^\{\},/, '{') : base;
  if (target === 'field') {
    return `import { floatGems } from 'procedural-gems/dom';\n\nfloatGems({\n  gems: [\n    { x: 0.82, y: 0.3, size: 220, parallax: 0.2, ...${withStops.replace(/\n/g, '\n    ')} },\n  ],\n});\n`;
  }
  return `import { mountGem } from 'procedural-gems/dom';\n\nmountGem('#gem', ${withStops});\n`;
}

export interface SnapshotOptions extends GemOptions {
  /** Output width in pixels. Default 1024. */
  width?: number;
  /** Output height in pixels. Default 1024. */
  height?: number;
  /** CSS colour behind the gem, or null for a transparent PNG. Default null. */
  background?: string | null;
  /** Share of the smaller side the gem fills. Default 0.8. */
  fit?: number;
  /** Orientation as `[x, y, z]` Euler angles in radians. */
  rotation?: [number, number, number];
}

export interface Snapshotter {
  /** Render one gem. Pass `into` to draw into your own canvas (it is resized to fit). */
  render(options?: SnapshotOptions, into?: HTMLCanvasElement): HTMLCanvasElement;
  dispose(): void;
}

/**
 * A reusable off-screen renderer for stills and thumbnails. One WebGL context serves any number of
 * renders, which matters because browsers only allow a handful of contexts per page.
 */
export function createSnapshotter(): Snapshotter {
  const canvas = document.createElement('canvas');
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.outputColorSpace = SRGBColorSpace;
  const scene = new Scene(), pivot = new Group(), camera = new PerspectiveCamera(30, 1, 0.1, 50);
  scene.add(pivot);
  return {
    render(options = {}, into) {
      const { width = 1024, height = 1024, background = null, fit = 0.8, rotation = [0.35, 0.6, 0.1], ...gemOptions } = options;
      renderer.setSize(width, height, false);
      if (background) renderer.setClearColor(new Color(background), 1);
      else renderer.setClearColor(0x000000, 0);
      const { recipe, look } = splitOptions(gemOptions);
      const gem = new Gem({ ...recipe, ...look, size: 1 });
      pivot.rotation.set(rotation[0], rotation[1], rotation[2]);
      pivot.add(gem);
      camera.aspect = width / height;
      camera.position.z = 0.5 / (fit * Math.tan((30 * Math.PI) / 360) * Math.min(1, width / height));
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      // copy out so the next render (or releasing the context) cannot disturb the result
      const out = into ?? document.createElement('canvas');
      out.width = width; out.height = height;
      const ctx = out.getContext('2d')!;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(canvas, 0, 0);
      pivot.remove(gem);
      gem.dispose();
      return out;
    },
    dispose() {
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

/** Render a gem off-screen and return a canvas. Runs in the browser; creates and frees its own WebGL context. */
export function toCanvas(options: SnapshotOptions = {}): HTMLCanvasElement {
  const snap = createSnapshotter();
  try {
    return snap.render(options);
  } finally {
    snap.dispose();
  }
}

/** Render a gem to a PNG blob (transparent unless `background` is set). */
export function toPNG(options: SnapshotOptions = {}): Promise<Blob> {
  return new Promise((resolve, reject) => {
    toCanvas(options).toBlob((b) => (b ? resolve(b) : reject(new Error('procedural-gems: the browser could not encode the image.'))), 'image/png');
  });
}

/** Save a string, buffer or blob as a file download. */
export function download(data: string | ArrayBuffer | Blob, filename: string, type = 'application/octet-stream'): void {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
