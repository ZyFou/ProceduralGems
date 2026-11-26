// Read-only npm registry client. Every method resolves to `null` when the
// registry is unreachable, slow, or does not know the package; nothing throws.

const DOWNLOADS_API = 'https://api.npmjs.org/downloads';
const REGISTRY = 'https://registry.npmjs.org';

export function createNpmClient({
  packageName,
  fetchImpl = globalThis.fetch,
  ttlMs = 3_600_000,
  failureTtlMs = 60_000,
  timeoutMs = 5_000,
  now = Date.now,
}) {
  const cache = new Map();

  async function fetchJson(url) {
    try {
      const response = await fetchImpl(url, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) return null;
      return await response.json();
    } catch {
      return null;
    }
  }

  // Caches the promise itself, so concurrent callers share one request.
  // Failures are remembered only briefly so a recovery shows up quickly.
  function cached(key, load, { fresh = false } = {}) {
    const hit = cache.get(key);
    if (!fresh && hit && hit.expires > now()) return hit.value;
    const entry = { expires: now() + ttlMs, value: null };
    entry.value = load().then(
      (value) => {
        if (value === null) entry.expires = now() + failureTtlMs;
        return value;
      },
      () => {
        entry.expires = 0;
        return null;
      },
    );
    cache.set(key, entry);
    return entry.value;
  }

  async function loadDownloads() {
    const point = (period) => fetchJson(`${DOWNLOADS_API}/point/${period}/${packageName}`);
    const [day, week, month, range] = await Promise.all([
      point('last-day'),
      point('last-week'),
      point('last-month'),
      fetchJson(`${DOWNLOADS_API}/range/last-month/${packageName}`),
    ]);
    const points = [day, week, month].map((body) => body?.downloads);
    if (!points.every(Number.isFinite) || !Array.isArray(range?.downloads)) return null;
    return {
      package: packageName,
      lastDay: points[0],
      lastWeek: points[1],
      lastMonth: points[2],
      series: range.downloads.map((row) => ({ day: String(row.day), downloads: Number(row.downloads) || 0 })),
    };
  }

  async function loadPackument() {
    // Scoped names keep their "@" but need the slash escaped.
    const body = await fetchJson(`${REGISTRY}/${packageName.replace('/', '%2F')}`);
    if (!body || typeof body.versions !== 'object' || body.versions === null) return null;
    const time = body.time ?? {};
    return {
      distTags: { ...body['dist-tags'] },
      versions: Object.entries(body.versions).map(([version, manifest]) => ({
        version,
        deprecated: typeof manifest?.deprecated === 'string' ? manifest.deprecated !== '' : Boolean(manifest?.deprecated),
        publishedAt: Number.isFinite(Date.parse(time[version])) ? new Date(time[version]).toISOString() : null,
        gitSha: /^[0-9a-f]{7,64}$/i.test(manifest?.gitHead ?? '') ? manifest.gitHead.toLowerCase() : null,
      })),
    };
  }

  return {
    packageName,
    /** `{ package, lastDay, lastWeek, lastMonth, series: [{ day, downloads }] }` or null. */
    downloads: (options) => cached('downloads', loadDownloads, options),
    /** `{ distTags, versions: [{ version, deprecated, publishedAt, gitSha }] }` or null. */
    packument: (options) => cached('packument', loadPackument, options),
  };
}
