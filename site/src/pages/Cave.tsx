import { Camera, Dices, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CAVE_PRESETS, isCaveSupported, mountCave, type CaveHandle, type CaveQuality, type CaveStats } from 'procedural-gems/cave';
import { download } from 'procedural-gems/export';
import { MatrixSpinner } from '@/components/bits';
import { CodeBlock } from '@/components/code';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger, Select, Slider, Switch } from '@/components/ui/controls';
import { track } from '@/lib/api';
import { formatNumber } from '@/lib/utils';

const SNIPPET = `import { mountCave } from 'procedural-gems/cave';

// a living backdrop: no pointer input, slow orbit, sized by its container
const cave = await mountCave('#backdrop', {
  preset: 'PRESET',
  interactive: false,
  quality: 'medium',
});

// null when the browser has no WebGPU: keep a still image underneath
cave?.set({ glow: 0.4, fog: 0.02 });`;

export default function Cave() {
  const stage = useRef<HTMLDivElement>(null);
  const cave = useRef<CaveHandle | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'unsupported'>(isCaveSupported() ? 'loading' : 'unsupported');
  const [busy, setBusy] = useState(true);
  const [stats, setStats] = useState<CaveStats | null>(null);
  const [preset, setPreset] = useState(() => { const h = window.location.hash.split('/')[2]; return h && CAVE_PRESETS[h] ? h : 'quartz'; });
  const [quality, setQuality] = useState<CaveQuality>('high');
  const [orbit, setOrbit] = useState(true);
  const [glow, setGlow] = useState(0);
  const [seed, setSeed] = useState(0);
  const [note, setNote] = useState('');

  useEffect(() => {
    let alive = true, handle: CaveHandle | null = null;
    mountCave(stage.current!, { preset, quality, onBusy: (b) => alive && setBusy(b), onStats: (s) => alive && setStats(s), onError: (m) => alive && setNote(m) }).then((h) => {
      if (!alive) { h?.dispose(); return; }
      handle = cave.current = h;
      setState(h ? 'ready' : 'unsupported');
      if (h) { setSeed(h.params.seed); setGlow(h.params.glow); }
    });
    return () => { alive = false; handle?.dispose(); cave.current = null; };
    // mounted once; later changes go through the handle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(''), 3600);
    return () => clearTimeout(t);
  }, [note]);

  const pick = (id: string) => {
    setPreset(id);
    cave.current?.setPreset(id);
    if (cave.current) { setSeed(cave.current.params.seed); setGlow(cave.current.params.glow); }
    track('cave_preset');
  };
  const reseed = () => { cave.current?.reseed(); if (cave.current) setSeed(cave.current.params.seed); };
  const shot = async () => {
    try {
      const blob = await cave.current!.screenshot();
      download(blob, `crystal-cave-${preset}-${seed}.png`);
      setNote('Screenshot saved');
      track('cave_screenshot');
    } catch { setNote('The screenshot could not be saved'); }
  };

  return (
    <main className="fixed inset-0 overflow-hidden bg-background">
      <div ref={stage} className="absolute inset-0" style={{ background: 'radial-gradient(120% 90% at 60% 20%, #17150f 0%, #060607 60%)' }} />

      {state === 'unsupported' ? (
        <div className="glass-solid absolute top-1/2 left-1/2 w-[min(460px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2 rounded-xl p-5">
          <h1 className="text-[15px] font-semibold">This browser has no WebGPU</h1>
          <p className="mt-2 text-[13px] text-muted">The cave is rendered with WebGPU, which this browser or device does not provide. Open the page in a current version of Chrome, Edge or Safari on a device with a GPU. The gems themselves only need WebGL2 and work everywhere.</p>
        </div>
      ) : null}

      {state === 'ready' ? (
        <>
          <aside className="glass float-shadow absolute right-2 bottom-2 left-2 flex flex-col gap-3.5 rounded-xl p-4 md:top-[76px] md:right-4 md:bottom-auto md:left-auto md:w-[300px]" aria-label="Cave settings">
            <div>
              <h1 className="text-[15px] font-semibold">Crystal cave</h1>
              <p className="mt-0.5 text-xs text-muted">A whole chamber grown from one seed: rock, pool, caustics and thousands of ray-traced crystals. Drag to orbit.</p>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] font-medium">Cave</span>
              <Select aria-label="Cave" className="w-[168px]" value={preset} onValueChange={pick} options={Object.entries(CAVE_PRESETS).map(([value, p]) => ({ value, label: p.name }))} />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] font-medium">Quality</span>
              <Select aria-label="Quality" className="w-[168px]" value={quality} onValueChange={(q) => { setQuality(q as CaveQuality); cave.current?.set({ quality: q as CaveQuality }); }}
                options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }, { value: 'ultra', label: 'Ultra' }]} />
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between"><span className="text-[13px] font-medium">Luminescence</span><output className="font-mono text-xs text-muted tabular">{glow.toFixed(2)}</output></div>
              <Slider aria-label="Luminescence" min={0} max={2} step={0.02} value={[glow]} onValueChange={([g]) => { setGlow(g); cave.current?.set({ glow: g }); }} />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] font-medium">Auto orbit</span>
              <Switch aria-label="Auto orbit" checked={orbit} onCheckedChange={(o) => { setOrbit(o); cave.current?.set({ orbit: o }); }} />
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <Button variant="outline" size="sm" onClick={reseed} disabled={busy} title="Grow a different cave"><Dices />Reseed</Button>
              <Button variant="outline" size="sm" onClick={() => cave.current?.resetCamera()}><RotateCcw />View</Button>
              <Button variant="outline" size="sm" onClick={shot}><Camera />PNG</Button>
            </div>
            <Dialog>
              <DialogTrigger asChild><Button variant="ghost" size="sm" className="justify-start px-0 hover:bg-transparent">Use it as a background</Button></DialogTrigger>
              <DialogContent title="The cave as a backdrop" description="One call mounts the cave in any element. It pauses off-screen and lowers its own resolution when frames run long.">
                <CodeBlock code={SNIPPET.replace('PRESET', preset)} event="cave_copy_code" />
              </DialogContent>
            </Dialog>
          </aside>

          <div className="glass float-shadow absolute bottom-4 left-4 hidden overflow-hidden rounded-xl md:flex" aria-label="Render statistics">
            {[['FPS', stats ? String(stats.fps) : '–'], ['Render', stats ? `${stats.width}×${stats.height}` : '–'], ['Crystals', stats ? formatNumber(stats.crystals) : '–'], ['Triangles', stats ? `${Math.round(stats.triangles / 1000)}k` : '–'], ['Seed', String(seed)]].map(([k, v]) => (
              <div key={k} className="flex flex-col gap-px border-r border-line px-3.5 py-2 last:border-r-0">
                <span className="text-[10.5px] tracking-[0.06em] text-dim uppercase">{k}</span>
                <span className="font-mono text-[13px] tabular">{v}</span>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {state !== 'unsupported' && (busy || state === 'loading') ? (
        <div role="status" className="glass float-shadow absolute top-[76px] left-1/2 flex -translate-x-1/2 items-center gap-2.5 rounded-full py-2 pr-3.5 pl-3 text-[13px]">
          <MatrixSpinner size={18} />{state === 'loading' ? 'Growing crystals' : `Growing ${CAVE_PRESETS[preset].name}`}
        </div>
      ) : null}
      {note ? <div role="status" className="glass float-shadow absolute bottom-20 left-1/2 max-w-[calc(100%-32px)] -translate-x-1/2 rounded-full px-3.5 py-2 text-center text-[13px]">{note}</div> : null}
    </main>
  );
}
