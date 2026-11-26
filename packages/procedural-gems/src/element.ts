// <procedural-gem>: the gem as a plain HTML element. Importing this module registers the tag.
//
//   <script type="module">import 'procedural-gems/element';</script>
//   <procedural-gem species="amethyst" shape="brilliant" seed="7"></procedural-gem>
//   <procedural-gem stops="quartz crystal, amethyst brilliant, emerald step"></procedural-gem>
import { SHAPES, type GemShape } from './build';
import { mountGem, type GemMount, type MountOptions, type ProgressSource } from './dom';
import { ENVIRONMENT_NAMES, type EnvironmentName } from './environments';
import type { GemOptions } from './gem';
import { SPECIES_KEYS, type SpeciesKey } from './species';

// numeric options; the attribute is the same name in kebab-case (playHue → play-hue)
const NUMBERS = ['seed', 'size', 'slender', 'sharp', 'irregular', 'count', 'spread', 'hue', 'density', 'fire', 'glow', 'bevel', 'veils', 'milk', 'striation', 'iridescence', 'roughness', 'relief', 'grain', 'patina', 'pattern', 'contrast', 'lines', 'cracks', 'inclusions', 'play', 'playHue', 'playSpread', 'depth', 'envIntensity', 'scrollSpin', 'spin', 'float', 'tilt', 'shimmer', 'fit'] as const;
const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
const ATTRIBUTES = ['species', 'shape', 'color', 'environment', 'quality', 'stops', 'progress', 'matrix', ...NUMBERS.map(kebab)];

/**
 * Read one stop from shorthand such as `"amethyst brilliant seed=7 hue=20 #8844ff"`.
 * Order does not matter: words are recognised as a species, a shape, a colour or a `key=value` pair.
 */
export function parseStop(text: string): GemOptions {
  const o: Record<string, unknown> = {};
  for (const word of text.trim().split(/[\s:]+/).filter(Boolean)) {
    const eq = word.indexOf('=');
    if (eq > 0) {
      const k = word.slice(0, eq), v = word.slice(eq + 1), n = Number(v);
      o[k] = v !== '' && Number.isFinite(n) ? n : v;
    } else if (word[0] === '#') o.color = word;
    else if ((SPECIES_KEYS as string[]).includes(word)) o.species = word as SpeciesKey;
    else if ((SHAPES as readonly string[]).includes(word)) o.shape = word as GemShape;
    else if ((ENVIRONMENT_NAMES as string[]).includes(word)) o.environment = word as EnvironmentName;
  }
  return o as GemOptions;
}

/** Read the `stops` attribute: a JSON array, or comma-separated shorthand stops. */
export function parseStops(text: string): GemOptions[] {
  const t = text.trim();
  if (t[0] === '[') return JSON.parse(t) as GemOptions[];
  return t.split(',').map(parseStop).filter((s) => Object.keys(s).length > 0);
}

function readOptions(el: HTMLElement): MountOptions {
  const o: Record<string, unknown> = {};
  const get = (k: string) => el.getAttribute(k);
  for (const k of ['species', 'shape', 'color', 'environment', 'quality'] as const) { const v = get(k); if (v) o[k] = v; }
  for (const k of NUMBERS) { const v = get(kebab(k)); if (v !== null && v !== '' && Number.isFinite(Number(v))) o[k] = Number(v); }
  const mx = get('matrix'); if (mx !== null) o.matrix = mx !== 'false';
  const st = get('stops'); if (st) o.stops = parseStops(st);
  const pr = get('progress'); if (pr === 'page' || pr === 'element' || pr === 'none') o.progress = pr as ProgressSource;
  return o as MountOptions;
}

/** Register the custom element. Called for you on import; call it again only to use another tag name. */
export function defineGemElement(tag = 'procedural-gem'): void {
  if (typeof customElements === 'undefined' || customElements.get(tag)) return;

  class ProceduralGemElement extends HTMLElement {
    static observedAttributes = ATTRIBUTES;
    private mount: GemMount | null = null;
    private host: HTMLElement | null = null;

    connectedCallback(): void {
      if (!this.shadowRoot) {
        const root = this.attachShadow({ mode: 'open' });
        root.innerHTML = '<style>:host{display:inline-block;width:240px;height:240px;contain:layout paint}:host([hidden]){display:none}div{width:100%;height:100%}</style><div part="stage"></div>';
      }
      this.host = this.shadowRoot!.querySelector('div');
      if (!this.mount && this.host) this.mount = mountGem(this.host, readOptions(this));
      this.toggleAttribute('unsupported', !this.mount);
    }

    disconnectedCallback(): void {
      this.mount?.dispose();
      this.mount = null;
    }

    attributeChangedCallback(): void {
      this.mount?.set(readOptions(this));
    }

    /** The underlying mount, for `setProgress`, `gem`, and so on. Null before connection or without WebGL2. */
    get stage(): GemMount | null { return this.mount; }
  }

  customElements.define(tag, ProceduralGemElement);
}

defineGemElement();
