// Thin client for the procedural-gems API. Everything degrades quietly when the API is not running:
// the site is fully usable as static files.
export const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:6072/api/v1').replace(/\/$/, '');
export const REPO_URL = import.meta.env.VITE_REPO_URL ?? 'https://github.com/ZyFou/ProceduralGems';
export const PACKAGE_VERSION: string = __GEMS_VERSION__;
export const SITE_VERSION: string = __SITE_VERSION__;

export interface VersionItem {
  version: string;
  channel: 'latest' | 'next';
  status: 'draft' | 'published' | 'deprecated' | 'yanked';
  notes: string;
  gitSha: string | null;
  sizeBytes: number | null;
  gzipBytes: number | null;
  publishedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface VersionList { latest: string | null; next: string | null; versions: VersionItem[] }

export interface Stats {
  days: number;
  since: string;
  totals: { views: number; visitors: number; events: number };
  previous: { views: number; visitors: number; events: number };
  series: { day: string; views: number; visitors: number; events: number }[];
  topPaths: { path: string; views: number }[];
  topReferrers: { host: string; views: number }[];
  events: { name: string; count: number }[];
  siteVersions: { version: string; views: number }[];
  npm: { package: string; lastDay: number; lastWeek: number; lastMonth: number; series: { day: string; downloads: number }[] } | null;
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      credentials: 'include',
      ...init,
      headers: init.body ? { 'Content-Type': 'application/json', ...init.headers } : init.headers,
    });
  } catch {
    throw new ApiError(0, 'UNREACHABLE', 'The API is not reachable.');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body?.error?.code ?? 'REQUEST_ERROR', body?.error?.message ?? `Request failed (${res.status}).`);
  return body as T;
}

const json = (method: string, data?: unknown): RequestInit => ({ method, body: data === undefined ? undefined : JSON.stringify(data) });

export const api = {
  versions: () => request<VersionList>('/versions'),
  session: () => request<{ authenticated: boolean; expiresAt?: string }>('/admin/session'),
  login: (password: string) => request<{ ok: true; expiresAt: string }>('/admin/login', json('POST', { password })),
  logout: () => request<{ ok: true }>('/admin/logout', { method: 'POST' }),
  stats: (days: number) => request<Stats>(`/admin/stats?days=${days}`),
  adminVersions: () => request<{ versions: VersionItem[] }>('/admin/versions'),
  saveVersion: (v: Partial<VersionItem> & { version: string }) => request<VersionItem>('/admin/versions', json('POST', v)),
  patchVersion: (version: string, patch: Partial<VersionItem>) => request<VersionItem>(`/admin/versions/${encodeURIComponent(version)}`, json('PATCH', patch)),
  deleteVersion: (version: string) => request<{ ok: true }>(`/admin/versions/${encodeURIComponent(version)}`, { method: 'DELETE' }),
  syncVersions: () => request<{ added: string[]; updated: string[]; unreachable: boolean }>('/admin/versions/sync', { method: 'POST' }),
};

// ───────── usage events: no cookies, no identifiers; the API hashes and rotates everything it stores ─────────
const optedOut = () => navigator.doNotTrack === '1' || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

function send(body: Record<string, unknown>): void {
  if (optedOut()) return;
  let referrer: string | undefined;
  try { referrer = document.referrer && new URL(document.referrer).host !== location.host ? document.referrer : undefined; } catch { /* unparsable */ }
  fetch(API_URL + '/events', {
    method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, referrer, version: SITE_VERSION }),
  }).catch(() => { /* the API is optional */ });
}

export const trackPageview = (path: string): void => send({ kind: 'pageview', path });
export const track = (name: string, path = location.hash.replace(/^#/, '') || '/'): void => send({ kind: 'event', name, path: path.startsWith('/') ? path : '/' + path });
