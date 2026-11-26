# procedural-gems

Procedural, ray-traced gems and crystals for Three.js scenes and for the web page itself.

[![procedural-gems: an amethyst crystal rendered next to the landing page headline](https://raw.githubusercontent.com/ZyFou/ProceduralGems/main/docs/images/hero.jpg)](https://gems.zyfod.dev)

| [Playground](https://gems.zyfod.dev/#/playground) | [26 minerals, 10 shapes](https://gems.zyfod.dev) | [Crystal cave](https://gems.zyfod.dev/#/cave) |
| --- | --- | --- |
| [![The playground with a ruby oval brilliant and its controls](https://raw.githubusercontent.com/ZyFou/ProceduralGems/main/docs/images/playground.jpg)](https://gems.zyfod.dev/#/playground) | [![A grid of the 26 minerals grown as crystals](https://raw.githubusercontent.com/ZyFou/ProceduralGems/main/docs/images/library.jpg)](https://gems.zyfod.dev) | [![A quartz cluster in the procedural crystal cave](https://raw.githubusercontent.com/ZyFou/ProceduralGems/main/docs/images/cave.jpg)](https://gems.zyfod.dev/#/cave) |

Live site, docs and playground: **[gems.zyfod.dev](https://gems.zyfod.dev)**

- **Nothing to download.** No models, textures or HDRIs: shapes come from plane equations, lighting from a function in the shader.
- **Real optics.** Refraction, total internal reflection, dispersion and Beer-Lambert absorption, traced analytically inside each convex stone.
- **One draw call.** A whole cluster is one opaque mesh. No transmission pass, no render targets.
- **Made for pages.** Transparent canvases that render on demand, pause off-screen, respect reduced motion and adapt their resolution.
- **Scroll morphing.** Any single stone can turn into any other, face by face.
- **More than glass.** Hammered native metals, banded stones, three opals and labradorite, on polished cabochons and freeforms, each with its own surface and pattern controls.
- 26 minerals, 10 shapes, deterministic from a seed. About 17 kB gzipped.

```sh
npm install procedural-gems three
```

`three` (0.160 or newer) is a peer dependency. The shader needs WebGL2.

## In a Three.js scene

```js
import { Gem } from 'procedural-gems';

const gem = new Gem({ species: 'amethyst', shape: 'brilliant', seed: 7 });
scene.add(gem);                             // a THREE.Mesh

gem.set({ hue: 20, glow: 0.3 });            // look: uniforms only
gem.set({ species: 'emerald', shape: 'step' }); // shape: regrows in about 1 ms
```

Set `renderer.toneMapping` (ACES works well): gems output HDR.

## On a page

```js
import { mountGem, floatGems } from 'procedural-gems/dom';

// one gem in an element; it morphs as the element scrolls through the viewport
mountGem('#hero-gem', {
  stops: [
    { species: 'quartz', shape: 'double' },
    { species: 'amethyst', shape: 'brilliant' },
  ],
});

// many gems on one fixed, click-through canvas
floatGems({
  gems: [
    { anchor: '#slot', x: 0.5, y: 0.5, size: 320, species: 'ruby', shape: 'oval' },
    { x: 0.93, y: 1.3, size: 80, parallax: 0.5, species: 'citrine', shape: 'double' },
  ],
});
```

Both return `null` when WebGL2 is unavailable, so a CSS fallback can stay in place.

## As an HTML element

```html
<script type="module">import 'procedural-gems/element';</script>

<procedural-gem species="diamond" shape="brilliant" environment="void"></procedural-gem>
<procedural-gem stops="quartz double, emerald step, ruby oval"></procedural-gem>
```

## Options

Shape options regrow the mesh; look options only move uniforms. Every API takes the same flat object.

| Shape | | Look | |
| --- | --- | --- | --- |
| `species` | `quartz`, `amethyst`, `diamond`, `emerald`, `ruby`, `sapphire`, `opal`, `blackOpal`, `labradorite`, `gold` and 16 more | `quality` | `low`, `medium`, `high` |
| `shape` | `crystal`, `double`, `cluster`, `burst`, `brilliant`, `oval`, `step`, `princess`, `rose`, `shard` | `environment` | `studio`, `void`, `paper`, `daylight`, `ember`, `glacier`, or your own values |
| `seed` | same seed, same gem | `envMap` | your own cube or equirect map |
| `size` | bounding diameter | `density`, `hue`, `fire` | colour density, hue shift, dispersion |
| `slender`, `sharp`, `irregular` | proportions | `bevel`, `veils`, `milk`, `striation` | surface and inclusions |
| `count`, `spread`, `matrix` | clusters | `iridescence`, `glow` | thin-film colour, luminescence |
| | | `roughness`, `relief`, `grain`, `patina` | surface of metals and stones |
| | | `pattern`, `contrast`, `lines`, `cracks`, `inclusions` | bands, opal patches, labradorite structure |
| | | `play`, `playHue`, `playSpread`, `depth` | play of colour in opal and labradorite |
| `color`, `ior`, `dispersion` | override the species | `envIntensity`, `envRotation` | lighting |

Page elements add `stops`, `progress`, `spin`, `float`, `tilt`, `scrollSpin`, `shimmer`, `pose`.

## Entry points

| Import | Contents |
| --- | --- |
| `procedural-gems` | `Gem`, `GemGeometry`, `GemMaterial`, `createPhysicalMaterial`, species and environment tables, the generator (`generateGem`, `buildSolids`, plane builders) |
| `procedural-gems/dom` | `mountGem`, `floatGems`, `isSupported` |
| `procedural-gems/element` | registers `<procedural-gem>` |
| `procedural-gems/export` | `toGLB`, `toOBJ`, `toSTL`, `toPNG`, `createSnapshotter`, `toCode` |
| `procedural-gems/cave` | `mountCave`: a full WebGPU crystal cave with water, for demos and backgrounds (no three.js) |

The generator (`generateGem` and friends) uses neither three.js nor the DOM, so it runs in workers and in Node.

## Good to know

- Gems refract their environment (the built-in rig or `envMap`), not the scene behind them. That is what keeps them to a single pass. When a stone must show the scene through itself, pair `GemGeometry` with `createPhysicalMaterial(recipe)`.
- `GemMaterial` is a GLSL `ShaderMaterial` for `WebGLRenderer`. With `WebGPURenderer`, use `createPhysicalMaterial`.
- Browsers allow only a handful of WebGL contexts per page: use one `floatGems` field rather than many `mountGem` calls.

## License

MIT
