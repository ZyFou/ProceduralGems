import { Aperture, Box, Dices, Download, Gem as GemIcon, Link2, Lightbulb, RotateCcw, Shapes } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ENVIRONMENT_NAMES, SHAPES, SPECIES, type GemShape, type SpeciesKey } from 'procedural-gems';
import { download, toCode, toJSON, toPNG, type CodeTarget } from 'procedural-gems/export';
import { MatrixSpinner } from '@/components/bits';
import { CodeBlock } from '@/components/code';
import { Button } from '@/components/ui/button';
import { Select, Slider, Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { track } from '@/lib/api';
import { afterPaint, buildMesh } from '@/lib/exporter';
import { DEFAULT_STATE, PRESETS, decodeState, encodeState, speciesOptions, toOptions, type PlaygroundState } from '@/lib/presets';
import { cn, formatNumber } from '@/lib/utils';
import { Viewer, type ViewerStats } from '@/lib/viewer';

const SHAPE_LABEL: Record<GemShape, string> = {
  crystal: 'Crystal', double: 'Double point', cluster: 'Cluster', burst: 'Burst', brilliant: 'Round brilliant', oval: 'Oval brilliant', step: 'Emerald cut', princess: 'Princess', rose: 'Rose cut', shard: 'Shard',
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

// The third tab changes with the kind of mineral: what matters for a clear stone means nothing for gold.
const MATERIAL = [
  { title: 'Optics', note: 'A clear stone is ray traced as a convex solid: refraction, internal reflection, dispersion. None of these rebuild the mesh.' },
  { title: 'Metal', note: 'A native metal is its surface: how rough, how hammered, how tarnished. Colour comes from the reflectance.' },
  { title: 'Banded stone', note: 'Layers or shells warped by noise, under a soft polish.' },
  { title: 'Opal', note: 'Patches of ordered silica, each a different colour that changes with the viewing angle, at three depths under a polished dome.' },
  { title: 'Labradorite', note: 'One sheen below the surface, brightest when its twinning planes mirror the light, crossed by hairlines, cracks and dull inclusions.' },
];

function Field({ label, value, hint, children, row }: { label: string; value?: string; hint?: string; children: ReactNode; row?: boolean }) {
  return (
    <div className={cn('flex min-w-0 gap-2', row ? 'items-center justify-between gap-3' : 'flex-col')}>
      <div className="flex min-w-0 items-baseline justify-between gap-2">
        <div className="min-w-0">
          <span className="text-[13px] font-medium">{label}</span>
          {hint ? <p className="mt-px text-[11.5px] text-dim">{hint}</p> : null}
        </div>
        {value !== undefined ? <output className="font-mono text-xs text-muted tabular">{value}</output> : null}
      </div>
      {children}
    </div>
  );
}

export default function Playground() {
  const stageRef = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const [state, setState] = useState<PlaygroundState>(() => decodeState(new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('g')));
  const [stats, setStats] = useState<ViewerStats | null>(null);
  const [supported, setSupported] = useState(true);
  const [target, setTarget] = useState<CodeTarget>('three');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const patch = (p: Partial<PlaygroundState>) => setState((s) => ({ ...s, ...p }));

  useEffect(() => {
    try {
      const v = new Viewer(stageRef.current!, toOptions(state));
      v.onStats = setStats;
      viewer.current = v;
      if (import.meta.env.DEV) (window as unknown as { __viewer?: Viewer }).__viewer = v;
      return () => { v.dispose(); viewer.current = null; };
    } catch {
      setSupported(false);
    }
    // the viewer is created once; later changes go through `set`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const last = useRef(state);
  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    const prev = last.current, changed: Record<string, unknown> = {};
    const next = toOptions(state) as Record<string, unknown>, before = toOptions(prev) as Record<string, unknown>;
    for (const k of new Set([...Object.keys(next), ...Object.keys(before)])) if (next[k] !== before[k]) changed[k] = next[k];
    // clearing the custom colour means going back to the species: rebuild from the full option set
    try {
      if (prev.color && !state.color) v.replace(next);
      else if (Object.keys(changed).length) v.set(changed);
    } catch (e) {
      setNote(e instanceof Error ? e.message.replace('procedural-gems: ', '') : 'That combination could not be built.');
    }
    v.spin = state.spin; v.shimmer = state.shimmer;
    v.invalidate();
    last.current = state;
  }, [state]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(''), 3200);
    return () => clearTimeout(t);
  }, [note]);

  const options = useMemo(() => toOptions(state, true), [state]);
  const code = useMemo(() => toCode(options, target), [options, target]);
  const fileBase = `${state.species}-${state.shape}-${state.seed}`;
  const natural = ['crystal', 'double', 'cluster', 'burst'].includes(state.shape);
  const mineral = SPECIES[state.species as SpeciesKey], mat = mineral.mat;
  const grouped = state.shape === 'cluster' || state.shape === 'burst';

  const reseed = () => patch({ seed: 1 + Math.floor(Math.random() * 9998) });
  const share = async () => {
    const url = `${location.origin}${location.pathname}#/playground?g=${encodeState(state)}`;
    try { await navigator.clipboard.writeText(url); setNote('Link copied'); track('playground_share'); } catch { setNote('Could not reach the clipboard'); }
  };
  const save = async (kind: 'glb' | 'obj' | 'stl' | 'png' | 'json') => {
    setBusy(kind);
    try {
      const full = toOptions(state);
      if (kind === 'glb') download(await buildMesh('glb', full, fileBase), `${fileBase}.glb`, 'model/gltf-binary');
      else if (kind === 'obj') download(await buildMesh('obj', full, fileBase), `${fileBase}.obj`, 'text/plain');
      else if (kind === 'stl') download(await buildMesh('stl', full, fileBase), `${fileBase}.stl`, 'model/stl');
      else if (kind === 'json') download(toJSON(options), `${fileBase}.json`, 'application/json');
      else {
        // the still needs WebGL on this thread: let the loader paint before the render blocks it
        await afterPaint();
        download(await toPNG({ ...full, width: 2048, height: 2048 }), `${fileBase}.png`);
      }
      track(`export_${kind}`);
      setNote(`Saved ${fileBase}.${kind}`);
    } catch {
      setNote('The file could not be created');
    }
    setBusy('');
  };

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, [role="combobox"], [role="listbox"]')) return;
      if (e.key === 'r' || e.key === 'R') reseed();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const range = (k: keyof PlaygroundState, label: string, min: number, max: number, step: number, unit = '', hint?: string) => {
    const v = state[k] as number, d = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
    return (
      <Field key={k} label={label} value={v.toFixed(d) + unit} hint={hint}>
        <Slider aria-label={label} min={min} max={max} step={step} value={[v]} onValueChange={([x]) => patch({ [k]: x } as Partial<PlaygroundState>)} />
      </Field>
    );
  };

  return (
    <main className="fixed inset-0 overflow-hidden">
      <div className="absolute inset-0" style={{ background: 'radial-gradient(120% 90% at 42% 30%, #15151a 0%, #060607 62%)' }} />
      <div className="grid-fade absolute inset-0" aria-hidden />
      <div ref={stageRef} className="absolute inset-0 md:right-[348px]" />

      {!supported ? (
        <div className="glass-solid absolute top-1/2 left-1/2 w-[min(440px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2 rounded-xl p-5">
          <h2 className="text-[15px] font-semibold">This browser has no WebGL2</h2>
          <p className="mt-2 text-[13px] text-muted">The gem shader needs WebGL2, which this browser or device does not provide. Any current version of Chrome, Edge, Firefox or Safari on a device with a GPU will run it.</p>
        </div>
      ) : null}

      <aside className="glass float-shadow absolute right-2 bottom-2 left-2 flex max-h-[48%] flex-col overflow-hidden rounded-xl md:top-[76px] md:right-4 md:bottom-4 md:left-auto md:max-h-none md:w-[332px]" aria-label="Gem settings">
        <Tabs defaultValue="gem" className="flex min-h-0 flex-1 flex-col">
          <div className="border-b border-line p-2">
            <TabsList className="grid w-full grid-cols-5">
              {[['gem', GemIcon, 'Gem'], ['form', Shapes, 'Form'], ['optics', Aperture, 'Material'], ['light', Lightbulb, 'Light'], ['export', Download, 'Export']].map(([id, Icon, name]) => {
                const I = Icon as typeof GemIcon;
                return <TabsTrigger key={id as string} value={id as string} title={name as string} aria-label={name as string} className="px-0"><I /></TabsTrigger>;
              })}
            </TabsList>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <TabsContent value="gem" className="flex flex-col gap-3.5 p-4">
              <Head title="Gem" note="Pick a starting point, then change the mineral, the shape or the seed." />
              <div className="grid grid-cols-2 gap-1.5">
                {PRESETS.map((p) => {
                  const on = Object.entries(p.state).every(([k, v]) => state[k as keyof PlaygroundState] === v);
                  return (
                    <button key={p.id} type="button" aria-pressed={on} onClick={() => setState({ ...DEFAULT_STATE, spin: state.spin, shimmer: state.shimmer, quality: state.quality, ...p.state })}
                      className={cn('flex min-w-0 cursor-pointer flex-col items-start rounded-md border border-line bg-fill px-2.5 py-2 text-left transition-colors hover:bg-fill-strong', on && 'border-white/75 bg-fill-strong')}>
                      <span className="w-full truncate text-[13px] font-medium">{p.name}</span>
                      <span className="text-[11.5px] text-dim">{p.sub ?? SHAPE_LABEL[p.state.shape ?? 'crystal']}</span>
                    </button>
                  );
                })}
              </div>
              <Field label="Species" row><Select aria-label="Species" className="w-[168px]" value={state.species} onValueChange={(v) => patch({ species: v as PlaygroundState['species'] })} options={speciesOptions} /></Field>
              <Field label="Shape" row><Select aria-label="Shape" className="w-[168px]" value={state.shape} onValueChange={(v) => patch({ shape: v as GemShape })} options={SHAPES.map((s) => ({ value: s, label: SHAPE_LABEL[s] }))} /></Field>
              <Field label="Seed" row>
                <div className="flex w-[168px] gap-1">
                  <input aria-label="Seed" inputMode="numeric" value={state.seed} onChange={(e) => { const n = parseInt(e.target.value.replace(/\D/g, ''), 10); patch({ seed: Number.isFinite(n) ? n % 1000000 : 1 }); }}
                    className="h-8 min-w-0 flex-1 rounded-md border border-line bg-fill px-2.5 font-mono text-[12.5px]" />
                  <Button variant="outline" size="icon" onClick={reseed} aria-label="New random seed" title="New random seed (R)"><Dices /></Button>
                </div>
              </Field>
            </TabsContent>

            <TabsContent value="form" className="flex flex-col gap-3.5 p-4">
              <Head title="Form" note={natural ? 'Natural growth: the species decides the faces, these bend the proportions.' : 'A lapidary cut: proportions are fixed, irregularity makes it look hand-cut.'} />
              {range('irregular', 'Irregularity', 0, 2.5, 0.05, '×')}
              {natural ? range('slender', 'Slenderness', 0.5, 2.5, 0.05, '×') : null}
              {natural ? range('sharp', 'Tip sharpness', 0.6, 2, 0.05, '×') : null}
              {grouped ? range('count', 'Large crystals', 0, 24, 1, '', '0 lets the seed decide') : null}
              {state.shape === 'cluster' ? range('spread', 'Spread', 5, 75, 1, '°') : null}
              {state.shape === 'cluster' ? <Field label="Host rock" hint="Grow the cluster on a piece of matrix" row><Switch aria-label="Host rock" checked={state.matrix} onCheckedChange={(matrix) => patch({ matrix })} /></Field> : null}
              <Field label="Custom colour" hint="Replaces the species' body colour" row>
                <div className="flex items-center gap-2">
                  {state.color ? <input type="color" aria-label="Body colour" value={state.color} onChange={(e) => patch({ color: e.target.value })} className="h-7 w-9 cursor-pointer rounded border border-line bg-transparent" /> : null}
                  <Switch aria-label="Custom colour" checked={!!state.color} onCheckedChange={(on) => patch({ color: on ? '#4fd1c5' : '' })} />
                </div>
              </Field>
            </TabsContent>

            <TabsContent value="optics" className="flex flex-col gap-3.5 p-4">
              <Head title={MATERIAL[mat].title} note={MATERIAL[mat].note} />
              {mat === 0 ? (
                <>
                  {range('density', 'Colour density', 0, 4, 0.05, '×')}
                  {range('hue', 'Hue shift', -180, 180, 1, '°')}
                  {range('fire', 'Dispersion', 0, 4, 0.05, '×')}
                  {range('iorOffset', 'Refractive index offset', -0.4, 1, 0.01)}
                  {range('bevel', 'Edge highlights', 0, 3, 0.05, '×')}
                  {range('milk', 'Milky inclusions', 0, 3, 0.05, '×')}
                  {range('veils', 'Fracture veils', 0, 3, 0.05, '×')}
                  {range('striation', 'Growth striations', 0, 3, 0.05, '×')}
                  {range('iridescence', 'Iridescence', 0, 2, 0.05)}
                  {range('glow', 'Luminescence', 0, 2, 0.02)}
                </>
              ) : null}
              {mat === 1 ? (
                <>
                  {range('roughness', 'Roughness', 0.2, 4, 0.05, '×', 'Low is mirror-polished, high is satin')}
                  {range('relief', 'Hammering', 0, 3, 0.05, '×', 'Depth of dents and pits')}
                  {range('grain', 'Grain scale', 0.3, 4, 0.05, '×', 'Higher is finer')}
                  {range('patina', 'Patina', 0, 4, 0.05, '×', 'Tarnish gathering in patches')}
                  {range('striation', 'Growth striations', 0, 3, 0.05, '×')}
                  {range('bevel', 'Edge highlights', 0, 3, 0.05, '×')}
                  {range('hue', 'Hue shift', -180, 180, 1, '°')}
                </>
              ) : null}
              {mat === 2 ? (
                <>
                  {range('pattern', 'Band count', 0.2, 4, 0.05, '×')}
                  {range('contrast', 'Band sharpness', 0.2, 4, 0.05, '×')}
                  {range('grain', 'Warp scale', 0.3, 4, 0.05, '×', 'How tightly the bands wander')}
                  {range('relief', 'Surface relief', 0, 3, 0.05, '×')}
                  {range('roughness', 'Roughness', 0.2, 4, 0.05, '×')}
                  {range('bevel', 'Edge highlights', 0, 3, 0.05, '×')}
                  {range('hue', 'Hue shift', -180, 180, 1, '°')}
                </>
              ) : null}
              {mat === 3 ? (
                <>
                  {range('play', 'Play of colour', 0, 3, 0.05, '×')}
                  {range('playHue', 'Colour shift', -0.5, 0.6, 0.01, '', 'Toward violet or toward red')}
                  {range('playSpread', 'Colour range', 0, 3, 0.05, '×', '0 is a single hue')}
                  {range('pattern', 'Patch count', 0.3, 4, 0.05, '×', 'Broad flash to pinfire')}
                  {range('contrast', 'Patch contrast', 0.3, 4, 0.05, '×')}
                  {range('lines', 'Grain inside patches', 0, 3, 0.05, '×')}
                  {range('depth', 'Depth', 0, 4, 0.05, '×', 'How far under the surface the colour sits')}
                  {mineral.band > 0 ? range('inclusions', 'Host rock', 0, 2.2, 0.05, '×') : null}
                  {range('roughness', 'Roughness', 0.2, 6, 0.05, '×')}
                  {range('hue', 'Body hue', -180, 180, 1, '°')}
                </>
              ) : null}
              {mat === 4 ? (
                <>
                  {range('play', 'Sheen', 0, 3, 0.05, '×')}
                  {range('playHue', 'Colour shift', -0.2, 0.7, 0.01, '', 'Blue at 0, green near 0.3, gold near 0.5')}
                  {range('playSpread', 'Colour range', 0, 4, 0.05, '×')}
                  {range('pattern', 'Zone count', 0.3, 4, 0.05, '×')}
                  {range('lines', 'Twinning lines', 0, 2.5, 0.05, '×')}
                  {range('cracks', 'Cracks', 0, 2.5, 0.05, '×')}
                  {range('inclusions', 'Dark inclusions', 0, 2.2, 0.05, '×')}
                  {range('depth', 'Depth', 0, 4, 0.05, '×')}
                  {range('roughness', 'Roughness', 0.2, 6, 0.05, '×')}
                  {range('hue', 'Body hue', -180, 180, 1, '°')}
                </>
              ) : null}
            </TabsContent>

            <TabsContent value="light" className="flex flex-col gap-3.5 p-4">
              <Head title="Light" note="The lighting rig is evaluated in the shader. There is no environment image to download." />
              <Field label="Environment" row><Select aria-label="Environment" className="w-[168px]" value={state.environment as string} onValueChange={(v) => patch({ environment: v as PlaygroundState['environment'] })} options={ENVIRONMENT_NAMES.map((e) => ({ value: e, label: cap(e) }))} /></Field>
              {range('envIntensity', 'Intensity', 0.2, 3, 0.02, '×')}
              <Field label="Quality" hint="Bounces and how dispersion is traced" row><Select aria-label="Quality" className="w-[168px]" value={state.quality} onValueChange={(v) => patch({ quality: v as PlaygroundState['quality'] })} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }]} /></Field>
              {range('shimmer', 'Light rotation', 0, 1, 0.01, ' rad/s')}
              {range('spin', 'Auto spin', 0, 1.5, 0.01, ' rad/s')}
            </TabsContent>

            <TabsContent value="export" className="flex flex-col gap-3.5 p-4">
              <Head title="Export" note="Copy the code that rebuilds this gem, or take the mesh with you." />
              <TabsList className="grid w-full grid-cols-4">
                {(['three', 'dom', 'element', 'field'] as CodeTarget[]).map((t) => (
                  <button key={t} type="button" onClick={() => setTarget(t)} aria-pressed={target === t}
                    className={cn('h-7 cursor-pointer rounded-[7px] text-[12px] font-medium text-dim transition-colors hover:text-foreground', target === t && 'bg-white/92 text-[#0a0a0b] hover:text-[#0a0a0b]')}>
                    {{ three: 'Three.js', dom: 'Mount', element: 'HTML', field: 'Floating' }[t]}
                  </button>
                ))}
              </TabsList>
              <CodeBlock code={code} lang={target === 'element' ? 'html' : 'ts'} event="playground_copy_code" className="bg-black/30" />
              <div className="grid grid-cols-2 gap-1.5">
                {([['glb', 'GLB', 'PBR material'], ['obj', 'OBJ', 'Welded mesh'], ['stl', 'STL', '3D printing'], ['png', 'PNG', '2048 px, transparent'], ['json', 'JSON', 'Recipe']] as const).map(([k, name, sub]) => (
                  <button key={k} type="button" disabled={!!busy} aria-busy={busy === k} onClick={() => save(k)}
                    className={cn('flex cursor-pointer flex-col items-start rounded-md border border-line bg-fill px-2.5 py-2 text-left transition-colors hover:bg-fill-strong disabled:cursor-default',
                      busy && busy !== k && 'opacity-40', busy === k && 'border-white/40 bg-fill-strong')}>
                    <span className="flex items-center gap-1.5 text-[13px] font-medium">
                      {busy === k ? <MatrixSpinner size={14} /> : <Box className="size-3.5 text-dim" />}{busy === k ? `Building ${name}` : name}
                    </span>
                    <span className="text-[11.5px] text-dim">{sub}</span>
                  </button>
                ))}
                <button type="button" onClick={share} className="flex cursor-pointer flex-col items-start rounded-md border border-line bg-fill px-2.5 py-2 text-left transition-colors hover:bg-fill-strong">
                  <span className="flex items-center gap-1.5 text-[13px] font-medium"><Link2 className="size-3.5 text-dim" />Link</span>
                  <span className="text-[11.5px] text-dim">Share this gem</span>
                </button>
              </div>
            </TabsContent>
          </div>
        </Tabs>
      </aside>

      <div className="glass float-shadow absolute bottom-4 left-4 hidden overflow-hidden rounded-xl md:flex" aria-label="Render statistics">
        {[
          ['FPS', stats ? String(stats.fps) : '–'],
          ['Render', stats ? `${stats.width}×${stats.height}` : '–'],
          ['Solids', stats ? formatNumber(stats.solids) : '–'],
          ['Planes', stats ? formatNumber(stats.planes) : '–'],
          ['Triangles', stats ? formatNumber(stats.triangles) : '–'],
          ['Build', stats ? `${stats.buildMs.toFixed(1)} ms` : '–'],
        ].map(([k, v]) => (
          <div key={k} className="flex flex-col gap-px border-r border-line px-3.5 py-2 last:border-r-0">
            <span className="text-[10.5px] tracking-[0.06em] text-dim uppercase">{k}</span>
            <span className="font-mono text-[13px] tabular">{v}</span>
          </div>
        ))}
      </div>

      <div className="absolute top-[76px] left-4 hidden gap-1 md:flex">
        <Button variant="outline" size="sm" className="glass float-shadow" onClick={() => viewer.current?.resetView()}><RotateCcw />Reset view</Button>
      </div>

      <p className="pointer-events-none absolute bottom-6 left-1/2 hidden -translate-x-[calc(50%+174px)] gap-3.5 text-[11.5px] whitespace-nowrap text-white/50 xl:flex">
        <span>Drag to turn</span><span>Scroll to zoom</span>
        <span><kbd className="mr-1 rounded border border-line-strong px-1.5 py-px font-mono text-[10.5px] text-white/75">R</kbd>reseed</span>
      </p>

      {note ? <div role="status" className="glass float-shadow absolute top-[76px] left-1/2 -translate-x-1/2 rounded-full px-3.5 py-2 text-[13px] md:-translate-x-[calc(50%+174px)]">{note}</div> : null}
    </main>
  );
}

function Head({ title, note }: { title: string; note: string }) {
  return (
    <div className="-mt-0.5 mb-0.5">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="mt-0.5 text-xs text-muted">{note}</p>
    </div>
  );
}
