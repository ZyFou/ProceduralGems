// Development contact sheet: judge the shader at a glance.
//   #/sheet?s=quartz,ruby                 every shape for a few species
//   #/sheet?m=species&shape=brilliant     every species in one shape
//   #/sheet?m=turn&s=labradorite,opal     a few species, each seen from several angles
import { SHAPES, SPECIES_KEYS, type GemOptions, type SpeciesKey } from 'procedural-gems';
import { GemThumb } from '@/components/GemThumb';

const YAWS = [-1.0, -0.35, 0.3, 0.95, 2.4];

export default function Sheet() {
  const q = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
  const species = (q.get('s')?.split(',') ?? ['quartz', 'amethyst', 'diamond', 'emerald']) as SpeciesKey[];
  const mode = q.get('m');
  const px = Number(q.get('px') ?? 200);
  const seed = Number(q.get('seed') ?? 3);
  const base: GemOptions = { environment: (q.get('e') ?? 'studio') as never, seed };
  // any other numeric parameter is passed straight through as a look option, e.g. &playHue=0.3
  for (const [k, v] of q) if (!['s', 'm', 'px', 'seed', 'e', 'shape'].includes(k) && Number.isFinite(Number(v))) (base as Record<string, unknown>)[k] = Number(v);
  const shape = (q.get('shape') ?? 'crystal') as never;
  const cell = (key: string, label: string, options: GemOptions, rotation?: [number, number, number]) => (
    <div key={key} style={{ width: px, height: px }} className="relative shrink-0">
      <GemThumb {...base} {...options} pixels={px} rotation={rotation} fit={0.86} />
      <span className="absolute bottom-0 left-1 font-mono text-[10px] text-dim">{label}</span>
    </div>
  );
  if (mode === 'species') return <main className="flex flex-wrap gap-1 p-2 pt-20 [&_canvas]:!opacity-100 [&_canvas]:!transition-none">{SPECIES_KEYS.map((s) => cell(s, s, { species: s, shape }))}</main>;
  if (mode === 'turn') {
    return (
      <main className="p-2 pt-20 [&_canvas]:!opacity-100 [&_canvas]:!transition-none">
        {species.map((s) => <div key={s} className="flex gap-1">{YAWS.map((yaw) => cell(s + yaw, `${s} ${yaw}`, { species: s, shape }, [0.25, yaw, 0.06]))}</div>)}
      </main>
    );
  }
  return (
    <main className="p-2 pt-20 [&_canvas]:!opacity-100 [&_canvas]:!transition-none">
      {species.map((s) => <div key={s} className="flex gap-1">{SHAPES.map((sh) => cell(s + sh, sh, { species: s, shape: sh }))}</div>)}
    </main>
  );
}
