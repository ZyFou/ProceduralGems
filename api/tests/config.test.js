import assert from 'node:assert/strict';
import { isAbsolute } from 'node:path';
import test from 'node:test';
import { loadConfig } from '../src/config.js';

const production = (overrides = {}) => ({
  NODE_ENV: 'production',
  ADMIN_PASSWORD: 'a-long-admin-password',
  SESSION_SECRET: 's'.repeat(32),
  PRIVACY_HASH_SECRET: 'p'.repeat(32),
  FRONTEND_ORIGINS: 'https://procedural-gems.example',
  ...overrides,
});

test('development falls back to clearly named defaults', () => {
  const config = loadConfig({});
  assert.equal(config.environment, 'development');
  assert.equal(config.host, '0.0.0.0');
  assert.equal(config.port, 6072);
  assert.equal(config.adminPassword, 'gems-dev');
  assert.match(config.session.secret, /development/);
  assert.match(config.privacyHashSecret, /development/);
  assert.equal(config.session.ttlHours, 12);
  assert.equal(config.session.secureCookie, false);
  assert.equal(config.trustProxy, false);
  assert.equal(config.releaseToken, null);
  assert.equal(config.npmPackage, 'procedural-gems');
  assert.equal(config.eventRetentionDays, 400);
  assert.equal(config.bodyLimit, 65536);
  assert.deepEqual(config.frontendOrigins, ['http://localhost:6071']);
  assert.equal(isAbsolute(config.dbPath), true);
  assert.match(config.dbPath, /storage[\\/]gems\.db$/);
  assert.equal(config.service.name, 'procedural-gems-api');
  assert.equal(config.service.version, '0.1.0');
});

test('reads and normalises values from the environment', () => {
  const config = loadConfig({
    API_PORT: '7000',
    DB_PATH: ':memory:',
    FRONTEND_ORIGINS: 'https://a.example/, https://b.example ,https://a.example',
    RELEASE_TOKEN: '',
    TRUST_PROXY: 'true',
    SESSION_TTL_HOURS: '2',
  });
  assert.equal(config.port, 7000);
  assert.equal(config.dbPath, ':memory:');
  assert.deepEqual(config.frontendOrigins, ['https://a.example', 'https://b.example']);
  assert.equal(config.releaseToken, null);
  assert.equal(config.trustProxy, true);
  assert.equal(config.session.ttlHours, 2);
});

test('rejects malformed values', () => {
  assert.throws(() => loadConfig({ API_PORT: '70000' }), /API_PORT/);
  assert.throws(() => loadConfig({ API_PORT: '60x' }), /API_PORT/);
  assert.throws(() => loadConfig({ TRUST_PROXY: 'yes' }), /TRUST_PROXY/);
  assert.throws(() => loadConfig({ FRONTEND_ORIGINS: 'not a url' }), /FRONTEND_ORIGINS/);
  assert.throws(() => loadConfig({ NPM_PACKAGE: 'Not/Valid/Name' }), /NPM_PACKAGE/);
  assert.throws(() => loadConfig({ LOG_LEVEL: 'loud' }), /LOG_LEVEL/);
});

test('production accepts a complete configuration', () => {
  const config = loadConfig(production());
  assert.equal(config.session.secureCookie, true);
  assert.equal(config.trustProxy, true);
});

test('production refuses weak or missing secrets', () => {
  assert.throws(() => loadConfig(production({ ADMIN_PASSWORD: undefined })), /ADMIN_PASSWORD/);
  assert.throws(() => loadConfig(production({ ADMIN_PASSWORD: 'short' })), /ADMIN_PASSWORD/);
  assert.throws(() => loadConfig(production({ SESSION_SECRET: 'too-short' })), /SESSION_SECRET/);
  assert.throws(() => loadConfig(production({ PRIVACY_HASH_SECRET: undefined })), /PRIVACY_HASH_SECRET/);
  assert.throws(() => loadConfig(production({ COOKIE_SECURE: 'false' })), /COOKIE_SECURE/);
  assert.throws(() => loadConfig(production({ FRONTEND_ORIGINS: undefined })), /FRONTEND_ORIGINS/);
  assert.throws(() => loadConfig(production({ RELEASE_TOKEN: 'short-token' })), /RELEASE_TOKEN/);
});
