import { Download } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { ENVIRONMENTS, ENVIRONMENT_NAMES, QUALITY, SHAPES, SPECIES, SPECIES_KEYS } from 'procedural-gems';
import { Footer, InstallCommand } from '@/components/bits';
import { CodeBlock, InlineCode as C } from '@/components/code';
import { GemThumb } from '@/components/GemThumb';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/controls';
import examples from '@/generated/examples.json';
import sizes from '@/generated/size.json';
import { PACKAGE_VERSION, REPO_URL, api, track, type VersionItem } from '@/lib/api';
import { href } from '@/lib/router';
import { cn, formatBytes } from '@/lib/utils';

// ───────────────────────── building blocks ─────────────────────────
const H2 = ({ children, id }: { children: ReactNode; id?: string }) => <h2 id={id} className="mt-12 mb-3 scroll-mt-24 text-[20px] font-semibold">{children}</h2>;
const P = ({ children }: { children: ReactNode }) => <p className="my-3 max-w-[68ch] text-[14.5px] leading-[1.7] text-muted">{children}</p>;
const Note = ({ children }: { children: ReactNode }) => <div className="glass my-5 max-w-[68ch] rounded-xl border-l-2 border-l-white/40 px-4 py-3 text-[13.5px] leading-relaxed text-muted">{children}</div>;

function Table({ head, rows, mono = [0] }: { head: string[]; rows: ReactNode[][]; mono?: number[] }) {
  return (
    <div className="glass my-5 overflow-x-auto rounded-xl">
      <table className="w-full min-w-[520px] border-collapse text-left text-[13px]">
        <thead><tr>{head.map((h) => <th key={h} className="border-b border-line px-3.5 py-2.5 text-[11px] font-medium tracking-[0.06em] text-dim uppercase">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line last:border-b-0">
              {r.map((c, j) => <td key={j} className={cn('px-3.5 py-2 align-top text-muted', mono.includes(j) && 'font-mono text-[12.5px] whitespace-nowrap text-zinc-200')}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ───────────────────────── reference data ─────────────────────────
const RECIPE: ReactNode[][] = [
  ['species', 'SpeciesKey | Species', "'quartz'", 'Mineral. Sets colour, optics and the natural habit.'],
  ['shape', 'GemShape', "'crystal'", <>Natural growth (<C>crystal</C>, <C>double</C>, <C>cluster</C>, <C>burst</C>) or a cut (<C>brilliant</C>, <C>oval</C>, <C>step</C>, <C>princess</C>, <C>rose</C>, <C>shard</C>).</>],
  ['seed', 'number', '1', 'Same seed, same gem.'],
  ['size', 'number', '1', 'Diameter of the bounding sphere in local units. The gem is centred on its origin.'],
  ['slender', 'number', '1', 'Above 1 gives thinner crystals. Natural shapes only.'],
  ['sharp', 'number', '1', 'Above 1 gives sharper terminations. Natural shapes only.'],
  ['irregular', 'number', '1', '0 is a textbook crystal or an ideal cut; higher values look hand-made.'],
  ['count', 'number', '0', 'Large crystals in a cluster or burst. 0 lets the seed decide.'],
  ['spread', 'number', '38', 'How far cluster crystals lean apart, in degrees.'],
  ['matrix', 'boolean', 'true', 'Grow clusters on a piece of dark host rock.'],
  ['color', "string | number | [r, g, b]", '—', 'Override the body colour. Strings and numbers are sRGB; arrays are linear.'],
  ['ior', 'number', 'species', 'Override the refractive index.'],
  ['dispersion', 'number', 'species', 'Override dispersion (index difference between red and blue).'],
];
const LOOK: ReactNode[][] = [
  ['quality', "'low' | 'medium' | 'high'", "'high'", 'Preset for bounces and how dispersion is traced. See Performance.'],
  ['bounces', 'number', '—', 'Internal reflections followed (1 to 8). Overrides quality.'],
  ['dispersionMode', "'off' | 'fast' | 'full'", '—', 'Overrides quality.'],
  ['environment', 'name | Partial<Environment>', "'studio'", 'Built-in lighting rig, or your own values.'],
  ['envMap', 'Texture | CubeTexture | null', 'null', 'Reflect and refract your own map instead of the rig.'],
  ['envIntensity', 'number', '1', 'Brightness of everything the gem reflects and refracts.'],
  ['envRotation', 'number', '0', 'Turns the environment about the vertical axis, in radians.'],
  ['density', 'number', '1', 'Colour density multiplier. 0 is water-clear.'],
  ['hue', 'number', '0', 'Hue shift in degrees.'],
  ['fire', 'number', '1', "Multiplier for the species' dispersion."],
  ['iorOffset', 'number', '0', "Added to the species' refractive index."],
  ['bevel', 'number', '1', 'Edge highlight width.'],
  ['veils', 'number', '1', 'Healed-fracture veils inside the stone.'],
  ['milk', 'number', '1', 'Milky inclusions near the root.'],
  ['striation', 'number', '1', 'Growth lines on prism faces.'],
  ['iridescence', 'number', '0.35', 'Thin-film colours on veils, and opal fire.'],
  ['glow', 'number', '0', 'Self-illumination tinted by the body colour.'],
];
const SURFACE: ReactNode[][] = [
  ['roughness', '1', 'Metals, stones, opal, labradorite', 'Surface roughness multiplier. Below 1 is more polished.'],
  ['relief', '1', 'Metals, banded stones', 'Depth of dents and hammering. 0 is flat.'],
  ['grain', '1', 'Metals, banded stones', 'Scale of the surface noise. Above 1 is finer.'],
  ['patina', '1', 'Metals', 'How much tarnish gathers.'],
  ['pattern', '1', 'Banded stones, opal, labradorite', 'Pattern scale: more, smaller bands, patches or zones.'],
  ['contrast', '1', 'Banded stones, opal', 'Band sharpness, or how abruptly opal patches switch on and off.'],
  ['lines', '1', 'Opal, labradorite', 'Twinning hairlines in labradorite; the grain inside opal patches.'],
  ['cracks', '1', 'Labradorite', 'The crack network.'],
  ['inclusions', '1', 'Labradorite, boulder opal', 'Dull dark inclusions, or the share of host rock.'],
  ['play', '1', 'Opal, labradorite', 'Brightness of the play of colour.'],
  ['playHue', '0', 'Opal, labradorite', 'Shift along the spectrum: negative toward violet, positive toward red. About 0.5 turns blue labradorite gold.'],
  ['playSpread', '1', 'Opal, labradorite', 'How many different hues appear. 0 is a single colour.'],
  ['depth', '1', 'Opal, labradorite', 'How far under the surface the colour sits.'],
];
const MOTION: ReactNode[][] = [
  ['stops', 'GemOptions[]', '—', 'Keyframes along the progress. The gem morphs from one to the next.'],
  ['progress', "'element' | 'page' | 'none' | () => number", "'element'", 'What drives the morph: the element crossing the viewport, the document scroll, or your own 0..1 value.'],
  ['spin', 'number', '0.25', 'Rotation about the gem axis, radians per second.'],
  ['float', 'number', '0.5', 'Gentle bobbing, 0 to 1.'],
  ['tilt', 'number', '0.35', 'How much the gem leans toward the pointer.'],
  ['scrollSpin', 'number', '0.5', 'Extra turns across the whole progress.'],
  ['shimmer', 'number', '0.12', 'How fast the lighting turns around the gem, radians per second.'],
  ['pose', '[x, z]', 'by shape', 'Resting tilt in radians.'],
  ['fit', 'number', '0.8', 'mountGem only: share of the smaller canvas side the gem fills.'],
  ['maxPixelRatio', 'number', '2', 'Upper bound for the device pixel ratio.'],
  ['adaptive', 'boolean', 'true', 'Lower the resolution when frames run long.'],
];
const MAT = ['Clear', 'Metal', 'Banded stone', 'Opal', 'Sheen'];

// ───────────────────────── sections ─────────────────────────
function Start() {
  return (
    <>
      <P>procedural-gems draws gemstones without any assets: the shapes come from plane equations, the lighting from a function in the shader. It needs three.js and a browser with WebGL2.</P>
      <H2>Install</H2>
      <InstallCommand />
      <P><C>three</C> is a peer dependency (0.160 or newer), so the gems use the same copy of three.js as the rest of your app.</P>
      <H2>A gem in a scene</H2>
      <CodeBlock title="scene.ts" code={`import * as THREE from 'three';
import { Gem } from 'procedural-gems';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const gem = new Gem({ species: 'amethyst', shape: 'brilliant', seed: 7 });
scene.add(gem);`} />
      <H2>A gem on a page</H2>
      <CodeBlock title="main.ts" code={`import { mountGem } from 'procedural-gems/dom';

// transparent canvas, sized by the element, paused while off-screen
mountGem('#gem', { species: 'emerald', shape: 'step' });`} />
      <H2>Entry points</H2>
      <Table head={['Import', 'Gives you', 'Gzip']} rows={sizes.entries.map((e) => [e.name, e.note, formatBytes(e.gzip)])} />
      <Note>Every entry is tree-shakeable ES modules with TypeScript declarations. Sizes are measured minified with three.js external; entries that build on the core include it.</Note>
    </>
  );
}

function Three() {
  return (
    <>
      <P>A <C>Gem</C> is a <C>THREE.Mesh</C>. Position, rotate, scale, parent and raycast it like any other mesh. It is opaque and draws in a single pass, so it needs no sorting and works with shadows and post-processing.</P>
      <CodeBlock code={`import { Gem } from 'procedural-gems';

const gem = new Gem({ species: 'sapphire', shape: 'oval', size: 2 });
scene.add(gem);

gem.set({ hue: 20, glow: 0.3 });       // look: uniforms only
gem.set({ shape: 'princess', seed: 4 }); // shape: regrows the mesh, about 1 ms
gem.dispose();                          // when you remove it for good`} />
      <H2>Geometry and material separately</H2>
      <P><C>GemGeometry</C> is an ordinary <C>BufferGeometry</C> with <C>position</C>, flat <C>normal</C> and a <C>gemId</C> attribute. <C>GemMaterial</C> reads the planes of each stone from <C>geometry.data</C>, a small float texture.</P>
      <CodeBlock code={`import { GemGeometry, GemMaterial } from 'procedural-gems';

const geometry = new GemGeometry({ species: 'quartz', shape: 'cluster', seed: 12 });
const material = new GemMaterial({ data: geometry.data, environment: 'void' });
const mesh = new THREE.Mesh(geometry, material);

// InstancedMesh works: the shader inverts each instance matrix itself
const field = new THREE.InstancedMesh(geometry, material, 200);`} />
      <H2>Lighting</H2>
      <P>Gems do not read scene lights. They reflect and refract an environment: by default a procedural studio rig ({ENVIRONMENT_NAMES.map((e, i) => <span key={e}><C>{e}</C>{i < ENVIRONMENT_NAMES.length - 1 ? ', ' : ''}</span>)}), or your own cube or equirectangular map.</P>
      <CodeBlock code={`gem.set({ environment: 'glacier', envIntensity: 1.2 });

// match the rest of your scene
gem.set({ envMap: scene.background });           // CubeTexture or equirect Texture

// animate the rig: nearly free, and it makes a still gem scintillate
gem.material.envRotation = clock.elapsedTime * 0.2;`} />
      <Note>The material refracts its environment, not the objects behind it. That is what keeps it to one cheap pass. When a stone must show the scene through itself, use <C>createPhysicalMaterial(recipe)</C> on the same geometry: a <C>MeshPhysicalMaterial</C> with transmission, attenuation and dispersion set from the species.</Note>
      <H2>WebGPURenderer</H2>
      <P><C>GemMaterial</C> is a GLSL <C>ShaderMaterial</C> and runs on <C>WebGLRenderer</C>. With <C>WebGPURenderer</C>, use <C>GemGeometry</C> together with <C>createPhysicalMaterial</C>.</P>
      <H2>Custom species</H2>
      <CodeBlock code={`import { Gem, defineSpecies } from 'procedural-gems';

const paraiba = defineSpecies({ name: 'Paraiba', col: [0.1, 0.9, 0.85], col2: [0.3, 0.95, 0.9], ior: 1.64 }, 'tourmaline');
scene.add(new Gem({ species: paraiba, shape: 'oval' }));

// or keep a built-in species and only change its colour
new Gem({ species: 'quartz', color: '#4fd1c5' });`} />
    </>
  );
}

function Page() {
  return (
    <>
      <P>The DOM layer puts gems on a page without you writing any three.js. Canvases are transparent, render only when something changes, pause off-screen and when the tab is hidden, and stop animating under <C>prefers-reduced-motion</C>.</P>
      <H2>mountGem: one gem in an element</H2>
      <CodeBlock code={`import { mountGem } from 'procedural-gems/dom';

const mount = mountGem('#gem', { species: 'ruby', shape: 'oval', spin: 0.4, tilt: 0.5 });

mount?.set({ species: 'sapphire' });   // update anything later
mount?.dispose();                      // removes the canvas, frees the context`} />
      <P>The canvas fills the target element; an element with no height becomes a square. <C>mountGem</C> returns <C>null</C> when WebGL2 is missing, so a CSS fallback behind it simply stays visible.</P>
      <H2>floatGems: many gems, one canvas</H2>
      <P>Browsers allow only a handful of WebGL contexts per page. <C>floatGems</C> draws any number of gems on a single fixed, click-through canvas, each one either pinned to the viewport with parallax or following an element.</P>
      <CodeBlock code={`import { floatGems } from 'procedural-gems/dom';

const field = floatGems({
  zIndex: 0,
  gems: [
    // follows an element; x and y are fractions of its box
    { anchor: '#hero-gem', x: 0.5, y: 0.5, size: 420, species: 'amethyst', shape: 'brilliant' },
    // viewport fractions; parallax 0 = pinned to the screen, 1 = scrolls with the page
    { x: 0.94, y: 1.3, size: 80, parallax: 0.5, species: 'citrine', shape: 'double' },
  ],
});

field?.set(1, { size: 120, hue: 40 });
field?.add({ x: 0.1, y: 2, size: 64, species: 'diamond', shape: 'brilliant' });`} />
      <H2>The HTML element</H2>
      <CodeBlock lang="html" code={`<script type="module">import 'procedural-gems/element';</script>

<procedural-gem species="diamond" shape="brilliant" environment="void"></procedural-gem>
<procedural-gem stops="quartz double, amethyst brilliant, ruby oval" scroll-spin="1"></procedural-gem>

<style>
  procedural-gem { width: 280px; height: 280px; }
  procedural-gem[unsupported] { background: url(gem.png) center / contain no-repeat; }
</style>`} />
      <P>Attributes mirror the options in kebab-case. <C>stops</C> takes a JSON array or comma-separated shorthand, where each stop is any mix of a species, a shape, an environment, <C>#rrggbb</C> and <C>key=value</C> pairs. The element exposes its mount as <C>element.stage</C>.</P>
      <H2>Options</H2>
      <P>Everything from the recipe and look tables in the API reference, plus:</P>
      <Table head={['Option', 'Type', 'Default', 'Description']} rows={MOTION} />
      <H2>Accessibility</H2>
      <P>Canvases are marked <C>aria-hidden</C>: the gems are decoration. Do not put information only in a gem. Motion options are ignored when the visitor asks for reduced motion; scroll-driven morphing still follows their own scrolling.</P>
    </>
  );
}

function Morph() {
  return (
    <>
      <P>Every stone is a convex solid described by planes, so any stone can turn into any other: interpolate the planes, re-clip the faces. Give a gem two or more <C>stops</C> and it morphs between them as the progress runs from 0 to 1.</P>
      <CodeBlock code={`mountGem('#gem', {
  spin: 0.2,
  stops: [
    { species: 'quartz', shape: 'double', seed: 5 },
    { species: 'amethyst', shape: 'brilliant', seed: 7, hue: 0 },
    { species: 'emerald', shape: 'step', seed: 4, glow: 0.3 },
  ],
});`} />
      <H2>What drives the progress</H2>
      <Table head={['progress', 'Meaning']} rows={[
        ["'element'", 'Default with stops. 0 when the element enters the bottom of the viewport, 1 when it leaves the top.'],
        ["'page'", 'The document scroll position, top to bottom.'],
        ['() => number', 'Your own value in 0..1: a sticky section, a slider, a timeline, audio.'],
        ['setProgress(t)', 'Take over imperatively on a mount; pass null to hand control back.'],
      ]} />
      <CodeBlock title="pinned section" code={`const section = document.querySelector('#story');   // tall section with a sticky child

mountGem('#story-gem', {
  stops,
  progress: () => {
    const r = section.getBoundingClientRect();
    return Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
  },
});`} />
      <H2>How the blend works</H2>
      <P>Faces of the two stones that point the same way are paired, best matches first. A pair interpolates normal and offset. A face with no partner is paired with a plane resting on the other stone's surface, so it grows out of an edge or a corner instead of popping in. Colour is blended in absorption space, which keeps the hue path clean between, say, green and red.</P>
      <P>Numeric look options (<C>hue</C>, <C>glow</C>, <C>density</C>, <C>envRotation</C> and so on) interpolate too. Clusters and bursts are many solids and cannot blend face by face: they switch at the midpoint, covered by a quick scale dip.</P>
      <H2>In your own render loop</H2>
      <CodeBlock code={`const from = { species: 'quartz', shape: 'crystal' };
const to = { species: 'ruby', shape: 'brilliant' };

// returns true when the blend is continuous, false when it had to switch
gem.morph(from, to, t);`} />
      <Note>A morph step re-clips the mesh on the CPU: about 0.25 ms for a 73-plane brilliant. The pairing is cached per pair of recipes, and buffers are reused, so scrubbing back and forth allocates nothing on the GPU.</Note>
    </>
  );
}

function Api() {
  const [shape, setShape] = useState<'crystal' | 'brilliant'>('crystal');
  return (
    <>
      <P>Options are one flat object: shape options (the recipe) regrow the mesh, look options only move uniforms. <C>gem.set()</C>, <C>mountGem()</C>, <C>floatGems()</C> and the element all take the same keys.</P>
      <H2 id="recipe">Recipe</H2>
      <Table head={['Option', 'Type', 'Default', 'Description']} rows={RECIPE} />
      <H2 id="look">Look</H2>
      <Table head={['Option', 'Type', 'Default', 'Description']} rows={LOOK} />
      <H2 id="surface">Surface and pattern</H2>
      <P>Metals, banded stones, opal and labradorite are more than a colour and a reflection: they are noise, pattern and structure. These options scale what each species defines, so 1 always means "as the mineral comes". All are numbers, all are look options, and all can be animated or used in scroll stops.</P>
      <Table head={['Option', 'Default', 'Applies to', 'Description']} rows={SURFACE} />
      <CodeBlock code={`new Gem({ species: 'labradorite', playHue: 0.5, lines: 1.6, inclusions: 0.4 });   // a gold stone, strongly twinned
new Gem({ species: 'blackOpal', pattern: 2.2, contrast: 1.8 });                   // pinfire opal
new Gem({ species: 'gold', relief: 0.2, roughness: 0.5 });                        // polished rather than hammered
new Gem({ species: 'malachite', pattern: 1.8, contrast: 2.5 });                   // tight, sharp banding`} />
      <H2 id="species">Species</H2>
      <div className="mb-3 flex gap-1.5">
        {(['crystal', 'brilliant'] as const).map((s) => <Button key={s} size="sm" variant={shape === s ? 'default' : 'outline'} onClick={() => setShape(s)}>{s === 'crystal' ? 'Natural habit' : 'Brilliant cut'}</Button>)}
      </div>
      <Table mono={[1]} head={['', 'Key', 'Name', 'Kind', 'Habit', 'Index', 'Dispersion']} rows={SPECIES_KEYS.map((k) => {
        const s = SPECIES[k];
        return [<div className="size-10"><GemThumb species={k} shape={shape} seed={3} pixels={96} fit={0.92} label={s.name} /></div>, k, s.name, MAT[s.mat], s.kind === 'prism' ? `${s.sides}-sided prism, ${s.tip} tip` : s.kind, s.ior.toFixed(2), s.disp.toFixed(3)];
      })} />
      <H2 id="shapes">Shapes</H2>
      <Table head={['Shape', 'Description']} rows={[
        ['crystal', 'The natural habit standing on a flat base: a prism with its termination, or a cube, octahedron, dodecahedron, nugget. Opal and labradorite take their polished form here: cabochon, tumbled stone, free-standing slab, shaded smooth.'],
        ['double', 'Double-terminated: both ends grown.'],
        ['cluster', 'Several large crystals and a spray of small ones on a piece of host rock.'],
        ['burst', 'Crystals radiating from one point in every direction.'],
        ['brilliant', 'Round brilliant, 57 facets plus a 16-sided girdle, with correct crown and pavilion angles.'],
        ['oval', 'The brilliant stretched to an oval outline.'],
        ['step', 'Emerald cut: a cut-cornered rectangle with three terraces above and below.'],
        ['princess', 'Square outline with a chevron pavilion.'],
        ['rose', 'Flat back and a faceted dome.'],
        ['shard', 'A random convex splinter, for abstract decoration.'],
      ]} />
      <P>All {SHAPES.length} shapes work with all {SPECIES_KEYS.length} species.</P>
      <H2 id="environments">Environments</H2>
      <Table head={['Name', 'Backdrop', 'Use']} rows={ENVIRONMENT_NAMES.map((e) => [e, <span className="inline-flex items-center gap-2"><span className="inline-block size-3 rounded-full border border-line" style={{ background: `rgb(${ENVIRONMENTS[e].sky.map((x) => Math.round(Math.min(1, Math.pow(x, 1 / 2.2)) * 255)).join(',')})` }} />{ENVIRONMENTS[e].ambient.every((x) => x === ENVIRONMENTS[e].ambient[0]) ? 'neutral' : 'tinted'}</span>,
        { studio: 'Default. Neutral dark studio; sits well on dark pages.', void: 'Almost black with hard lights: maximum drama and fire.', paper: 'Bright and even with dark flags. For light pages.', daylight: 'Blue sky over warm ground.', ember: 'Low warm light, like a lamp-lit display case.', glacier: 'Cold teal and blue.' }[e]])} />
      <P>Pass an object instead of a name to set <C>sky</C>, <C>horizon</C>, <C>ground</C>, <C>key</C>, <C>strip</C>, <C>sparkle</C>, <C>flags</C>, <C>ambient</C>, <C>lightDirection</C>, <C>lightColor</C> and <C>root</C> yourself; missing keys come from <C>studio</C>.</P>
      <H2 id="exports">Everything exported</H2>
      <Table head={['From', 'Exports']} mono={[0]} rows={[
        ['procedural-gems', 'Gem, GemGeometry, GemMaterial, createPhysicalMaterial, SPECIES, SPECIES_KEYS, defineSpecies, ENVIRONMENTS, SHAPES, DEFAULT_RECIPE, DEFAULT_LOOK, QUALITY, generateGem, buildSolids, meshSolids, matchSolids, mixSolids, polygonize, habitPlanes, brilliantPlanes, stepPlanes, princessPlanes, rosePlanes, shardPlanes, scalePlanes, GEM_VERTEX, GEM_FRAGMENT, VERSION'],
        ['procedural-gems/dom', 'mountGem, floatGems, GemMount, GemField, isSupported'],
        ['procedural-gems/element', 'registers <procedural-gem>; defineGemElement, parseStops'],
        ['procedural-gems/export', 'toGLB, toOBJ, toSTL, toPNG, toCanvas, createSnapshotter, toCode, toJSON, download'],
        ['procedural-gems/cave', 'mountCave, isCaveSupported, CAVE_PRESETS, CAVE_DEFAULTS'],
      ]} />
      <P><C>generateGem(recipe)</C> and the functions around it use no three.js and no DOM: they return typed arrays, so you can grow gems in a worker or on a server.</P>
    </>
  );
}

function Export() {
  return (
    <>
      <P>The playground uses these same functions. Each accepts a live <C>Gem</C> or a plain recipe.</P>
      <CodeBlock code={`import { toGLB, toOBJ, toSTL, toPNG, toCode, download } from 'procedural-gems/export';

const recipe = { species: 'emerald', shape: 'step', seed: 4 };

download(await toGLB(recipe), 'emerald.glb');           // PBR material: transmission, IOR, attenuation
download(toOBJ(recipe), 'emerald.obj', 'text/plain');   // welded vertices, flat normals
download(toSTL(recipe), 'emerald.stl');                 // closed shells, ready to slice
download(await toPNG({ ...recipe, width: 2048, height: 2048 }), 'emerald.png');   // transparent

console.log(toCode(recipe, 'three'));   // or 'dom', 'element', 'field'`} />
      <Table head={['Function', 'Returns', 'Notes']} rows={[
        ['toGLB(source, name?)', 'Promise<ArrayBuffer>', 'Loads GLTFExporter from three/addons on demand. The ray-traced shader cannot live in a glTF, so the file carries a physical material built from the species.'],
        ['toOBJ(source, name?)', 'string', 'Vertices and normals are deduplicated.'],
        ['toSTL(source)', 'ArrayBuffer', 'Binary STL. Every solid is a closed convex shell.'],
        ['toPNG(options)', 'Promise<Blob>', 'Off-screen render. Options: gem options plus width, height, background, fit, rotation.'],
        ['createSnapshotter()', '{ render, dispose }', 'One reusable off-screen context for many stills. The thumbnails on this site use it.'],
        ['toCode(options, target)', 'string', 'A paste-ready snippet for three.js, mountGem, the HTML element or floatGems.'],
      ]} />
    </>
  );
}

function Pipeline() {
  return (
    <>
      <P>Glass is expensive in a rasteriser because a ray that enters a mesh can leave anywhere. A convex solid removes the problem: the exit point of a ray inside it is the nearest plane in front of the ray, which is a short loop of dot products. So the whole renderer is one fragment shader, and each gem costs one opaque draw call.</P>
      <H2>1. Recipe to planes</H2>
      <P>Natural crystals follow a species' habit: a six-sided prism with a pyramidal tip for quartz, a cube for fluorite, an octahedron for diamond. Cuts are written from lapidary proportions: the round brilliant has a 34.5° crown, a 40.75° pavilion, a 56% table, and star and girdle facets placed so their tips meet exactly. Either way the result is a list of half-spaces <C>n · p ≤ d</C>.</P>
      <H2>2. Planes to mesh</H2>
      <P>Each plane starts as a large quad and is clipped by every other plane; what is left is that face. Planes that end up with no face are dropped. Faces are fan-triangulated with flat normals. The gem is then centred and scaled so its bounding sphere has the requested diameter.</P>
      <H2>3. Planes to texture</H2>
      <P>The same planes are packed into one RGBA32F texture, one row per solid, read with <C>texelFetch</C>. A cluster of forty crystals is forty rows and still one draw call; a per-vertex <C>gemId</C> tells the fragment which row is its own.</P>
      <Table head={['Texel', 'Contents']} rows={[
        ['0 to 1', 'Base point and length, growth axis and radius'],
        ['2 to 3', 'Absorption at the root and in the body, zoning mode, milkiness'],
        ['4 to 6', 'Plane count, seed, glow, striation, veil amount, reference length, index, dispersion, material kind, roughness'],
        ['7 to 9', 'Two veil planes, rooted flag'],
        ['10 and up', 'One plane per texel: normal and offset'],
      ]} />
      <H2>4. The fragment</H2>
      <CodeBlock lang="glsl" title="what each pixel does" code={`normal   = faceNormal, leaned toward the neighbouring face near an edge   // bevel highlight
ray      = refract(view, normal, 1 / ior)
repeat up to \`bounces\` times:
    hit  = nearest plane in front of the ray                               // exact, no marching
    if the ray can refract out through hit: stop
    ray  = reflect(ray, hit.normal)                                        // total internal reflection
colour   = environment(exit direction) * exp(-absorption * path length)   // Beer-Lambert
colour  += inclusions: milky root, fracture veils with thin-film colour, opal fire
result   = mix(colour, environment(reflect(view, normal)), fresnel) + specular`} />
      <P>With dispersion on <C>full</C>, the trace runs three times with slightly different indices and each run contributes one colour channel. On <C>fast</C>, one path is traced and only the final exit direction is split, which keeps most of the fire for a third of the cost.</P>
      <H2>The lighting rig</H2>
      <P>The environment is a function of direction: a gradient backdrop, an overhead softbox with hard edges, two strip lights, a rim, a dark flag for contrast and three pin lights. Hard edges matter: a soft light reflects as haze, a hard one as gloss. The pin lights are what dispersion splits into coloured sparks.</P>
      <H2>Limits</H2>
      <P>Stones do not see each other or the scene behind them: light that leaves a crystal goes straight to the environment. Solids are convex, so there are no concave carvings or cabochons. Both are the price of the single pass.</P>
      <Note>Opaque minerals (gold, pyrite, silver, copper, onyx, malachite) skip the trace and use a metal or banded-stone branch in the same shader, so a mixed cluster is still one program.</Note>
    </>
  );
}

function Performance() {
  return (
    <>
      <P>Cost is per pixel covered by a gem: roughly bounces × planes × colour channels. Three levers control it.</P>
      <Table head={['quality', 'Bounces', 'Dispersion', 'Use']} rows={Object.entries(QUALITY).map(([k, q]) => [k, String(q.bounces), q.dispersion, { low: 'Phones, many gems on screen, or tiny decorations.', medium: 'Default on touch devices in the DOM layer.', high: 'Default. Hero stones on desktop.' }[k as 'low']])} />
      <H2>What the DOM layer already does</H2>
      <P>Renders only when something changed. Pauses when the canvas is off-screen or the tab is hidden. Caps the pixel ratio at 2. Measures frame time and scales resolution down to 50% when frames run long, then back up. Picks <C>medium</C> on touch devices unless you set a quality.</P>
      <H2>Tips</H2>
      <P>Prefer <C>floatGems</C> over several <C>mountGem</C> calls: one context, one frame loop. Natural crystals have 10 to 20 planes and are several times cheaper per pixel than a 73-plane brilliant. Set <C>spin</C>, <C>float</C> and <C>shimmer</C> to 0 for a gem that renders once and then costs nothing until the page scrolls.</P>
      <H2>Bundle size</H2>
      <Table head={['Entry', 'Minified', 'Gzip']} rows={sizes.entries.map((e) => [e.name, formatBytes(e.min), formatBytes(e.gzip)])} />
      <P>CI fails when an entry outgrows its budget, so these numbers do not drift quietly.</P>
    </>
  );
}

function CaveDocs() {
  return (
    <>
      <P>The gems were extracted from a larger piece: a WebGPU crystal cave with a pool, caustics, light shafts, planar reflections and thousands of crystals. It ships as its own entry. It does not use three.js, and it needs WebGPU.</P>
      <CodeBlock code={`import { mountCave, CAVE_PRESETS } from 'procedural-gems/cave';

const cave = await mountCave('#stage', { preset: 'amethyst' });
if (!cave) showFallback();              // no WebGPU on this device

cave.set({ glow: 0.4, lightAz: 120 });  // applies on the next frame
cave.set({ clusters: 24, species: 'citrine' });   // regrows in a worker
cave.setPreset('naica');
cave.reseed();
const png = await cave.screenshot();
cave.dispose();`} />
      <H2>As a background</H2>
      <CodeBlock code={`await mountCave('#backdrop', { preset: 'aqua', interactive: false, quality: 'medium' });`} />
      <P>With <C>interactive: false</C> the canvas ignores the pointer, so the page above it stays clickable. The cave pauses off-screen, lowers its own render scale when frames run long, and stops orbiting under reduced motion.</P>
      <H2>Presets</H2>
      <P>{Object.keys(CAVE_PRESETS_STATIC).map((k, i, a) => <span key={k}><C>{k}</C>{i < a.length - 1 ? ', ' : ''}</span>)}.</P>
      <H2>Parameters</H2>
      <Table head={['Group', 'Keys']} rows={[
        ['Scene', 'seed, quality, orbit, animate, dynamic'],
        ['Chamber', 'radius, height, elong, roughness, wallScale, stalactites, floorRelief, boulders, rock, wetness'],
        ['Crystals', 'species, species2, mix, size, slender, sharp, irregular, absorb, hue, veils, milk, striation'],
        ['Formations', 'hero, clusters, spread, druse, ceiling, giants, scatter, maxCrystals'],
        ['Optics', 'ior, dispersion, bevel, irid, glow'],
        ['Water', 'pool, poolDepth, shoreH, waterTint, clarity, waveH, waveScale, flow, drips, caustics'],
        ['Light', 'lightAz, lightEl, lightInt, kelvin, beam, opening, shafts, ambient, fog'],
        ['Camera', 'fov, exposure, bloom, grade, saturation, contrast, vignette, chroma, grain, scale, fxaa'],
      ]} />
      <div className="mt-6 flex gap-2"><Button asChild><a href={href('/cave')}>Open the cave demo</a></Button></div>
    </>
  );
}
const CAVE_PRESETS_STATIC = { quartz: 1, amethyst: 1, naica: 1, fluorite: 1, aqua: 1, ember: 1, tourmaline: 1, diamond: 1, gold: 1, pyrite: 1, corundum: 1, malachite: 1, opal: 1 };

function Examples() {
  const [open, setOpen] = useState<string | null>(examples[0]?.id ?? null);
  return (
    <>
      <P>Small, complete projects. Each archive unpacks to a folder you can run as it is.</P>
      <div className="mt-6 flex flex-col gap-3">
        {examples.map((e) => (
          <article key={e.id} className="glass overflow-hidden rounded-xl">
            <div className="flex flex-wrap items-start justify-between gap-4 p-5">
              <div className="min-w-0 flex-1 basis-[320px]">
                <h3 className="text-[15px] font-semibold">{e.title}</h3>
                <p className="mt-1 max-w-[60ch] text-[13.5px] leading-relaxed text-muted">{e.description}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {e.stack.map((s) => <Badge key={s}>{s}</Badge>)}
                  <Badge tone="dim">{e.files.length} files · {formatBytes(e.bytes)}</Badge>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setOpen(open === e.id ? null : e.id)} aria-expanded={open === e.id}>{open === e.id ? 'Hide source' : 'View source'}</Button>
                <Button size="sm" asChild><a href={`${import.meta.env.BASE_URL}examples/${e.id}.zip`} download onClick={() => track('download_example')}><Download />Download</a></Button>
              </div>
            </div>
            {open === e.id ? (
              <div className="border-t border-line p-3">
                <CodeBlock title={e.entry} lang={e.lang as 'ts'} code={e.source.length > 6000 ? e.source.slice(0, 6000) + '\n// … continues in the download' : e.source} className="max-h-[460px] overflow-y-auto bg-black/30" />
                <CodeBlock lang="bash" code={`unzip ${e.id}.zip && cd ${e.id}\n${e.run.join('\n')}`} className="mt-2 bg-black/30" />
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </>
  );
}

function Changelog() {
  const [versions, setVersions] = useState<VersionItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { api.versions().then((v) => setVersions(v.versions)).catch(() => setFailed(true)); }, []);
  return (
    <>
      <P>Releases follow semantic versioning. Stable releases publish to the <C>latest</C> tag on npm, prereleases to <C>next</C>.</P>
      {versions && versions.length ? (
        <div className="mt-6 flex flex-col gap-3">
          {versions.map((v) => (
            <article key={v.version} className="glass rounded-xl p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-mono text-[15px] font-medium">{v.version}</h3>
                <Badge tone={v.channel === 'latest' ? 'solid' : 'default'}>{v.channel}</Badge>
                {v.status === 'deprecated' ? <Badge tone="dim">deprecated</Badge> : null}
                {v.gzipBytes ? <Badge tone="dim">{formatBytes(v.gzipBytes)} gzip</Badge> : null}
                {v.publishedAt ? <time className="ml-auto text-[12px] text-dim" dateTime={v.publishedAt}>{new Date(v.publishedAt).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' })}</time> : null}
              </div>
              {v.notes ? <div className="mt-3 text-[13.5px] leading-relaxed whitespace-pre-wrap text-muted">{v.notes}</div> : null}
            </article>
          ))}
        </div>
      ) : (
        <div className="glass mt-6 rounded-xl p-5">
          <div className="flex items-center gap-2"><h3 className="font-mono text-[15px] font-medium">{PACKAGE_VERSION}</h3><Badge>this build</Badge></div>
          <p className="mt-2 text-[13.5px] text-muted">{failed ? 'The release list could not be loaded, so this shows the version the site was built with.' : versions ? 'No releases have been published yet.' : 'Loading releases.'} The full history is on <a className="text-foreground underline underline-offset-4" href={`${REPO_URL}/releases`} target="_blank" rel="noreferrer">GitHub</a>.</p>
        </div>
      )}
    </>
  );
}

// ───────────────────────── page ─────────────────────────
const SECTIONS = [
  { group: 'Guide', id: 'start', title: 'Getting started', lead: 'Install the package and put a first gem on screen.', render: Start },
  { group: 'Guide', id: 'three', title: 'In a Three.js scene', lead: 'Gem, GemGeometry and GemMaterial in your own renderer.', render: Three },
  { group: 'Guide', id: 'page', title: 'On a web page', lead: 'mountGem, floatGems and the <procedural-gem> element.', render: Page },
  { group: 'Guide', id: 'morph', title: 'Scroll morphing', lead: 'Turn one stone into another as the page moves.', render: Morph },
  { group: 'Reference', id: 'api', title: 'API reference', lead: 'Every option, species, shape and export.', render: Api },
  { group: 'Reference', id: 'export', title: 'Export', lead: 'GLB, OBJ, STL, PNG and generated code.', render: Export },
  { group: 'Reference', id: 'pipeline', title: 'Rendering pipeline', lead: 'How a seed becomes a pixel.', render: Pipeline },
  { group: 'Reference', id: 'performance', title: 'Performance', lead: 'What it costs and how to spend less.', render: Performance },
  { group: 'More', id: 'cave', title: 'The crystal cave', lead: 'A whole WebGPU scene for demos and backgrounds.', render: CaveDocs },
  { group: 'More', id: 'examples', title: 'Examples', lead: 'Download a working project.', render: Examples },
  { group: 'More', id: 'changelog', title: 'Changelog', lead: 'What changed in each release.', render: Changelog },
];

export default function Docs({ section }: { section: string }) {
  const index = Math.max(0, SECTIONS.findIndex((s) => s.id === section));
  const current = SECTIONS[index], Body = current.render;
  const prev = SECTIONS[index - 1], next = SECTIONS[index + 1];
  useEffect(() => { window.scrollTo(0, 0); }, [current.id]);
  const groups = [...new Set(SECTIONS.map((s) => s.group))];
  return (
    <>
      <div className="mx-auto grid max-w-[1180px] gap-10 px-5 pt-28 pb-24 lg:grid-cols-[200px_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <nav className="flex gap-1 overflow-x-auto pb-2 lg:flex-col lg:gap-5 lg:overflow-visible lg:pb-0" aria-label="Documentation">
            {groups.map((g) => (
              <div key={g} className="flex gap-1 lg:flex-col lg:gap-0.5">
                <p className="eyebrow mb-1.5 hidden px-2.5 lg:block">{g}</p>
                {SECTIONS.filter((s) => s.group === g).map((s) => (
                  <a key={s.id} href={href(`/docs/${s.id}`)} aria-current={s.id === current.id ? 'page' : undefined}
                    className={cn('rounded-md px-2.5 py-1.5 text-[13px] whitespace-nowrap text-muted transition-colors hover:text-foreground', s.id === current.id && 'bg-fill text-foreground')}>{s.title}</a>
                ))}
              </div>
            ))}
          </nav>
        </aside>
        <main className="min-w-0">
          <p className="eyebrow">{current.group}</p>
          <h1 className="mt-3 text-[clamp(30px,4vw,44px)] leading-[1.05] font-semibold">{current.title}</h1>
          <p className="mt-3 text-[16px] text-muted">{current.lead}</p>
          <div className="hairline mt-8 mb-6" />
          <Body />
          <div className="mt-16 grid gap-3 sm:grid-cols-2">
            {prev ? <a href={href(`/docs/${prev.id}`)} className="glass rounded-xl p-4 transition-colors hover:border-line-strong"><span className="text-[12px] text-dim">Previous</span><span className="mt-0.5 block text-[14px] font-medium">{prev.title}</span></a> : <span />}
            {next ? <a href={href(`/docs/${next.id}`)} className="glass rounded-xl p-4 text-right transition-colors hover:border-line-strong"><span className="text-[12px] text-dim">Next</span><span className="mt-0.5 block text-[14px] font-medium">{next.title}</span></a> : null}
          </div>
        </main>
      </div>
      <Footer />
    </>
  );
}
