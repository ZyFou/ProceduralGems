import { LogOut, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card, Dialog, DialogContent, Input, Select, Textarea } from '@/components/ui/controls';
import { API_URL, ApiError, api, type Stats, type VersionItem } from '@/lib/api';
import { cn, formatBytes, formatNumber } from '@/lib/utils';

type Session = 'checking' | 'out' | 'in' | 'offline';

export default function Admin() {
  const [session, setSession] = useState<Session>('checking');
  const check = useCallback(() => {
    api.session().then((s) => setSession(s.authenticated ? 'in' : 'out')).catch((e: ApiError) => setSession(e.status === 0 ? 'offline' : 'out'));
  }, []);
  useEffect(check, [check]);

  return (
    <main className="mx-auto min-h-screen max-w-[1180px] px-5 pt-28 pb-24">
      {session === 'checking' ? <p className="text-muted">Checking session.</p> : null}
      {session === 'offline' ? (
        <Card className="mx-auto mt-16 max-w-[460px] p-6">
          <h1 className="text-[17px] font-semibold">The API is not reachable</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">The dashboard talks to <code className="font-mono text-[12.5px] text-zinc-200">{API_URL}</code>. Start it with <code className="font-mono text-[12.5px] text-zinc-200">npm run dev:api</code>, then try again.</p>
          <Button className="mt-5" onClick={() => { setSession('checking'); check(); }}>Try again</Button>
        </Card>
      ) : null}
      {session === 'out' ? <Login onDone={() => setSession('in')} /> : null}
      {session === 'in' ? <Dashboard onSignOut={() => api.logout().finally(() => setSession('out'))} onExpired={() => setSession('out')} /> : null}
    </main>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await api.login(password); onDone(); }
    catch (err) { setError(err instanceof ApiError && err.status === 429 ? 'Too many attempts. Wait a minute and try again.' : err instanceof ApiError && err.status === 0 ? 'The API is not reachable.' : 'That password is not correct.'); }
    setBusy(false);
  };
  return (
    <Card className="mx-auto mt-16 max-w-[380px] p-6">
      <h1 className="text-[17px] font-semibold">Admin</h1>
      <p className="mt-1 text-[13.5px] text-muted">Sign in to manage releases and view usage.</p>
      <form onSubmit={submit} className="mt-5 flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">Password
          <Input type="password" autoComplete="current-password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!error} aria-describedby={error ? 'login-error' : undefined} />
        </label>
        {error ? <p id="login-error" role="alert" className="text-[13px] text-zinc-200">{error}</p> : null}
        <Button type="submit" disabled={busy || !password}>{busy ? 'Signing in' : 'Sign in'}</Button>
      </form>
    </Card>
  );
}

// ───────────────────────── dashboard ─────────────────────────
function Dashboard({ onSignOut, onExpired }: { onSignOut: () => void; onExpired: () => void }) {
  const [days, setDays] = useState(30);
  const [stats, setStats] = useState<Stats | null>(null);
  const [versions, setVersions] = useState<VersionItem[]>([]);
  const [note, setNote] = useState('');
  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) onExpired();
    else setNote(e instanceof Error ? e.message : 'Something went wrong.');
  }, [onExpired]);
  const loadVersions = useCallback(() => api.adminVersions().then((v) => setVersions(v.versions)).catch(fail), [fail]);
  useEffect(() => { api.stats(days).then(setStats).catch(fail); }, [days, fail]);
  useEffect(() => { loadVersions(); }, [loadVersions]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(''), 4000); return () => clearTimeout(t); }, [note]);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Admin</p>
          <h1 className="mt-2 text-[30px] leading-tight font-semibold">Releases and usage</h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="glass flex gap-0.5 rounded-[10px] p-[3px]" role="group" aria-label="Range">
            {[7, 30, 90, 365].map((d) => (
              <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}
                className={cn('h-7 cursor-pointer rounded-[7px] px-2.5 font-mono text-[12px] text-dim transition-colors hover:text-foreground', days === d && 'bg-white/92 text-[#0a0a0b] hover:text-[#0a0a0b]')}>{d === 365 ? '1y' : `${d}d`}</button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={onSignOut}><LogOut />Sign out</Button>
        </div>
      </div>

      <section className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Totals">
        <Tile label="Page views" value={stats?.totals.views} previous={stats?.previous.views} />
        <Tile label="Visitors" value={stats?.totals.visitors} previous={stats?.previous.visitors} hint="Distinct per day, summed" />
        <Tile label="Events" value={stats?.totals.events} previous={stats?.previous.events} hint="Copies, exports, downloads" />
        <Tile label="npm downloads" value={stats?.npm?.lastMonth} hint={stats ? (stats.npm ? `${formatNumber(stats.npm.lastWeek)} this week · ${formatNumber(stats.npm.lastDay)} yesterday` : 'Not on npm yet, or npm is unreachable') : undefined} />
      </section>

      <section className="mt-3 grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <Card className="p-5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[14px] font-semibold">Traffic</h2>
            <div className="flex gap-4 text-[12px] text-dim"><span className="flex items-center gap-1.5"><i className="inline-block h-0.5 w-3 bg-zinc-100" />Views</span><span className="flex items-center gap-1.5"><i className="inline-block h-0.5 w-3 bg-zinc-500" />Visitors</span></div>
          </div>
          <Chart series={stats?.series ?? []} />
        </Card>
        <Card className="p-5">
          <h2 className="text-[14px] font-semibold">Events</h2>
          <Bars rows={(stats?.events ?? []).map((e) => [e.name, e.count])} empty="No events in this range." />
        </Card>
      </section>

      <section className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card className="p-5"><h2 className="text-[14px] font-semibold">Top pages</h2><Bars rows={(stats?.topPaths ?? []).map((p) => [p.path, p.views])} empty="No page views yet." /></Card>
        <Card className="p-5"><h2 className="text-[14px] font-semibold">Referrers</h2><Bars rows={(stats?.topReferrers ?? []).map((p) => [p.host, p.views])} empty="No external referrers yet." /></Card>
        <Card className="p-5"><h2 className="text-[14px] font-semibold">Site version seen</h2><Bars rows={(stats?.siteVersions ?? []).map((p) => [p.version, p.views])} empty="No data yet." /></Card>
      </section>

      <Versions versions={versions} reload={loadVersions} fail={fail} say={setNote} />

      <p className="mt-10 max-w-[70ch] text-[12.5px] leading-relaxed text-dim">Usage data holds no cookies, no identifiers and no IP addresses: visitors are counted with a keyed hash that changes every day, and browsers that send Do Not Track or Global Privacy Control are not recorded at all.</p>
      {note ? <div role="status" className="glass-solid fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-[13px]">{note}</div> : null}
    </>
  );
}

function Tile({ label, value, previous, hint }: { label: string; value?: number; previous?: number; hint?: string }) {
  const delta = value !== undefined && previous ? Math.round(((value - previous) / previous) * 100) : null;
  return (
    <Card className="p-5">
      <p className="text-[12px] text-dim">{label}</p>
      <p className="mt-2 flex items-baseline gap-2">
        <span className="font-mono text-[28px] leading-none tabular">{value === undefined ? '–' : formatNumber(value)}</span>
        {delta !== null ? <span className="font-mono text-[12px] text-muted tabular" title="Compared with the previous period">{delta > 0 ? '+' : ''}{delta}%</span> : null}
      </p>
      {hint ? <p className="mt-2 text-[12px] text-dim">{hint}</p> : null}
    </Card>
  );
}

function Chart({ series }: { series: Stats['series'] }) {
  const W = 640, H = 200, pad = 6;
  const { views, visitors, max, area } = useMemo(() => {
    const m = Math.max(1, ...series.map((s) => s.views));
    const pt = (v: number, i: number) => `${(pad + (i / Math.max(1, series.length - 1)) * (W - pad * 2)).toFixed(1)},${(H - pad - (v / m) * (H - pad * 2)).toFixed(1)}`;
    const line = (k: 'views' | 'visitors') => series.map((s, i) => pt(s[k], i)).join(' ');
    return { views: line('views'), visitors: line('visitors'), max: m, area: series.length ? `${pad},${H - pad} ${line('views')} ${W - pad},${H - pad}` : '' };
  }, [series]);
  if (!series.length) return <div className="grid h-[200px] place-items-center text-[13px] text-dim">Loading.</div>;
  const total = series.reduce((n, s) => n + s.views, 0);
  return (
    <figure className="mt-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[200px] w-full" preserveAspectRatio="none" role="img" aria-label={`Page views per day, ${total} in total, peak ${max}`}>
        {[0.25, 0.5, 0.75].map((y) => <line key={y} x1="0" x2={W} y1={H * y} y2={H * y} stroke="rgba(255,255,255,0.06)" vectorEffect="non-scaling-stroke" />)}
        <polygon points={area} fill="rgba(255,255,255,0.05)" />
        <polyline points={visitors} fill="none" stroke="#71717a" strokeWidth="1.25" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        <polyline points={views} fill="none" stroke="#f4f4f5" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      <figcaption className="mt-2 flex justify-between font-mono text-[11px] text-dim tabular"><span>{series[0].day}</span><span>peak {formatNumber(max)}</span><span>{series[series.length - 1].day}</span></figcaption>
    </figure>
  );
}

function Bars({ rows, empty }: { rows: [string, number][]; empty: string }) {
  if (!rows.length) return <p className="mt-4 text-[13px] text-dim">{empty}</p>;
  const max = Math.max(...rows.map((r) => r[1]));
  return (
    <ul className="mt-4 flex flex-col gap-1.5">
      {rows.slice(0, 8).map(([name, n]) => (
        <li key={name} className="relative flex items-center justify-between gap-3 overflow-hidden rounded-md px-2.5 py-1.5 text-[13px]">
          <span className="absolute inset-y-0 left-0 rounded-md bg-fill" style={{ width: `${(n / max) * 100}%` }} aria-hidden />
          <span className="relative truncate font-mono text-[12.5px] text-zinc-200">{name}</span>
          <span className="relative font-mono text-[12.5px] text-muted tabular">{formatNumber(n)}</span>
        </li>
      ))}
    </ul>
  );
}

// ───────────────────────── versions ─────────────────────────
const STATUS: VersionItem['status'][] = ['draft', 'published', 'deprecated', 'yanked'];

function Versions({ versions, reload, fail, say }: { versions: VersionItem[]; reload: () => void; fail: (e: unknown) => void; say: (m: string) => void }) {
  const [editing, setEditing] = useState<VersionItem | 'new' | null>(null);
  const [syncing, setSyncing] = useState(false);
  const sync = async () => {
    setSyncing(true);
    try {
      const r = await api.syncVersions();
      say(r.unreachable ? 'npm could not be reached, or the package is not published yet.' : `Synced with npm: ${r.added.length} added, ${r.updated.length} updated.`);
      reload();
    } catch (e) { fail(e); }
    setSyncing(false);
  };
  const patch = (v: VersionItem, p: Partial<VersionItem>) => api.patchVersion(v.version, p).then(reload).catch(fail);
  const remove = (v: VersionItem) => { if (window.confirm(`Delete the draft ${v.version}? This cannot be undone.`)) api.deleteVersion(v.version).then(() => { say(`Deleted ${v.version}`); reload(); }).catch(fail); };

  return (
    <section className="mt-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-semibold">Versions</h2>
          <p className="mt-1 max-w-[60ch] text-[13.5px] text-muted">What the site's changelog and version badge show. The release workflow registers each published version; edit notes here, or deprecate and yank.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={sync} disabled={syncing}><RefreshCw className={cn(syncing && 'animate-spin')} />Sync from npm</Button>
          <Button size="sm" onClick={() => setEditing('new')}><Plus />New version</Button>
        </div>
      </div>
      <Card className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
          <thead><tr>{['Version', 'Channel', 'Status', 'Size (gzip)', 'Published', 'Notes', ''].map((h) => <th key={h} className="border-b border-line px-4 py-2.5 text-[11px] font-medium tracking-[0.06em] text-dim uppercase">{h}</th>)}</tr></thead>
          <tbody>
            {versions.length === 0 ? <tr><td colSpan={7} className="px-4 py-8 text-center text-dim">No versions yet. Create one, or sync once the package is on npm.</td></tr> : null}
            {versions.map((v) => (
              <tr key={v.version} className="border-b border-line last:border-b-0">
                <td className="px-4 py-2.5 font-mono text-[13px] whitespace-nowrap">{v.version}{v.gitSha ? <span className="ml-2 text-dim">{v.gitSha.slice(0, 7)}</span> : null}</td>
                <td className="px-4 py-2"><Select aria-label={`Channel for ${v.version}`} className="w-[92px]" value={v.channel} onValueChange={(channel) => patch(v, { channel: channel as VersionItem['channel'] })} options={[{ value: 'latest', label: 'latest' }, { value: 'next', label: 'next' }]} /></td>
                <td className="px-4 py-2"><Select aria-label={`Status for ${v.version}`} className="w-[124px]" value={v.status} onValueChange={(status) => patch(v, { status: status as VersionItem['status'] })} options={STATUS.map((s) => ({ value: s, label: s }))} /></td>
                <td className="px-4 py-2.5 font-mono text-[12.5px] text-muted tabular">{v.gzipBytes ? formatBytes(v.gzipBytes) : '–'}</td>
                <td className="px-4 py-2.5 text-[12.5px] whitespace-nowrap text-muted">{v.publishedAt ? new Date(v.publishedAt).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' }) : '–'}</td>
                <td className="max-w-[220px] truncate px-4 py-2.5 text-muted">{v.notes ? v.notes.split('\n')[0] : <span className="text-dim">No notes</span>}</td>
                <td className="px-4 py-2 text-right whitespace-nowrap">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(v)}>Edit</Button>
                  {v.status === 'draft' ? <Button variant="ghost" size="icon" onClick={() => remove(v)} aria-label={`Delete draft ${v.version}`}><Trash2 /></Button> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Dialog open={editing !== null} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        {editing !== null ? <VersionForm item={editing === 'new' ? null : editing} onDone={(m) => { setEditing(null); say(m); reload(); }} fail={fail} /> : null}
      </Dialog>
    </section>
  );
}

function Labelled({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="flex flex-col gap-1.5 text-[13px] font-medium">{label}{children}{hint ? <span className="text-[12px] font-normal text-dim">{hint}</span> : null}</label>;
}

function VersionForm({ item, onDone, fail }: { item: VersionItem | null; onDone: (message: string) => void; fail: (e: unknown) => void }) {
  const [version, setVersion] = useState(item?.version ?? '');
  const [notes, setNotes] = useState(item?.notes ?? '');
  const [status, setStatus] = useState<VersionItem['status']>(item?.status ?? 'draft');
  const [gzip, setGzip] = useState(item?.gzipBytes ? String(item.gzipBytes) : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    const gzipBytes = gzip.trim() ? Number(gzip) : null;
    try {
      if (item) await api.patchVersion(item.version, { notes, status, gzipBytes });
      else await api.saveVersion({ version: version.trim().replace(/^v/, ''), notes, status, gzipBytes });
      onDone(item ? `Saved ${item.version}` : `Created ${version}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) setError(err.message);
      else fail(err);
    }
    setBusy(false);
  };
  return (
    <DialogContent title={item ? `Edit ${item.version}` : 'New version'} description={item ? 'Changes show on the public changelog straight away.' : 'Drafts stay private until you set them to published.'}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {!item ? <Labelled label="Version" hint="Semantic version, for example 0.2.0 or 1.0.0-beta.1. Prereleases go to the next channel."><Input required value={version} onChange={(e) => setVersion(e.target.value)} placeholder="0.2.0" className="font-mono" autoFocus /></Labelled> : null}
        <div className="grid grid-cols-2 gap-3">
          <Labelled label="Status"><Select aria-label="Status" value={status} onValueChange={(s) => setStatus(s as VersionItem['status'])} options={STATUS.map((s) => ({ value: s, label: s }))} /></Labelled>
          <Labelled label="Gzip size in bytes"><Input inputMode="numeric" pattern="[0-9]*" value={gzip} onChange={(e) => setGzip(e.target.value)} placeholder="17100" className="font-mono" /></Labelled>
        </div>
        <Labelled label="Release notes" hint="Plain text. Shown on the changelog page."><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={7} placeholder={'- Added the rose cut\n- Fixed dispersion on low quality'} /></Labelled>
        {error ? <p role="alert" className="text-[13px] text-zinc-200">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="submit" disabled={busy || (!item && !version.trim())}>{busy ? 'Saving' : item ? 'Save changes' : 'Create version'}</Button>
        </div>
      </form>
    </DialogContent>
  );
}

