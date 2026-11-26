import assert from 'node:assert/strict';
import test from 'node:test';
import { ADMIN_PASSWORD, RELEASE_TOKEN, auditRows, createTestApp, fakeNpm, login, seedVersion } from './helpers.js';

const UNAUTHENTICATED = { error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' } };
const bearer = (token = RELEASE_TOKEN) => ({ authorization: `Bearer ${token}` });

test('admin routes answer 401 without a session', async (t) => {
  const { app } = await createTestApp(t);
  const requests = [
    { method: 'GET', url: '/api/v1/admin/stats' },
    { method: 'GET', url: '/api/v1/admin/versions' },
    { method: 'POST', url: '/api/v1/admin/versions', payload: { version: '1.0.0' } },
    { method: 'POST', url: '/api/v1/admin/versions', payload: { nonsense: true } },
    { method: 'POST', url: '/api/v1/admin/versions/sync' },
    { method: 'PATCH', url: '/api/v1/admin/versions/1.0.0', payload: { notes: 'x' } },
    { method: 'DELETE', url: '/api/v1/admin/versions/1.0.0' },
  ];
  for (const request of requests) {
    const response = await app.inject(request);
    assert.equal(response.statusCode, 401, `${request.method} ${request.url}`);
    assert.deepEqual(response.json(), UNAUTHENTICATED);
    assert.equal(response.headers['cache-control'], 'no-store');
  }
});

test('login sets a signed, httpOnly session cookie', async (t) => {
  const start = new Date('2026-11-25T10:00:00.000Z');
  const { app } = await createTestApp(t, { now: () => start });

  const response = await app.inject({ method: 'POST', url: '/api/v1/admin/login', payload: { password: ADMIN_PASSWORD } });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { ok: true, expiresAt: '2026-11-25T22:00:00.000Z' });
  assert.equal(response.headers['cache-control'], 'no-store');

  assert.equal(response.cookies.length, 1);
  const [cookie] = response.cookies;
  assert.equal(cookie.name, 'gems_admin');
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.sameSite, 'Lax');
  assert.equal(cookie.path, '/');
  assert.equal(cookie.maxAge, 12 * 3600);
  assert.equal(cookie.secure, undefined, 'COOKIE_SECURE is off outside production');
  assert.match(cookie.value, /^\d+\.[A-Za-z0-9_-]{43}$/);
  assert.equal(cookie.value.split('.')[0], String(start.getTime() + 12 * 3600 * 1000));

  const session = await app.inject({ url: '/api/v1/admin/session', cookies: { gems_admin: cookie.value } });
  assert.equal(session.statusCode, 200);
  assert.deepEqual(session.json(), { authenticated: true, expiresAt: '2026-11-25T22:00:00.000Z' });

  const versions = await app.inject({ url: '/api/v1/admin/versions', cookies: { gems_admin: cookie.value } });
  assert.equal(versions.statusCode, 200);
  assert.deepEqual(versions.json(), { versions: [] });
});

test('the cookie is marked Secure when COOKIE_SECURE is on', async (t) => {
  const { app } = await createTestApp(t, { env: { COOKIE_SECURE: 'true' } });
  const response = await app.inject({ method: 'POST', url: '/api/v1/admin/login', payload: { password: ADMIN_PASSWORD } });
  assert.equal(response.cookies[0].secure, true);
});

test('a wrong or missing password is refused', async (t) => {
  const { app } = await createTestApp(t);

  const wrong = await app.inject({ method: 'POST', url: '/api/v1/admin/login', payload: { password: 'gems-dev ' } });
  assert.equal(wrong.statusCode, 401);
  assert.deepEqual(wrong.json(), { error: { code: 'INVALID_CREDENTIALS', message: 'Incorrect password.' } });
  assert.equal(wrong.cookies.length, 0);

  const missing = await app.inject({ method: 'POST', url: '/api/v1/admin/login', payload: {} });
  assert.equal(missing.statusCode, 400);
  assert.equal(missing.json().error.code, 'VALIDATION_ERROR');

  const session = await app.inject({ url: '/api/v1/admin/session' });
  assert.equal(session.statusCode, 200);
  assert.deepEqual(session.json(), { authenticated: false });
});

test('login is limited to five attempts a minute per address', async (t) => {
  const { app } = await createTestApp(t);
  const attempt = (remoteAddress) => app.inject({
    method: 'POST', url: '/api/v1/admin/login', payload: { password: 'guess' }, remoteAddress,
  });
  for (let index = 0; index < 5; index += 1) assert.equal((await attempt('198.51.100.1')).statusCode, 401);

  const limited = await attempt('198.51.100.1');
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.json().error.code, 'RATE_LIMITED');

  const correctButLimited = await app.inject({
    method: 'POST', url: '/api/v1/admin/login', payload: { password: ADMIN_PASSWORD }, remoteAddress: '198.51.100.1',
  });
  assert.equal(correctButLimited.statusCode, 429);
  assert.equal((await attempt('198.51.100.2')).statusCode, 401);
});

test('forged, tampered and expired session cookies are rejected', async (t) => {
  let now = new Date('2026-11-25T10:00:00.000Z');
  const { app } = await createTestApp(t, { now: () => now });
  const cookies = await login(app);
  const [expiry, signature] = cookies.gems_admin.split('.');
  const check = async (value) => (await app.inject({ url: '/api/v1/admin/session', cookies: { gems_admin: value } })).json();

  assert.equal((await check(cookies.gems_admin)).authenticated, true);
  assert.deepEqual(await check(`${Number(expiry) + 1}.${signature}`), { authenticated: false });
  assert.deepEqual(await check(`${expiry}.${'A'.repeat(43)}`), { authenticated: false });
  assert.deepEqual(await check(`${expiry}.`), { authenticated: false });
  assert.deepEqual(await check(expiry), { authenticated: false });
  assert.deepEqual(await check('garbage'), { authenticated: false });

  now = new Date('2026-11-25T21:59:59.000Z');
  assert.equal((await check(cookies.gems_admin)).authenticated, true);
  now = new Date('2026-11-25T22:00:00.000Z');
  assert.deepEqual(await check(cookies.gems_admin), { authenticated: false });
  assert.equal((await app.inject({ url: '/api/v1/admin/versions', cookies })).statusCode, 401);
});

test('a session does not survive a change of password or session secret', async (t) => {
  const first = await createTestApp(t);
  const cookies = await login(first.app);

  const samePassword = await createTestApp(t);
  assert.equal((await samePassword.app.inject({ url: '/api/v1/admin/versions', cookies })).statusCode, 200);

  const newPassword = await createTestApp(t, { env: { ADMIN_PASSWORD: 'a-different-password' } });
  assert.equal((await newPassword.app.inject({ url: '/api/v1/admin/versions', cookies })).statusCode, 401);

  const newSecret = await createTestApp(t, { env: { SESSION_SECRET: 'another-session-secret-for-this-test' } });
  assert.equal((await newSecret.app.inject({ url: '/api/v1/admin/versions', cookies })).statusCode, 401);
});

test('logout clears the cookie', async (t) => {
  const { app } = await createTestApp(t);
  await login(app);

  const response = await app.inject({ method: 'POST', url: '/api/v1/admin/logout', headers: { 'content-type': 'application/json' } });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { ok: true });
  const [cookie] = response.cookies;
  assert.equal(cookie.name, 'gems_admin');
  assert.equal(cookie.value, '');
  assert.equal(cookie.path, '/');
  assert.ok(cookie.expires.getTime() < Date.now());
});

test('creating a version applies the defaults and writes an audit row', async (t) => {
  const { app, db } = await createTestApp(t, { now: () => new Date('2026-11-25T10:00:00.000Z') });
  const cookies = await login(app);
  const create = (payload) => app.inject({ method: 'POST', url: '/api/v1/admin/versions', cookies, payload });

  const stable = await create({ version: '1.0.0' });
  assert.equal(stable.statusCode, 201);
  assert.deepEqual(stable.json(), {
    version: '1.0.0',
    channel: 'latest',
    status: 'draft',
    notes: '',
    gitSha: null,
    sizeBytes: null,
    gzipBytes: null,
    publishedAt: null,
    createdAt: '2026-11-25T10:00:00.000Z',
    updatedAt: '2026-11-25T10:00:00.000Z',
  });

  const prerelease = await create({ version: '2.0.0-beta.1' });
  assert.equal(prerelease.statusCode, 201);
  assert.equal(prerelease.json().channel, 'next');

  const full = await create({
    version: '1.1.0',
    channel: 'next',
    status: 'published',
    notes: '## Added\n- facets',
    gitSha: 'ABCDEF1',
    sizeBytes: 52000,
    gzipBytes: 14000,
    publishedAt: '2026-11-20T08:00:00+02:00',
  });
  assert.equal(full.statusCode, 201);
  assert.deepEqual(full.json(), {
    version: '1.1.0',
    channel: 'next',
    status: 'published',
    notes: '## Added\n- facets',
    gitSha: 'abcdef1',
    sizeBytes: 52000,
    gzipBytes: 14000,
    publishedAt: '2026-11-20T06:00:00.000Z',
    createdAt: '2026-11-25T10:00:00.000Z',
    updatedAt: '2026-11-25T10:00:00.000Z',
  });

  const stamped = await create({ version: '1.2.0', status: 'published' });
  assert.equal(stamped.json().publishedAt, '2026-11-25T10:00:00.000Z');

  const list = await app.inject({ url: '/api/v1/admin/versions', cookies });
  assert.deepEqual(list.json().versions.map((item) => [item.version, item.status]), [
    ['2.0.0-beta.1', 'draft'],
    ['1.2.0', 'published'],
    ['1.1.0', 'published'],
    ['1.0.0', 'draft'],
  ]);
  assert.ok(list.json().versions.every((item) => item.createdAt && item.updatedAt));

  assert.deepEqual(auditRows(db), [
    { action: 'version.create', target: '1.0.0', metadata: { actor: 'admin', status: 'draft', channel: 'latest' } },
    { action: 'version.create', target: '2.0.0-beta.1', metadata: { actor: 'admin', status: 'draft', channel: 'next' } },
    { action: 'version.create', target: '1.1.0', metadata: { actor: 'admin', status: 'published', channel: 'next' } },
    { action: 'version.create', target: '1.2.0', metadata: { actor: 'admin', status: 'published', channel: 'latest' } },
  ]);
});

test('posting an existing version updates only the fields that were sent', async (t) => {
  let now = new Date('2026-11-25T10:00:00.000Z');
  const { app, db } = await createTestApp(t, { now: () => now });
  const cookies = await login(app);
  const post = (payload) => app.inject({ method: 'POST', url: '/api/v1/admin/versions', cookies, payload });

  await post({ version: '1.0.0', notes: 'first draft', sizeBytes: 100 });
  now = new Date('2026-11-25T19:00:00.000Z');
  const updated = await post({ version: '1.0.0', status: 'published', gzipBytes: 40 });

  assert.equal(updated.statusCode, 200);
  assert.deepEqual(updated.json(), {
    version: '1.0.0',
    channel: 'latest',
    status: 'published',
    notes: 'first draft',
    gitSha: null,
    sizeBytes: 100,
    gzipBytes: 40,
    publishedAt: '2026-11-25T19:00:00.000Z',
    createdAt: '2026-11-25T10:00:00.000Z',
    updatedAt: '2026-11-25T19:00:00.000Z',
  });
  assert.deepEqual(auditRows(db)[1], {
    action: 'version.update',
    target: '1.0.0',
    metadata: { actor: 'admin', changed: ['status', 'gzip_bytes', 'published_at'], status: 'published', channel: 'latest' },
  });

  const unchanged = await post({ version: '1.0.0', status: 'published' });
  assert.equal(unchanged.statusCode, 200);
  assert.equal(unchanged.json().updatedAt, '2026-11-25T19:00:00.000Z');
  assert.equal(auditRows(db).length, 2, 'a request that changes nothing is not a write');
});

test('version input is validated', async (t) => {
  const { app, db } = await createTestApp(t);
  const cookies = await login(app);
  const invalid = [
    {},
    { version: '1.0' },
    { version: 'v1.0.0' },
    { version: '01.0.0' },
    { version: '1.0.0', channel: 'beta' },
    { version: '1.0.0', status: 'live' },
    { version: '1.0.0', sizeBytes: -1 },
    { version: '1.0.0', gzipBytes: 1.5 },
    { version: '1.0.0', gitSha: 'not-hex' },
    { version: '1.0.0', publishedAt: 'yesterday' },
    { version: '1.0.0', publishedAt: '2026-13-45T00:00:00Z' },
    { version: '1.0.0', notes: 'x'.repeat(50_001) },
  ];
  for (const payload of invalid) {
    const response = await app.inject({ method: 'POST', url: '/api/v1/admin/versions', cookies, payload });
    assert.equal(response.statusCode, 400, JSON.stringify(payload).slice(0, 80));
    assert.equal(response.json().error.code, 'VALIDATION_ERROR');
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM versions').get().n, 0);
  assert.equal(auditRows(db).length, 0);
});

test('patch edits a version and stamps the publish date once', async (t) => {
  let now = new Date('2026-11-25T10:00:00.000Z');
  const { app, db } = await createTestApp(t, { now: () => now });
  const cookies = await login(app);
  seedVersion(db, { version: '2.0.0-beta.1+build.5', status: 'draft' });
  const patch = (payload, version = '2.0.0-beta.1%2Bbuild.5') => app.inject({
    method: 'PATCH', url: `/api/v1/admin/versions/${version}`, cookies, payload,
  });

  const edited = await patch({ notes: '## Beta', channel: 'latest', gitSha: 'ABC1234', sizeBytes: 9000, gzipBytes: 3000 });
  assert.equal(edited.statusCode, 200);
  assert.deepEqual(edited.json(), {
    version: '2.0.0-beta.1+build.5',
    channel: 'latest',
    status: 'draft',
    notes: '## Beta',
    gitSha: 'abc1234',
    sizeBytes: 9000,
    gzipBytes: 3000,
    publishedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-11-25T10:00:00.000Z',
  });

  const published = await patch({ status: 'published' });
  assert.equal(published.json().status, 'published');
  assert.equal(published.json().publishedAt, '2026-11-25T10:00:00.000Z');

  now = new Date('2026-11-25T20:00:00.000Z');
  const deprecated = await patch({ status: 'deprecated' });
  const republished = await patch({ status: 'published', gitSha: null, sizeBytes: null });
  assert.equal(deprecated.json().status, 'deprecated');
  assert.equal(republished.json().publishedAt, '2026-11-25T10:00:00.000Z', 'an existing publish date is kept');
  assert.equal(republished.json().gitSha, null);
  assert.equal(republished.json().sizeBytes, null);

  const before = auditRows(db).length;
  const noop = await patch({});
  assert.equal(noop.statusCode, 200);
  assert.equal(noop.json().updatedAt, '2026-11-25T20:00:00.000Z');
  assert.equal(auditRows(db).length, before);

  assert.deepEqual(auditRows(db).map((row) => row.metadata.changed), [
    ['channel', 'notes', 'git_sha', 'size_bytes', 'gzip_bytes'],
    ['status', 'published_at'],
    ['status'],
    ['status', 'git_sha', 'size_bytes'],
  ]);

  const missing = await patch({ notes: 'x' }, '9.9.9');
  assert.equal(missing.statusCode, 404);
  assert.deepEqual(missing.json(), { error: { code: 'VERSION_NOT_FOUND', message: 'Version not found.' } });

  const invalid = await patch({ status: 'live' });
  assert.equal(invalid.statusCode, 400);
  assert.equal(invalid.json().error.code, 'VALIDATION_ERROR');
});

test('only drafts can be deleted', async (t) => {
  const { app, db } = await createTestApp(t);
  const cookies = await login(app);
  seedVersion(db, { version: '1.0.0', status: 'published' });
  seedVersion(db, { version: '1.1.0', status: 'draft' });
  seedVersion(db, { version: '1.2.0', status: 'yanked' });
  // A JSON content type with no body is what a typical fetch wrapper sends.
  const remove = (version) => app.inject({
    method: 'DELETE', url: `/api/v1/admin/versions/${version}`, cookies, headers: { 'content-type': 'application/json' },
  });

  for (const version of ['1.0.0', '1.2.0']) {
    const refused = await remove(version);
    assert.equal(refused.statusCode, 409);
    assert.deepEqual(refused.json(), { error: { code: 'VERSION_NOT_DRAFT', message: 'Only draft versions can be deleted.' } });
  }

  const removed = await remove('1.1.0');
  assert.equal(removed.statusCode, 200);
  assert.deepEqual(removed.json(), { ok: true });

  const again = await remove('1.1.0');
  assert.equal(again.statusCode, 404);
  assert.equal(again.json().error.code, 'VERSION_NOT_FOUND');

  assert.deepEqual(db.prepare('SELECT version FROM versions ORDER BY version').all().map((row) => row.version), ['1.0.0', '1.2.0']);
  assert.deepEqual(auditRows(db), [{ action: 'version.delete', target: '1.1.0', metadata: { actor: 'admin' } }]);
});

test('the release token registers a published version, and nothing else', async (t) => {
  const { app, db } = await createTestApp(t, { now: () => new Date('2026-11-25T10:00:00.000Z') });

  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/versions',
    headers: bearer(),
    payload: { version: '1.3.0', notes: '## 1.3.0', gitSha: '0123abc', sizeBytes: 61000, gzipBytes: 17000 },
  });
  assert.equal(created.statusCode, 201);
  assert.equal(created.json().status, 'published', 'CI registers what it just published');
  assert.equal(created.json().channel, 'latest');
  assert.equal(created.json().publishedAt, '2026-11-25T10:00:00.000Z');
  assert.equal(created.cookies.length, 0);
  assert.deepEqual(auditRows(db), [
    { action: 'version.create', target: '1.3.0', metadata: { actor: 'release-token', status: 'published', channel: 'latest' } },
  ]);

  const explicit = await app.inject({
    method: 'POST', url: '/api/v1/admin/versions', headers: bearer(), payload: { version: '1.4.0-rc.1', status: 'draft' },
  });
  assert.equal(explicit.json().status, 'draft');
  assert.equal(explicit.json().channel, 'next');

  const rerun = await app.inject({
    method: 'POST', url: '/api/v1/admin/versions', headers: { authorization: `bearer ${RELEASE_TOKEN}` }, payload: { version: '1.3.0', gzipBytes: 17500 },
  });
  assert.equal(rerun.statusCode, 200);
  assert.equal(rerun.json().gzipBytes, 17500);

  const others = [
    { method: 'GET', url: '/api/v1/admin/versions' },
    { method: 'GET', url: '/api/v1/admin/stats' },
    { method: 'POST', url: '/api/v1/admin/versions/sync' },
    { method: 'PATCH', url: '/api/v1/admin/versions/1.3.0', payload: { status: 'yanked' } },
    { method: 'DELETE', url: '/api/v1/admin/versions/1.4.0-rc.1' },
  ];
  for (const request of others) {
    const response = await app.inject({ ...request, headers: bearer() });
    assert.equal(response.statusCode, 401, `${request.method} ${request.url}`);
  }
  const session = await app.inject({ url: '/api/v1/admin/session', headers: bearer() });
  assert.deepEqual(session.json(), { authenticated: false });
});

test('a wrong release token is refused, and so is any token when none is configured', async (t) => {
  const { app } = await createTestApp(t);
  const attempt = (target, headers) => target.inject({
    method: 'POST', url: '/api/v1/admin/versions', headers, payload: { version: '1.0.0' },
  });

  for (const headers of [
    bearer('wrong-token'),
    bearer(`${RELEASE_TOKEN}x`),
    bearer(RELEASE_TOKEN.slice(0, -1)),
    bearer(''),
    { authorization: RELEASE_TOKEN },
    { authorization: `Basic ${RELEASE_TOKEN}` },
  ]) {
    const response = await attempt(app, headers);
    assert.equal(response.statusCode, 401, JSON.stringify(headers));
    assert.equal(response.json().error.code, 'UNAUTHENTICATED');
  }

  const unset = await createTestApp(t, { env: { RELEASE_TOKEN: '' } });
  assert.equal((await attempt(unset.app, bearer())).statusCode, 401);
  assert.equal((await attempt(unset.app, bearer(''))).statusCode, 401);
  assert.equal((await attempt(unset.app, { authorization: 'Bearer null' })).statusCode, 401);
  assert.equal((await attempt(unset.app, { authorization: 'Bearer undefined' })).statusCode, 401);
});

test('sync adds registry versions that are missing and marks deprecated ones', async (t) => {
  const packument = {
    distTags: { latest: '1.1.0', next: '2.0.0-beta.1' },
    versions: [
      { version: '1.0.0', deprecated: true, publishedAt: '2026-01-02T10:00:00.000Z', gitSha: null },
      { version: '1.0.1', deprecated: true, publishedAt: '2026-01-05T10:00:00.000Z', gitSha: 'abc1234' },
      { version: '1.1.0', deprecated: false, publishedAt: '2026-02-03T11:30:00.000Z', gitSha: null },
      { version: '2.0.0-alpha.1', deprecated: false, publishedAt: null, gitSha: null },
      { version: '2.0.0-beta.1', deprecated: false, publishedAt: '2026-03-01T00:00:00.000Z', gitSha: null },
      { version: '1.2.0', deprecated: true, publishedAt: '2026-04-01T00:00:00.000Z', gitSha: null },
      { version: '1.3.0', deprecated: true, publishedAt: '2026-05-01T00:00:00.000Z', gitSha: null },
      { version: 'not-semver', deprecated: false, publishedAt: null, gitSha: null },
    ],
  };
  const npm = fakeNpm({ packument });
  const { app, db } = await createTestApp(t, { npm, now: () => new Date('2026-11-25T10:00:00.000Z') });
  const cookies = await login(app);
  seedVersion(db, { version: '1.0.0', status: 'published', notes: 'kept', published_at: '2026-01-02T10:00:00.000Z' });
  seedVersion(db, { version: '1.2.0', status: 'draft' });
  seedVersion(db, { version: '1.3.0', status: 'yanked' });
  seedVersion(db, { version: '0.9.0', status: 'published' });

  const response = await app.inject({ method: 'POST', url: '/api/v1/admin/versions/sync', cookies });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), {
    added: ['2.0.0-beta.1', '2.0.0-alpha.1', '1.1.0', '1.0.1'],
    updated: ['1.0.0'],
    unreachable: false,
  });
  assert.equal(npm.calls.packument, 1);

  const list = (await app.inject({ url: '/api/v1/admin/versions', cookies })).json().versions;
  const byVersion = Object.fromEntries(list.map((item) => [item.version, item]));
  assert.deepEqual(
    list.map((item) => [item.version, item.channel, item.status]),
    [
      ['2.0.0-beta.1', 'next', 'published'],
      ['2.0.0-alpha.1', 'next', 'published'],
      ['1.3.0', 'latest', 'yanked'],
      ['1.2.0', 'latest', 'draft'],
      ['1.1.0', 'latest', 'published'],
      ['1.0.1', 'latest', 'deprecated'],
      ['1.0.0', 'latest', 'deprecated'],
      ['0.9.0', 'latest', 'published'],
    ],
  );
  assert.equal(byVersion['1.1.0'].publishedAt, '2026-02-03T11:30:00.000Z');
  assert.equal(byVersion['2.0.0-alpha.1'].publishedAt, '2026-11-25T10:00:00.000Z', 'falls back to now without a registry time');
  assert.equal(byVersion['1.0.1'].gitSha, 'abc1234');
  assert.equal(byVersion['1.0.0'].notes, 'kept');

  assert.deepEqual(auditRows(db), [{
    action: 'versions.sync',
    target: 'procedural-gems',
    metadata: { actor: 'admin', added: ['1.0.1', '1.1.0', '2.0.0-alpha.1', '2.0.0-beta.1'], updated: ['1.0.0'] },
  }]);

  const second = await app.inject({ method: 'POST', url: '/api/v1/admin/versions/sync', cookies });
  assert.deepEqual(second.json(), { added: [], updated: [], unreachable: false });
  assert.equal(auditRows(db).length, 1);
});

test('sync reports an unreachable registry without changing anything', async (t) => {
  const { app, db } = await createTestApp(t, { npm: fakeNpm({ packument: null }) });
  const cookies = await login(app);
  seedVersion(db, { version: '1.0.0', status: 'published' });

  const response = await app.inject({ method: 'POST', url: '/api/v1/admin/versions/sync', cookies });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { added: [], updated: [], unreachable: true });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM versions').get().n, 1);
  assert.equal(auditRows(db).length, 0);
});

test('a dist-tag overrides the prerelease rule when sync picks a channel', async (t) => {
  const npm = fakeNpm({
    packument: {
      distTags: { latest: '3.0.0-rc.1', next: '3.1.0' },
      versions: [
        { version: '3.0.0-rc.1', deprecated: false, publishedAt: null, gitSha: null },
        { version: '3.1.0', deprecated: false, publishedAt: null, gitSha: null },
      ],
    },
  });
  const { app } = await createTestApp(t, { npm });
  const cookies = await login(app);
  await app.inject({ method: 'POST', url: '/api/v1/admin/versions/sync', cookies });

  const list = (await app.inject({ url: '/api/v1/admin/versions', cookies })).json().versions;
  assert.deepEqual(list.map((item) => [item.version, item.channel]), [['3.1.0', 'next'], ['3.0.0-rc.1', 'latest']]);
});
