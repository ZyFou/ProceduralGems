import assert from 'node:assert/strict';
import test from 'node:test';
import { createNpmClient } from '../src/npm.js';

const json = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

/** A fetch stand-in that answers from a `{ url: body | () => response }` table. */
function fakeFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    const route = routes[url];
    if (route === undefined) return json({ error: 'not found' }, 404);
    return typeof route === 'function' ? route() : json(route);
  };
  return { fetchImpl, calls };
}

const downloadRoutes = (name = 'procedural-gems') => ({
  [`https://api.npmjs.org/downloads/point/last-day/${name}`]: { downloads: 12, package: name },
  [`https://api.npmjs.org/downloads/point/last-week/${name}`]: { downloads: 90, package: name },
  [`https://api.npmjs.org/downloads/point/last-month/${name}`]: { downloads: 400, package: name },
  [`https://api.npmjs.org/downloads/range/last-month/${name}`]: {
    package: name,
    downloads: [{ day: '2026-11-23', downloads: 10 }, { day: '2026-11-24', downloads: 12 }],
  },
});

test('downloads combines the three totals and the daily range', async () => {
  const { fetchImpl, calls } = fakeFetch(downloadRoutes());
  const npm = createNpmClient({ packageName: 'procedural-gems', fetchImpl });

  assert.deepEqual(await npm.downloads(), {
    package: 'procedural-gems',
    lastDay: 12,
    lastWeek: 90,
    lastMonth: 400,
    series: [{ day: '2026-11-23', downloads: 10 }, { day: '2026-11-24', downloads: 12 }],
  });
  assert.equal(calls.length, 4);
  assert.ok(calls.every((call) => call.options.signal instanceof AbortSignal), 'every request carries a timeout');
});

test('results are cached for an hour and failures only briefly', async () => {
  let time = 1_000_000;
  const routes = downloadRoutes();
  const { fetchImpl, calls } = fakeFetch(routes);
  const npm = createNpmClient({ packageName: 'procedural-gems', fetchImpl, now: () => time });

  await npm.downloads();
  await npm.downloads();
  time += 59 * 60_000;
  await npm.downloads();
  assert.equal(calls.length, 4, 'served from cache inside the hour');

  time += 2 * 60_000;
  delete routes['https://api.npmjs.org/downloads/point/last-day/procedural-gems'];
  assert.equal(await npm.downloads(), null, 'refetched after the hour, and one endpoint now fails');
  assert.equal(calls.length, 8);

  time += 30_000;
  assert.equal(await npm.downloads(), null);
  assert.equal(calls.length, 8, 'the failure is cached for a minute');

  Object.assign(routes, downloadRoutes());
  time += 31_000;
  assert.equal((await npm.downloads()).lastDay, 12, 'and retried afterwards');
  assert.equal(calls.length, 12);
});

test('concurrent callers share one request', async () => {
  const { fetchImpl, calls } = fakeFetch(downloadRoutes());
  const npm = createNpmClient({ packageName: 'procedural-gems', fetchImpl });
  const [first, second] = await Promise.all([npm.downloads(), npm.downloads()]);
  assert.equal(first, second);
  assert.equal(calls.length, 4);
});

test('network errors, bad statuses and bad JSON all become null', async () => {
  const throwing = createNpmClient({
    packageName: 'procedural-gems',
    fetchImpl: async () => { throw new Error('getaddrinfo ENOTFOUND'); },
  });
  assert.equal(await throwing.downloads(), null);
  assert.equal(await throwing.packument(), null);

  const unpublished = createNpmClient({ packageName: 'procedural-gems', fetchImpl: fakeFetch({}).fetchImpl });
  assert.equal(await unpublished.downloads(), null);
  assert.equal(await unpublished.packument(), null);

  const garbage = createNpmClient({
    packageName: 'procedural-gems',
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token'); } }),
  });
  assert.equal(await garbage.downloads(), null);
  assert.equal(await garbage.packument(), null);
});

test('packument is reduced to what the sync needs', async () => {
  const { fetchImpl, calls } = fakeFetch({
    'https://registry.npmjs.org/procedural-gems': {
      name: 'procedural-gems',
      'dist-tags': { latest: '1.1.0', next: '2.0.0-beta.1' },
      versions: {
        '1.0.0': { version: '1.0.0', deprecated: 'use 1.1.0', gitHead: 'ABCDEF1234567890abcdef1234567890abcdef12' },
        '1.1.0': { version: '1.1.0' },
        '2.0.0-beta.1': { version: '2.0.0-beta.1', gitHead: 'not-a-sha' },
      },
      time: {
        created: '2026-01-01T00:00:00.000Z',
        '1.0.0': '2026-01-02T10:00:00.000Z',
        '1.1.0': '2026-02-03T11:30:00.000Z',
      },
    },
  });
  const npm = createNpmClient({ packageName: 'procedural-gems', fetchImpl });

  assert.deepEqual(await npm.packument(), {
    distTags: { latest: '1.1.0', next: '2.0.0-beta.1' },
    versions: [
      { version: '1.0.0', deprecated: true, publishedAt: '2026-01-02T10:00:00.000Z', gitSha: 'abcdef1234567890abcdef1234567890abcdef12' },
      { version: '1.1.0', deprecated: false, publishedAt: '2026-02-03T11:30:00.000Z', gitSha: null },
      { version: '2.0.0-beta.1', deprecated: false, publishedAt: null, gitSha: null },
    ],
  });

  await npm.packument();
  assert.equal(calls.length, 1, 'cached');
  await npm.packument({ fresh: true });
  assert.equal(calls.length, 2, 'fresh bypasses the cache');
});

test('scoped package names are escaped for the registry only', async () => {
  const name = '@gems/core';
  const { fetchImpl, calls } = fakeFetch({
    ...downloadRoutes(name),
    'https://registry.npmjs.org/@gems%2Fcore': { 'dist-tags': {}, versions: {} },
  });
  const npm = createNpmClient({ packageName: name, fetchImpl });
  assert.deepEqual(await npm.packument(), { distTags: {}, versions: [] });
  assert.equal((await npm.downloads()).package, name);
  assert.ok(calls.some((call) => call.url === 'https://api.npmjs.org/downloads/point/last-day/@gems/core'));
});
