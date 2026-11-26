import assert from 'node:assert/strict';
import test from 'node:test';
import { BROWSER, ORIGIN, createTestApp, seedVersion } from './helpers.js';

const eventRows = (db) => db.prepare('SELECT * FROM events ORDER BY id').all();

function postEvent(app, payload, { headers = {}, ...rest } = {}) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/events',
    headers: { 'user-agent': BROWSER, ...headers },
    payload,
    ...rest,
  });
}

test('health reports the service on both paths', async (t) => {
  const { app } = await createTestApp(t);
  for (const url of ['/health', '/api/v1/health']) {
    const response = await app.inject({ url });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { ok: true, service: 'procedural-gems-api', version: '0.1.0' });
  }
});

test('every response carries the security headers', async (t) => {
  const { app } = await createTestApp(t);
  for (const url of ['/health', '/api/v1/nowhere']) {
    const { headers } = await app.inject({ url });
    assert.equal(headers['x-content-type-options'], 'nosniff');
    assert.equal(headers['x-frame-options'], 'DENY');
    assert.equal(headers['referrer-policy'], 'strict-origin-when-cross-origin');
  }
});

test('unknown routes and broken requests use the shared error shape', async (t) => {
  const { app } = await createTestApp(t);

  const missing = await app.inject({ url: '/api/v1/nowhere' });
  assert.equal(missing.statusCode, 404);
  assert.deepEqual(missing.json(), { error: { code: 'NOT_FOUND', message: 'Route not found.' } });

  const malformed = await app.inject({
    method: 'POST',
    url: '/api/v1/events',
    headers: { 'content-type': 'application/json' },
    payload: '{"kind":',
  });
  assert.equal(malformed.statusCode, 400);
  assert.equal(malformed.json().error.code, 'REQUEST_ERROR');

  const oversized = await postEvent(app, { kind: 'pageview', path: '/', referrer: 'x'.repeat(70_000) });
  assert.equal(oversized.statusCode, 413);
  assert.equal(oversized.json().error.code, 'PAYLOAD_TOO_LARGE');
});

test('CORS allows the configured origin and refuses foreign ones', async (t) => {
  const { app } = await createTestApp(t);

  const allowed = await app.inject({ url: '/api/v1/versions', headers: { origin: ORIGIN } });
  assert.equal(allowed.statusCode, 200);
  assert.equal(allowed.headers['access-control-allow-origin'], ORIGIN);
  assert.equal(allowed.headers['access-control-allow-credentials'], 'true');

  const preflight = await app.inject({
    method: 'OPTIONS',
    url: '/api/v1/admin/versions/1.0.0',
    headers: { origin: ORIGIN, 'access-control-request-method': 'PATCH' },
  });
  assert.equal(preflight.statusCode, 204);
  assert.match(preflight.headers['access-control-allow-methods'], /PATCH/);

  const foreign = await app.inject({ url: '/api/v1/versions', headers: { origin: 'https://evil.example' } });
  assert.equal(foreign.statusCode, 403);
  assert.deepEqual(foreign.json(), { error: { code: 'ORIGIN_NOT_ALLOWED', message: 'Origin is not allowed.' } });
  assert.equal(foreign.headers['access-control-allow-origin'], undefined);
});

test('cross-site writes are refused, cross-site reads are not', async (t) => {
  const { app, db } = await createTestApp(t);

  const write = await postEvent(app, { kind: 'pageview', path: '/' }, { headers: { 'sec-fetch-site': 'cross-site' } });
  assert.equal(write.statusCode, 403);
  assert.equal(write.json().error.code, 'CROSS_SITE_REQUEST');
  assert.equal(eventRows(db).length, 0);

  const read = await app.inject({ url: '/api/v1/versions', headers: { 'sec-fetch-site': 'cross-site' } });
  assert.equal(read.statusCode, 200);

  const sameSite = await postEvent(app, { kind: 'pageview', path: '/' }, { headers: { 'sec-fetch-site': 'same-site' } });
  assert.equal(sameSite.statusCode, 202);
});

test('public versions hide drafts and yanked releases and compute latest and next', async (t) => {
  const { app, db } = await createTestApp(t);
  seedVersion(db, { version: '1.0.0', status: 'deprecated', published_at: '2026-01-10T00:00:00.000Z' });
  seedVersion(db, { version: '1.2.0', status: 'published', notes: '## Fixes', git_sha: 'abc1234', size_bytes: 52000, gzip_bytes: 14000, published_at: '2026-03-01T00:00:00.000Z' });
  seedVersion(db, { version: '1.10.0', status: 'published', published_at: '2026-06-01T00:00:00.000Z' });
  seedVersion(db, { version: '1.11.0', status: 'yanked' });
  seedVersion(db, { version: '1.12.0', status: 'draft' });
  seedVersion(db, { version: '2.0.0-beta.2', status: 'published' });
  seedVersion(db, { version: '2.0.0-beta.10', status: 'published' });
  seedVersion(db, { version: '2.0.0-rc.1', status: 'draft' });

  const response = await app.inject({ url: '/api/v1/versions' });
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers['cache-control'], 'public, max-age=60');

  const body = response.json();
  assert.equal(body.latest, '1.10.0');
  assert.equal(body.next, '2.0.0-beta.10');
  assert.deepEqual(body.versions.map((item) => item.version), ['2.0.0-beta.10', '2.0.0-beta.2', '1.10.0', '1.2.0', '1.0.0']);
  assert.deepEqual(body.versions.find((item) => item.version === '1.2.0'), {
    version: '1.2.0',
    channel: 'latest',
    status: 'published',
    notes: '## Fixes',
    gitSha: 'abc1234',
    sizeBytes: 52000,
    gzipBytes: 14000,
    publishedAt: '2026-03-01T00:00:00.000Z',
  });
  assert.equal(body.versions[0].channel, 'next');
  assert.equal(body.versions[0].gitSha, null);

  const latest = await app.inject({ url: '/api/v1/versions/latest' });
  assert.equal(latest.statusCode, 200);
  assert.equal(latest.headers['cache-control'], 'public, max-age=60');
  assert.equal(latest.json().version, '1.10.0');
  assert.deepEqual(Object.keys(latest.json()), ['version', 'channel', 'status', 'notes', 'gitSha', 'sizeBytes', 'gzipBytes', 'publishedAt']);
});

test('latest ignores deprecated releases and next disappears once it is superseded', async (t) => {
  const { app, db } = await createTestApp(t);
  seedVersion(db, { version: '2.0.0-beta.1', status: 'published' });
  seedVersion(db, { version: '1.0.0', status: 'published' });
  seedVersion(db, { version: '1.1.0', status: 'deprecated' });

  let body = (await app.inject({ url: '/api/v1/versions' })).json();
  assert.equal(body.latest, '1.0.0');
  assert.equal(body.next, '2.0.0-beta.1');

  seedVersion(db, { version: '2.0.0', status: 'published' });
  body = (await app.inject({ url: '/api/v1/versions' })).json();
  assert.equal(body.latest, '2.0.0');
  assert.equal(body.next, null);
});

test('an empty catalogue answers with nulls and a 404 for latest', async (t) => {
  const { app, db } = await createTestApp(t);
  seedVersion(db, { version: '0.1.0', status: 'draft' });

  assert.deepEqual((await app.inject({ url: '/api/v1/versions' })).json(), { latest: null, next: null, versions: [] });

  const latest = await app.inject({ url: '/api/v1/versions/latest' });
  assert.equal(latest.statusCode, 404);
  assert.equal(latest.json().error.code, 'VERSION_NOT_FOUND');
});

test('a pageview is stored without anything that identifies the visitor', async (t) => {
  const { app, db } = await createTestApp(t, { now: () => new Date('2026-11-25T10:30:00.000Z') });

  const response = await postEvent(
    app,
    { kind: 'pageview', name: 'ignored', path: '/docs/cuts?email=someone@example.com#top', referrer: 'https://news.example.org/item?id=1', version: '1.2.0' },
    { remoteAddress: '203.0.113.7', headers: { origin: ORIGIN } },
  );
  assert.equal(response.statusCode, 202);
  assert.deepEqual(response.json(), { ok: true });
  assert.equal(response.headers['set-cookie'], undefined);

  const [row] = eventRows(db);
  assert.equal(row.kind, 'pageview');
  assert.equal(row.name, 'pageview');
  assert.equal(row.path, '/docs/cuts');
  assert.equal(row.referrer_host, 'news.example.org');
  assert.equal(row.version, '1.2.0');
  assert.equal(row.day, '2026-11-25');
  assert.equal(row.created_at, '2026-11-25T10:30:00.000Z');
  assert.equal(row.visitor_hash.length, 32);

  const stored = JSON.stringify({ ...row, visitor_hash: Buffer.from(row.visitor_hash).toString('latin1') });
  for (const secret of ['203.0.113.7', 'Firefox', 'someone@example.com', 'item?id=1']) {
    assert.equal(stored.includes(secret), false, secret);
  }
});

test('the visitor hash is stable within a day and unrelated across days', async (t) => {
  let now = new Date('2026-11-25T08:00:00.000Z');
  const { app, db } = await createTestApp(t, { now: () => now });
  const visit = (options) => postEvent(app, { kind: 'pageview', path: '/' }, options);

  await visit({ remoteAddress: '203.0.113.7' });
  now = new Date('2026-11-25T23:59:00.000Z');
  await visit({ remoteAddress: '203.0.113.7' });
  await visit({ remoteAddress: '203.0.113.8' });
  await visit({ remoteAddress: '203.0.113.7', headers: { 'user-agent': 'Mozilla/5.0 Safari/605' } });
  now = new Date('2026-11-26T00:01:00.000Z');
  await visit({ remoteAddress: '203.0.113.7' });

  const hashes = eventRows(db).map((row) => Buffer.from(row.visitor_hash).toString('hex'));
  assert.equal(hashes[0], hashes[1], 'same visitor, same day');
  assert.notEqual(hashes[0], hashes[2], 'another address');
  assert.notEqual(hashes[0], hashes[3], 'another browser');
  assert.notEqual(hashes[0], hashes[4], 'same visitor, next day');
});

test('custom events need a well-formed name', async (t) => {
  const { app, db } = await createTestApp(t);

  const ok = await postEvent(app, { kind: 'event', name: 'install:copy_npm', path: '/' });
  assert.equal(ok.statusCode, 202);
  assert.equal(eventRows(db)[0].name, 'install:copy_npm');
  assert.equal(eventRows(db)[0].kind, 'event');

  const invalid = [
    { kind: 'event', path: '/' },
    { kind: 'event', name: '', path: '/' },
    { kind: 'event', name: 'Copy Install', path: '/' },
    { kind: 'event', name: '-leading', path: '/' },
    { kind: 'event', name: 'a'.repeat(49), path: '/' },
    { kind: 'click', name: 'x', path: '/' },
    { kind: 'pageview' },
    { kind: 'pageview', path: 'docs' },
    { kind: 'pageview', path: `/${'a'.repeat(255)}` },
    { kind: 'pageview', path: '/', version: 'v'.repeat(65) },
    { path: '/' },
  ];
  for (const payload of invalid) {
    const response = await postEvent(app, payload);
    assert.equal(response.statusCode, 400, JSON.stringify(payload));
    assert.equal(response.json().error.code, 'VALIDATION_ERROR');
    assert.equal(typeof response.json().error.message, 'string');
  }
  const empty = await app.inject({ method: 'POST', url: '/api/v1/events', headers: { 'user-agent': BROWSER } });
  assert.equal(empty.statusCode, 400);
  assert.equal(eventRows(db).length, 1);

  const longest = await postEvent(app, { kind: 'event', name: 'a'.repeat(48), path: `/${'a'.repeat(254)}` });
  assert.equal(longest.statusCode, 202);
});

test('bots and visitors who opted out are acknowledged but not recorded', async (t) => {
  const { app, db } = await createTestApp(t);
  const skipped = [
    { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
    { 'user-agent': 'Mozilla/5.0 (compatible; AhrefsBot/7.0)' },
    { 'user-agent': 'SomeCrawler/1.0' },
    { 'user-agent': 'Baiduspider' },
    { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/140.0.0.0 Safari/537.36' },
    { dnt: '1' },
    { 'sec-gpc': '1' },
  ];
  for (const headers of skipped) {
    const response = await postEvent(app, { kind: 'pageview', path: '/' }, { headers });
    assert.equal(response.statusCode, 202, JSON.stringify(headers));
    assert.deepEqual(response.json(), { ok: true });
  }
  assert.equal(eventRows(db).length, 0);

  await postEvent(app, { kind: 'pageview', path: '/' }, { headers: { dnt: '0' } });
  assert.equal(eventRows(db).length, 1);
});

test('only an external referrer hostname is kept', async (t) => {
  const { app, db } = await createTestApp(t, { env: { FRONTEND_ORIGINS: `${ORIGIN},https://procedural-gems.example` } });
  const cases = [
    ['https://www.Reddit.com/r/threejs/comments/abc?utm=1', {}, 'www.reddit.com'],
    ['http://localhost:6071/docs', { origin: ORIGIN }, null],
    ['https://procedural-gems.example/docs', {}, null],
    ['https://procedural-gems.example/docs', { origin: ORIGIN }, null],
    ['not a url', {}, null],
    ['android-app://com.example.app', {}, null],
    ['', {}, null],
    [undefined, {}, null],
  ];
  for (const [referrer, headers] of cases) {
    const response = await postEvent(app, { kind: 'pageview', path: '/', referrer }, { headers });
    assert.equal(response.statusCode, 202, String(referrer));
  }
  assert.deepEqual(eventRows(db).map((row) => row.referrer_host), cases.map(([, , expected]) => expected));
});

test('a version that is not SemVer is dropped rather than rejected', async (t) => {
  const { app, db } = await createTestApp(t);
  await postEvent(app, { kind: 'pageview', path: '/', version: 'latest' });
  await postEvent(app, { kind: 'pageview', path: '/', version: '2.0.0-beta.1' });
  assert.deepEqual(eventRows(db).map((row) => row.version), [null, '2.0.0-beta.1']);
});

test('events are limited to 60 a minute per address', async (t) => {
  const { app, db } = await createTestApp(t);
  for (let index = 0; index < 60; index += 1) {
    const response = await postEvent(app, { kind: 'pageview', path: '/' }, { remoteAddress: '198.51.100.1' });
    assert.equal(response.statusCode, 202);
  }
  const limited = await postEvent(app, { kind: 'pageview', path: '/' }, { remoteAddress: '198.51.100.1' });
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.json().error.code, 'RATE_LIMITED');
  assert.equal(typeof limited.json().error.message, 'string');

  const other = await postEvent(app, { kind: 'pageview', path: '/' }, { remoteAddress: '198.51.100.2' });
  assert.equal(other.statusCode, 202);
  assert.equal(eventRows(db).length, 61);
});
