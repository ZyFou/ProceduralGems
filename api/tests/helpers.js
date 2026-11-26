import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDatabase, runMigrations } from '../src/db.js';
import { createVersion } from '../src/versions.js';

export const ORIGIN = 'http://localhost:6071';
export const RELEASE_TOKEN = 'test-release-token';
export const ADMIN_PASSWORD = 'gems-dev';
export const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Gecko/20100101 Firefox/140.0';

export function testConfig(env = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    DB_PATH: ':memory:',
    LOG_LEVEL: 'silent',
    FRONTEND_ORIGINS: ORIGIN,
    RELEASE_TOKEN,
    ...env,
  });
}

/** An npm client that never touches the network. */
export function fakeNpm({ downloads = null, packument = null } = {}) {
  const calls = { downloads: 0, packument: 0 };
  return {
    packageName: 'procedural-gems',
    calls,
    async downloads() {
      calls.downloads += 1;
      return downloads;
    },
    async packument() {
      calls.packument += 1;
      return packument;
    },
  };
}

/** Builds an app on a fresh in-memory database and closes both after the test. */
export async function createTestApp(t, { env, npm = fakeNpm(), now } = {}) {
  const config = testConfig(env);
  const db = openDatabase(':memory:');
  runMigrations(db);
  const app = await buildApp({ config, db, npm, now });
  t.after(async () => {
    await app.close();
    db.close();
  });
  return { app, db, config, npm };
}

/** Signs in and returns the cookies to pass to `app.inject({ cookies })`. */
export async function login(app, password = ADMIN_PASSWORD) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/login',
    payload: { password },
  });
  if (response.statusCode !== 200) throw new Error(`login failed with ${response.statusCode}`);
  const cookie = response.cookies.find((item) => item.name === 'gems_admin');
  return { gems_admin: cookie.value };
}

export function seedVersion(db, fields, now = '2026-01-01T00:00:00.000Z') {
  return createVersion(db, fields, now);
}

export const auditRows = (db) => db.prepare('SELECT action, target, metadata FROM audit_log ORDER BY id').all()
  .map((row) => ({ action: row.action, target: row.target, metadata: JSON.parse(row.metadata) }));
