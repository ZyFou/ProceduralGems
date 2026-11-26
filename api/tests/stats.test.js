import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';
import { openDatabase, runMigrations } from '../src/db.js';
import { addDays, insertEvent, purgeExpiredEvents, readStats, startRetentionSweep, utcDay } from '../src/stats.js';
import { BROWSER, createTestApp, fakeNpm, login, testConfig } from './helpers.js';

const TODAY = '2026-11-25';
const now = () => new Date(`${TODAY}T15:00:00.000Z`);

/** Inserts one event row; `visitor` is a label that stands in for the hash. */
function seed(db, day, { kind = 'pageview', name, path = '/', referrerHost = null, version = null, visitor = 'a' } = {}) {
  insertEvent(db, {
    kind,
    name: name ?? (kind === 'pageview' ? 'pageview' : 'click'),
    path,
    referrerHost,
    version,
    visitorHash: Buffer.from(`${day}:${visitor}`),
    day,
    createdAt: `${day}T12:00:00.000Z`,
  });
}

const getStats = async (app, cookies, query = '') => {
  const response = await app.inject({ url: `/api/v1/admin/stats${query}`, cookies });
  assert.equal(response.statusCode, 200);
  return response.json();
};

test('day helpers work in UTC', () => {
  assert.equal(utcDay(new Date('2026-11-25T23:59:59.999Z')), '2026-11-25');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-11-25', 0), '2026-11-25');
});

test('an empty database yields a zero-filled series', async (t) => {
  const { app } = await createTestApp(t, { now });
  const cookies = await login(app);

  const stats = await getStats(app, cookies, '?days=7');
  assert.deepEqual(stats, {
    days: 7,
    since: '2026-11-19',
    totals: { views: 0, visitors: 0, events: 0 },
    previous: { views: 0, visitors: 0, events: 0 },
    series: [
      { day: '2026-11-19', views: 0, visitors: 0, events: 0 },
      { day: '2026-11-20', views: 0, visitors: 0, events: 0 },
      { day: '2026-11-21', views: 0, visitors: 0, events: 0 },
      { day: '2026-11-22', views: 0, visitors: 0, events: 0 },
      { day: '2026-11-23', views: 0, visitors: 0, events: 0 },
      { day: '2026-11-24', views: 0, visitors: 0, events: 0 },
      { day: '2026-11-25', views: 0, visitors: 0, events: 0 },
    ],
    topPaths: [],
    topReferrers: [],
    events: [],
    siteVersions: [],
    npm: null,
  });
});

test('days defaults to 30 and is clamped to 7..365', async (t) => {
  const { app } = await createTestApp(t, { now });
  const cookies = await login(app);

  const fallback = await getStats(app, cookies);
  assert.equal(fallback.days, 30);
  assert.equal(fallback.since, '2026-10-27');
  assert.equal(fallback.series.length, 30);
  assert.equal(fallback.series.at(-1).day, TODAY);

  assert.equal((await getStats(app, cookies, '?days=1')).days, 7);
  assert.equal((await getStats(app, cookies, '?days=90')).days, 90);
  assert.equal((await getStats(app, cookies, '?days=abc')).days, 30);
  const longest = await getStats(app, cookies, '?days=9999');
  assert.equal(longest.days, 365);
  assert.equal(longest.series.length, 365);
  assert.equal(longest.series[0].day, longest.since);
});

test('totals, distinct visitors and the previous window', async (t) => {
  const { app, db } = await createTestApp(t, { now });
  const cookies = await login(app);

  // Inside the 7-day window (2026-11-19 .. 2026-11-25).
  seed(db, '2026-11-19', { visitor: 'a' });
  seed(db, '2026-11-24', { visitor: 'a' });
  seed(db, '2026-11-24', { visitor: 'a' });
  seed(db, '2026-11-24', { visitor: 'b' });
  seed(db, '2026-11-24', { kind: 'event', name: 'install:copy', visitor: 'b' });
  seed(db, '2026-11-25', { visitor: 'a' });
  seed(db, '2026-11-25', { kind: 'event', name: 'install:copy', visitor: 'a' });
  seed(db, '2026-11-25', { kind: 'event', name: 'demo:open', visitor: 'c' });
  // The previous window (2026-11-12 .. 2026-11-18).
  seed(db, '2026-11-18', { visitor: 'a' });
  seed(db, '2026-11-18', { visitor: 'b' });
  seed(db, '2026-11-12', { visitor: 'a' });
  seed(db, '2026-11-12', { kind: 'event', visitor: 'a' });
  // Older than both windows.
  seed(db, '2026-11-11', { visitor: 'z' });

  const stats = await getStats(app, cookies, '?days=7');
  assert.equal(stats.since, '2026-11-19');
  assert.deepEqual(stats.series, [
    { day: '2026-11-19', views: 1, visitors: 1, events: 0 },
    { day: '2026-11-20', views: 0, visitors: 0, events: 0 },
    { day: '2026-11-21', views: 0, visitors: 0, events: 0 },
    { day: '2026-11-22', views: 0, visitors: 0, events: 0 },
    { day: '2026-11-23', views: 0, visitors: 0, events: 0 },
    { day: '2026-11-24', views: 3, visitors: 2, events: 1 },
    { day: '2026-11-25', views: 1, visitors: 2, events: 2 },
  ]);
  // Visitor "a" came on three days and counts three times: the hash rotates daily.
  assert.deepEqual(stats.totals, { views: 5, visitors: 5, events: 3 });
  assert.deepEqual(stats.previous, { views: 3, visitors: 3, events: 1 });
});

test('top paths, referrers, event names and site versions', async (t) => {
  const { app, db } = await createTestApp(t, { now });
  const cookies = await login(app);

  for (let index = 0; index < 12; index += 1) {
    for (let views = 0; views <= index; views += 1) {
      seed(db, TODAY, { path: `/page-${String(index).padStart(2, '0')}`, referrerHost: `site-${String(index).padStart(2, '0')}.example` });
    }
  }
  seed(db, TODAY, { path: '/', version: '1.2.0' });
  seed(db, TODAY, { path: '/', version: '1.2.0' });
  seed(db, TODAY, { path: '/', version: '1.1.0' });
  seed(db, TODAY, { kind: 'event', name: 'install:copy', path: '/event-only', referrerHost: 'events.example', version: '9.9.9' });
  seed(db, TODAY, { kind: 'event', name: 'install:copy' });
  seed(db, TODAY, { kind: 'event', name: 'demo:open' });
  seed(db, '2026-10-01', { path: '/old', referrerHost: 'old.example', version: '0.1.0' });
  seed(db, '2026-10-01', { kind: 'event', name: 'old:event' });

  const stats = await getStats(app, cookies, '?days=7');
  assert.equal(stats.topPaths.length, 10);
  assert.deepEqual(stats.topPaths.slice(0, 3), [
    { path: '/page-11', views: 12 },
    { path: '/page-10', views: 11 },
    { path: '/page-09', views: 10 },
  ]);
  assert.deepEqual(stats.topPaths.at(-1), { path: '/', views: 3 }, 'ties are broken by path, so "/" beats "/page-02"');
  assert.equal(stats.topPaths.some((item) => item.path === '/event-only' || item.path === '/old'), false);

  assert.equal(stats.topReferrers.length, 10);
  assert.deepEqual(stats.topReferrers[0], { host: 'site-11.example', views: 12 });
  assert.equal(stats.topReferrers.some((item) => item.host === null || item.host === 'events.example'), false);

  assert.deepEqual(stats.events, [{ name: 'install:copy', count: 2 }, { name: 'demo:open', count: 1 }]);
  assert.deepEqual(stats.siteVersions, [{ version: '1.2.0', views: 2 }, { version: '1.1.0', views: 1 }]);
});

test('at most 20 event names are returned', async (t) => {
  const { app, db } = await createTestApp(t, { now });
  const cookies = await login(app);
  for (let index = 0; index < 25; index += 1) seed(db, TODAY, { kind: 'event', name: `event-${index}` });
  assert.equal((await getStats(app, cookies)).events.length, 20);
});

test('events posted through the API show up in the stats', async (t) => {
  const { app } = await createTestApp(t, { now });
  const cookies = await login(app);
  const post = (payload, remoteAddress) => app.inject({
    method: 'POST', url: '/api/v1/events', headers: { 'user-agent': BROWSER }, payload, remoteAddress,
  });

  await post({ kind: 'pageview', path: '/', referrer: 'https://github.com/x/y', version: '1.2.0' }, '203.0.113.1');
  await post({ kind: 'pageview', path: '/docs', version: '1.2.0' }, '203.0.113.1');
  await post({ kind: 'event', name: 'install:copy', path: '/docs' }, '203.0.113.1');
  await post({ kind: 'pageview', path: '/' }, '203.0.113.2');

  const stats = await getStats(app, cookies, '?days=7');
  assert.deepEqual(stats.totals, { views: 3, visitors: 2, events: 1 });
  assert.deepEqual(stats.series.at(-1), { day: TODAY, views: 3, visitors: 2, events: 1 });
  assert.deepEqual(stats.topPaths, [{ path: '/', views: 2 }, { path: '/docs', views: 1 }]);
  assert.deepEqual(stats.topReferrers, [{ host: 'github.com', views: 1 }]);
  assert.deepEqual(stats.events, [{ name: 'install:copy', count: 1 }]);
  assert.deepEqual(stats.siteVersions, [{ version: '1.2.0', views: 2 }]);
});

test('npm download numbers come from the client, or null when it has none', async (t) => {
  const downloads = {
    package: 'procedural-gems',
    lastDay: 12,
    lastWeek: 90,
    lastMonth: 400,
    series: [{ day: '2026-11-23', downloads: 10 }, { day: '2026-11-24', downloads: 12 }],
  };
  const online = await createTestApp(t, { now, npm: fakeNpm({ downloads }) });
  assert.deepEqual((await getStats(online.app, await login(online.app))).npm, downloads);

  const offline = await createTestApp(t, { now, npm: fakeNpm({ downloads: null }) });
  assert.equal((await getStats(offline.app, await login(offline.app))).npm, null);
});

test('the retention sweep deletes only events past the window', async (t) => {
  const { db } = await createTestApp(t, { now, env: { EVENT_RETENTION_DAYS: '30' } });
  seed(db, '2026-10-25', { visitor: 'old' });
  seed(db, '2026-10-26', { visitor: 'edge' });
  seed(db, TODAY, { visitor: 'new' });

  assert.equal(purgeExpiredEvents(db, { retentionDays: 30, today: TODAY }), 1);
  assert.deepEqual(db.prepare('SELECT day FROM events ORDER BY day').all().map((row) => row.day), ['2026-10-26', TODAY]);
  assert.equal(readStats(db, { days: 7, today: TODAY }).totals.views, 1);
});

test('the sweep runs at start, survives errors and stops on request', async (t) => {
  const { db } = await createTestApp(t, { now });
  seed(db, '2020-01-01');
  const logged = [];
  const log = { info: (data) => logged.push(['info', data]), error: (data) => logged.push(['error', data]) };

  const stop = startRetentionSweep({ db, retentionDays: 400, log, now });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events').get().n, 0);
  assert.deepEqual(logged, [['info', { removed: 1, retentionDays: 400 }]]);
  stop();

  const broken = { prepare() { throw new Error('database is closed'); } };
  const stopBroken = startRetentionSweep({ db: broken, retentionDays: 400, log, now });
  assert.equal(logged.at(-1)[0], 'error');
  stopBroken();
});

test('building the app sweeps expired events once', async (t) => {
  const db = openDatabase(':memory:');
  runMigrations(db);
  seed(db, '2025-01-01');
  seed(db, TODAY);

  const app = await buildApp({ config: testConfig(), db, npm: fakeNpm(), now });
  t.after(async () => {
    await app.close();
    db.close();
  });
  assert.deepEqual(db.prepare('SELECT day FROM events').all().map((row) => row.day), [TODAY]);
});
