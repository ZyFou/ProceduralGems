import { ArrowRight, ArrowUpRight, Box, Cpu, Feather, Layers, MousePointer2, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SHAPES, SPECIES, SPECIES_KEYS, type GemOptions, type GemShape } from 'procedural-gems';
import { floatGems, type FieldGem, type GemField } from 'procedural-gems/dom';
import { Footer, InstallCommand, Reveal, SectionHead } from '@/components/bits';
import { CodeBlock, highlight } from '@/components/code';
import { GemThumb } from '@/components/GemThumb';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { encodeState, DEFAULT_STATE } from '@/lib/presets';
import { href } from '@/lib/router';
import sizes from '@/generated/size.json';
import { cn, formatBytes } from '@/lib/utils';

const MORPH: (GemOptions & { label: string; note: string })[] = [
  { species: 'quartz', shape: 'double', seed: 5, label: 'Quartz', note: 'A double-terminated point: six prism faces, two pyramids.' },
  { species: 'amethyst', shape: 'brilliant', seed: 7, label: 'Amethyst', note: 'Prism faces rotate into bezels; 57 new facets grow out of the edges.' },
  { species: 'emerald', shape: 'step', seed: 4, label: 'Emerald', note: 'The round girdle squares off into terraces. Colour blends in absorption space.' },
  { species: 'ruby', shape: 'oval', seed: 3, label: 'Ruby', note: 'Same topology as the brilliant, stretched: matched planes barely move.' },
  { species: 'diamond', shape: 'brilliant', seed: 1, environment: 'void', label: 'Diamond', note: 'Index 2.42 and strong dispersion: the same shader, different constants.' },
];

const THREE_CODE = `import { Gem } from 'procedural-gems';

const gem = new Gem({ species: 'amethyst', shape: 'brilliant', seed: 7 });
scene.add(gem);                       // it is a THREE.Mesh

gem.set({ species: 'emerald', hue: 12 });   // regrow, or just retint
gem.rotation.y += delta * 0.3;`;

const DOM_CODE = `import { mountGem, floatGems } from 'procedural-gems/dom';

// one gem in an element; it morphs as the element scrolls by
mountGem('#hero-gem', {
  stops: [
    { species: 'quartz', shape: 'double' },
    { species: 'amethyst', shape: 'brilliant' },
  ],
});

// many gems floating over the page, on a single canvas
floatGems({
  gems: [{ species: 'ruby', shape: 'oval', x: 0.9, y: 0.4, size: 96, parallax: 0.4 }],
});`;

const HTML_CODE = `<script type="module">
  import 'procedural-gems/element';
</script>

<procedural-gem species="diamond" shape="brilliant"></procedural-gem>

<procedural-gem stops="quartz crystal, emerald step, ruby oval"
                style="width: 320px; height: 320px"></procedural-gem>`;

const FEATURES = [
  { icon: Feather, title: 'Nothing to download', body: 'No models, no textures, no HDRI. Shapes come from plane equations and the lighting rig is a function in the shader.' },
  { icon: Sparkles, title: 'Real optics', body: 'Refraction, total internal reflection, dispersion and Beer-Lambert absorption, traced analytically inside each convex stone.' },
  { icon: Layers, title: 'One draw call', body: 'A whole cluster is one mesh, one opaque pass. No transmission buffer, no render targets, no sorting.' },
  { icon: MousePointer2, title: 'Made for pages', body: 'Transparent canvas, render on demand, paused off-screen, reduced-motion aware, resolution that adapts to the device.' },
  { icon: Cpu, title: 'Deterministic', body: 'A seed always grows the same gem. Generation takes about a millisecond and runs anywhere, including workers and Node.' },
  { icon: Box, title: 'It leaves with you', body: 'Export GLB with a physically based material, OBJ, STL for printing, a transparent PNG, or the three lines of code.' },
];

const PIPELINE = [
  { n: '01', title: 'Recipe', body: 'Species, shape and seed. A dozen numbers describe the whole gem.', code: "{ species: 'amethyst',\n  shape: 'brilliant',\n  seed: 7 }" },
  { n: '02', title: 'Planes', body: 'Every stone is a set of half-spaces: crystal habit or lapidary cut, written as plane equations.', code: 'n · p ≤ d\n73 planes for a\nround brilliant' },
  { n: '03', title: 'Mesh and data', body: 'Planes are clipped into faces for the rasteriser and packed into one float texture for the shader.', code: 'position, normal, gemId\n+ RGBA32F row per stone' },
  { n: '04', title: 'Trace', body: 'Each fragment refracts in, bounces by total internal reflection, and exits into the lighting rig.', code: 'enter → bounce × n\n→ exit → environment\n× e^(−σ · length)' },
];

function useField(build: (w: number) => FieldGem[]) {
  const field = useRef<GemField | null>(null);
  useEffect(() => {
    const f = floatGems({ gems: build(window.innerWidth), zIndex: 0 });
    field.current = f;
    if (import.meta.env.DEV) (window as unknown as { __field?: GemField | null }).__field = f;
    return () => { f?.dispose(); field.current = null; };
    // the field is created once per visit to the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return field;
}

export default function Home() {
  const morphRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [shape, setShape] = useState<GemShape>('crystal');

  const morphProgress = () => {
    const el = morphRef.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect(), span = r.height - window.innerHeight;
    return span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
  };

  useField((w) => {
    // below lg the hero is one column and the gem box is the full content width (viewport minus padding)
    const hero = w < 1024 ? Math.min(w - 40, 520) : Math.min(520, Math.max(260, w * 0.36));
    const gems: FieldGem[] = [
      // the hero stone: turns from rough crystal to cut gem over the first screen of scrolling
      { anchor: '#hero-gem', x: 0.5, y: 0.5, size: hero, spin: 0.22, scrollSpin: 0.25, stops: [{ species: 'amethyst', shape: 'double', seed: 5 }, { species: 'amethyst', shape: 'brilliant', seed: 7 }], progress: () => Math.min(1, window.scrollY / (window.innerHeight * 0.75)) },
      { anchor: '#morph-gem', x: 0.5, y: 0.5, size: Math.min(440, Math.max(240, w * 0.3)), spin: 0.18, scrollSpin: 1.2, stops: MORPH.map(({ label: _l, note: _n, ...o }) => o), progress: morphProgress },
    ];
    if (w >= 900) {
      gems.push(
        { species: 'emerald', shape: 'step', seed: 4, x: 0.045, y: 1.28, size: 84, parallax: 0.55, spin: 0.3 },
        { species: 'ruby', shape: 'oval', seed: 3, x: 0.955, y: 1.75, size: 72, parallax: 0.6, spin: -0.25 },
        { species: 'citrine', shape: 'double', seed: 9, x: 0.035, y: 3.9, size: 96, parallax: 0.7, spin: 0.2 },
        { species: 'sapphire', shape: 'princess', seed: 2, x: 0.96, y: 4.7, size: 78, parallax: 0.75, spin: -0.3 },
        { species: 'diamond', shape: 'brilliant', seed: 1, x: 0.05, y: 6.1, size: 88, parallax: 0.8, spin: 0.35 },
      );
    }
    return gems;
  });

  useEffect(() => {
    const on = () => setStep(Math.min(MORPH.length - 1, Math.round(morphProgress() * (MORPH.length - 1))));
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  const core = sizes.entries.find((e) => e.name === 'procedural-gems');

  return (
    <>
      <div className="grid-fade pointer-events-none fixed inset-0" aria-hidden />
      <main className="relative z-10">
        {/* ───────── hero ───────── */}
        <section className="mx-auto grid max-w-[1180px] items-center gap-4 px-5 pt-24 pb-2 lg:min-h-[100svh] lg:gap-6 lg:pt-28 lg:pb-16 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <p className="eyebrow">Three.js · WebGL2 · {core ? formatBytes(core.gzip) : '20 kB'} gzipped</p>
            <h1 className="mt-5 text-[clamp(40px,6.4vw,76px)] leading-[0.98] font-semibold">Gems, grown<br />in a shader.</h1>
            <p className="mt-6 max-w-[520px] text-[16px] leading-relaxed text-muted">
              Procedural crystals and cut stones, ray traced in a single pass. Drop them into a Three.js scene, or let them float over a page and change shape as it scrolls.
            </p>
            <div className="mt-8 flex flex-wrap gap-2.5">
              <Button size="lg" asChild><a href={href('/docs')}>Get started<ArrowRight /></a></Button>
              <Button size="lg" variant="outline" asChild><a href={href('/playground')}>Open the playground</a></Button>
            </div>
            <InstallCommand className="mt-8" />
            <dl className="mt-10 flex flex-wrap gap-x-9 gap-y-4">
              {[[String(SPECIES_KEYS.length), 'minerals'], [String(SHAPES.length), 'shapes'], ['0', 'assets to load'], ['1', 'draw call']].map(([v, k]) => (
                <div key={k}>
                  <dt className="sr-only">{k}</dt>
                  <dd className="font-mono text-[22px] tabular">{v}</dd>
                  <dd className="text-[12px] text-dim">{k}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div id="hero-gem" className="pointer-events-none mx-auto aspect-square w-full max-w-[520px]" aria-hidden />
        </section>

        {/* ───────── what it is ───────── */}
        <section className="mx-auto max-w-[1180px] px-5 py-14 lg:py-24">
          <SectionHead eyebrow="Why" title="A gemstone is geometry and one equation. So ship the equation.">
            Rendering convincing glass normally means a transmission pass, an environment map and a model for every stone. Here each gem is a list of planes, and one fragment shader traces light through them.
          </SectionHead>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:mt-12 lg:grid-cols-3">
            {FEATURES.map((f, i) => (
              <Reveal key={f.title} delay={i * 50}>
                <article className="glass h-full rounded-xl p-5">
                  <f.icon className="size-[18px] text-muted" strokeWidth={1.6} />
                  <h3 className="mt-4 text-[15px] font-semibold">{f.title}</h3>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{f.body}</p>
                </article>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ───────── usage ───────── */}
        <section className="mx-auto max-w-[1180px] px-5 py-14 lg:py-24">
          <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <SectionHead eyebrow="Usage" title="A mesh in your scene, or an element on your page.">
              The core is a <span className="text-foreground">THREE.Mesh</span> with its own geometry and material. The DOM layer wraps it in a transparent canvas that handles scrolling, visibility and resolution for you.
            </SectionHead>
            <Reveal className="min-w-0 [&_pre]:h-[404px]">
              <Tabs defaultValue="three">
                <TabsList>
                  <TabsTrigger value="three">Three.js</TabsTrigger>
                  <TabsTrigger value="dom">Page element</TabsTrigger>
                  <TabsTrigger value="html">HTML tag</TabsTrigger>
                </TabsList>
                <TabsContent value="three" className="mt-3"><CodeBlock code={THREE_CODE} title="scene.ts" event="copy_snippet" /></TabsContent>
                <TabsContent value="dom" className="mt-3"><CodeBlock code={DOM_CODE} title="main.ts" event="copy_snippet" /></TabsContent>
                <TabsContent value="html" className="mt-3"><CodeBlock code={HTML_CODE} lang="html" title="index.html" event="copy_snippet" /></TabsContent>
              </Tabs>
            </Reveal>
          </div>
        </section>

        {/* ───────── scroll morph ───────── */}
        <section ref={morphRef} className="relative" style={{ height: `${MORPH.length * 85}vh` }} aria-label="Scroll morphing demonstration">
          <div className="sticky top-0 mx-auto grid h-[100svh] max-w-[1180px] items-center gap-6 px-5 lg:grid-cols-2">
            <div id="morph-gem" className="pointer-events-none order-2 mx-auto aspect-square w-full max-w-[240px] lg:order-1 lg:max-w-[440px]" aria-hidden />
            <div className="order-1 lg:order-2">
              <p className="eyebrow">Scroll morphing</p>
              <h2 className="mt-3 text-[clamp(26px,3.6vw,40px)] leading-[1.08] font-semibold">Keep scrolling. It is the same mesh.</h2>
              <p className="mt-4 max-w-[480px] text-[15px] leading-relaxed text-muted">
                Any two stones can blend, because both are just planes. Faces pointing the same way are paired and rotate into place; the rest slide in from an edge. Geometry is rebuilt each frame in a quarter of a millisecond.
              </p>
              <ol className="mt-5 flex flex-col gap-1 lg:mt-8">
                {MORPH.map((m, i) => (
                  <li key={m.label} className={cn('flex gap-4 rounded-lg border border-transparent px-3 py-2.5 transition-colors duration-300', i === step && 'glass')}>
                    <span className={cn('font-mono text-[12px] tabular transition-colors', i === step ? 'text-foreground' : 'text-dim')}>0{i + 1}</span>
                    <div>
                      <p className={cn('text-[14px] font-medium transition-colors', i === step ? 'text-foreground' : 'text-dim')}>{m.label} <span className="font-normal text-dim">· {m.shape}</span></p>
                      <p className={cn('grid text-[13px] text-muted transition-[grid-template-rows,opacity] duration-300', i === step ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}><span className="overflow-hidden">{m.note}</span></p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* ───────── species ───────── */}
        <section className="mx-auto max-w-[1180px] px-5 py-14 lg:py-24">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <SectionHead eyebrow="Library" title={`${SPECIES_KEYS.length} minerals, ${SHAPES.length} shapes, any seed.`}>
              Clear stones, native metals, banded stones, three opals and labradorite. Each species sets the natural habit, colour zoning, refractive index and dispersion.
            </SectionHead>
            <div className="glass flex max-w-full gap-0.5 overflow-x-auto rounded-[10px] p-[3px]" role="tablist" aria-label="Shape">
              {SHAPES.map((s) => (
                <button key={s} type="button" role="tab" aria-selected={shape === s} onClick={() => setShape(s)}
                  className={cn('h-7 cursor-pointer rounded-[7px] px-2.5 text-[12.5px] font-medium whitespace-nowrap text-dim transition-colors hover:text-foreground', shape === s && 'bg-white/92 text-[#0a0a0b] hover:text-[#0a0a0b]')}>{s}</button>
              ))}
            </div>
          </div>
          <div className="mt-10 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {SPECIES_KEYS.map((k) => (
              <a key={k} href={href(`/playground?g=${encodeState({ ...DEFAULT_STATE, species: k, shape, seed: 3 })}`)} className="group glass relative block aspect-square overflow-hidden rounded-xl transition-colors hover:border-line-strong" title={`Open ${SPECIES[k].name} in the playground`}>
                <GemThumb species={k} shape={shape} seed={3} pixels={220} label={SPECIES[k].name} />
                <span className="absolute inset-x-0 bottom-0 flex items-center justify-between px-2.5 pb-2 text-[11.5px] text-muted">
                  <span className="truncate">{SPECIES[k].name}</span>
                  <ArrowUpRight className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
                </span>
              </a>
            ))}
          </div>
        </section>

        {/* ───────── pipeline ───────── */}
        <section className="mx-auto max-w-[1180px] px-5 py-14 lg:py-24">
          <SectionHead eyebrow="Rendering pipeline" title="Four steps from a seed to a pixel.">
            No path tracer and no screen-space tricks. A convex solid has a closed-form answer to "where does this ray leave?", and that is the whole renderer.
          </SectionHead>
          <div className="mt-8 grid gap-3 md:grid-cols-2 lg:mt-12 lg:grid-cols-4">
            {PIPELINE.map((p, i) => (
              <Reveal key={p.n} delay={i * 70}>
                <article className="glass flex h-full flex-col rounded-xl p-5">
                  <span className="font-mono text-[12px] text-dim">{p.n}</span>
                  <h3 className="mt-3 text-[15px] font-semibold">{p.title}</h3>
                  <p className="mt-1.5 flex-1 text-[13.5px] leading-relaxed text-muted">{p.body}</p>
                  <pre className="mt-4 rounded-lg border border-line bg-black/30 p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-zinc-300">{highlight(p.code, 'ts')}</pre>
                </article>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-6"><Button variant="link" asChild className="px-0"><a href={href('/docs/pipeline')}>Read how the shader works<ArrowRight /></a></Button></Reveal>
        </section>

        {/* ───────── cave ───────── */}
        <section className="mx-auto max-w-[1180px] px-5 py-14 lg:py-24">
          <CaveTeaser />
        </section>

        {/* ───────── closing ───────── */}
        <section className="mx-auto flex max-w-[1180px] flex-col items-center px-5 pt-6 pb-20 text-center lg:pt-16 lg:pb-28">
          <Reveal className="flex flex-col items-center">
            <h2 className="text-[clamp(28px,4.4vw,52px)] leading-[1.04] font-semibold">Put one on your page.</h2>
            <p className="mt-4 max-w-[460px] text-[15px] text-muted">Install the package, or design a stone in the playground and copy the code it writes for you.</p>
            <InstallCommand className="mt-8 text-left" />
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <Button asChild><a href={href('/docs')}>Read the docs</a></Button>
              <Button variant="outline" asChild><a href={href('/docs/examples')}>Download examples</a></Button>
            </div>
          </Reveal>
        </section>
      </main>
      <Footer />
    </>
  );
}

/** The cave mounts itself only once it scrolls into view, as a click-through backdrop. */
function CaveTeaser() {
  const ref = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<'idle' | 'on' | 'off'>('idle');
  useEffect(() => {
    const el = ref.current!;
    let handle: { dispose(): void } | null = null, cancelled = false;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      import('procedural-gems/cave').then(({ mountCave }) => mountCave(el, { preset: 'amethyst', interactive: false, quality: 'medium', glow: 0.35 })).then((h) => {
        if (cancelled) { h?.dispose(); return; }
        handle = h;
        setLive(h ? 'on' : 'off');
      }).catch(() => setLive('off'));
    }, { rootMargin: '200px' });
    io.observe(el);
    return () => { cancelled = true; io.disconnect(); handle?.dispose(); };
  }, []);
  return (
    <Reveal>
      <div className="glass relative isolate overflow-hidden rounded-2xl">
        <div ref={ref} className="absolute inset-0 -z-10" style={{ background: 'radial-gradient(120% 90% at 60% 20%, #1a1622 0%, #060607 62%)' }} aria-hidden />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/80 via-black/35 to-transparent" aria-hidden />
        <div className="flex min-h-[440px] max-w-[520px] flex-col justify-end p-7 sm:p-10">
          <p className="eyebrow">Also in the box{live === 'off' ? ' · needs WebGPU to run live' : ''}</p>
          <h2 className="mt-3 text-[clamp(26px,3.4vw,38px)] leading-[1.08] font-semibold">Need the whole cave?</h2>
          <p className="mt-4 text-[15px] leading-relaxed text-muted">
            The generator these gems came from ships as <code className="font-mono text-[13px] text-zinc-200">procedural-gems/cave</code>: a full chamber with a pool, caustics, light shafts and thousands of crystals, ready to sit behind a page.
          </p>
          <div className="mt-7 flex flex-wrap gap-2.5">
            <Button asChild><a href={href('/cave')}>Enter the cave<ArrowRight /></a></Button>
            <Button variant="outline" asChild><a href={href('/docs/cave')}>How to use it</a></Button>
          </div>
        </div>
      </div>
    </Reveal>
  );
}
