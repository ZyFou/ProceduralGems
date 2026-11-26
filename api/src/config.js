import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const SERVICE_NAME = 'procedural-gems-api';
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'];
const NPM_NAME = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

// Development-only fallbacks. Production refuses to start without real values.
const DEVELOPMENT_ADMIN_PASSWORD = 'gems-dev';
const DEVELOPMENT_SESSION_SECRET = 'gems-development-session-secret-not-for-production';
const DEVELOPMENT_PRIVACY_SECRET = 'gems-development-privacy-secret-not-for-production';

/**
 * Loads `api/.env` (or the file named by ENV_FILE) into process.env when it exists. Real env vars win.
 * ENV_FILE lets production keep the secrets outside the folder the deploy user can write to.
 */
export function loadEnvFile(path = process.env.ENV_FILE || join(apiRoot, '.env')) {
  if (!existsSync(path)) return false;
  process.loadEnvFile(path);
  return true;
}

function readers(env) {
  const raw = (name) => {
    const value = env[name];
    return value == null || value === '' ? undefined : String(value);
  };

  return {
    text: (name, fallback) => raw(name) ?? fallback,
    integer(name, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
      const value = raw(name);
      const number = value === undefined ? fallback : /^\d+$/.test(value) ? Number(value) : NaN;
      if (!Number.isInteger(number) || number < min || number > max) {
        throw new Error(`${name} must be an integer between ${min} and ${max}`);
      }
      return number;
    },
    boolean(name, fallback = false) {
      const value = raw(name);
      if (value === undefined) return fallback;
      if (value === 'true' || value === '1') return true;
      if (value === 'false' || value === '0') return false;
      throw new Error(`${name} must be true or false`);
    },
    list(name, fallback = []) {
      const value = raw(name);
      if (value === undefined) return fallback;
      return value.split(',').map((item) => item.trim()).filter(Boolean);
    },
    choice(name, fallback, values) {
      const value = (raw(name) ?? fallback).toLowerCase();
      if (!values.includes(value)) throw new Error(`${name} must be one of: ${values.join(', ')}`);
      return value;
    },
  };
}

function origin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`FRONTEND_ORIGINS contains an invalid origin: ${value}`);
  }
  if (url.origin === 'null') throw new Error(`FRONTEND_ORIGINS contains an invalid origin: ${value}`);
  return url.origin;
}

function serviceVersion() {
  return JSON.parse(readFileSync(join(apiRoot, 'package.json'), 'utf8')).version;
}

export function loadConfig(env = process.env) {
  const read = readers(env);
  const environment = read.text('NODE_ENV', 'development');
  const production = environment === 'production';

  const dbPath = read.text('DB_PATH', './storage/gems.db');
  const npmPackage = read.text('NPM_PACKAGE', 'procedural-gems');
  if (!NPM_NAME.test(npmPackage)) throw new Error('NPM_PACKAGE must be a valid npm package name');

  const config = Object.freeze({
    environment,
    service: Object.freeze({ name: SERVICE_NAME, version: serviceVersion() }),
    host: read.text('API_HOST', '0.0.0.0'),
    port: read.integer('API_PORT', 6072, { max: 65535 }),
    logLevel: read.choice('LOG_LEVEL', 'info', LOG_LEVELS),
    trustProxy: read.boolean('TRUST_PROXY', production),
    bodyLimit: 64 * 1024,
    dbPath: dbPath === ':memory:' || isAbsolute(dbPath) ? dbPath : resolve(apiRoot, dbPath),
    frontendOrigins: Object.freeze([...new Set(read.list('FRONTEND_ORIGINS', ['http://localhost:6071']).map(origin))]),
    adminPassword: read.text('ADMIN_PASSWORD', DEVELOPMENT_ADMIN_PASSWORD),
    releaseToken: read.text('RELEASE_TOKEN', null),
    session: Object.freeze({
      cookieName: 'gems_admin',
      secret: read.text('SESSION_SECRET', DEVELOPMENT_SESSION_SECRET),
      ttlHours: read.integer('SESSION_TTL_HOURS', 12, { max: 24 * 30 }),
      secureCookie: read.boolean('COOKIE_SECURE', production),
    }),
    privacyHashSecret: read.text('PRIVACY_HASH_SECRET', DEVELOPMENT_PRIVACY_SECRET),
    npmPackage,
    eventRetentionDays: read.integer('EVENT_RETENTION_DAYS', 400, { max: 3650 }),
  });

  if (production) {
    if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 12) {
      throw new Error('ADMIN_PASSWORD must be at least 12 characters in production');
    }
    if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
      throw new Error('SESSION_SECRET must be at least 32 characters in production');
    }
    if (!env.PRIVACY_HASH_SECRET || env.PRIVACY_HASH_SECRET.length < 32) {
      throw new Error('PRIVACY_HASH_SECRET must be at least 32 characters in production');
    }
    if (!config.session.secureCookie) {
      throw new Error('COOKIE_SECURE must be true in production');
    }
    if (!env.FRONTEND_ORIGINS || config.frontendOrigins.length === 0) {
      throw new Error('FRONTEND_ORIGINS must contain at least one trusted origin in production');
    }
    if (config.releaseToken && config.releaseToken.length < 32) {
      throw new Error('RELEASE_TOKEN must be at least 32 characters in production (or left empty)');
    }
  }

  return config;
}
