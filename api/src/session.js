import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const TOKEN = /^(\d{1,15})\.([A-Za-z0-9_-]{43})$/;
const comparisonKey = randomBytes(32);

/**
 * Constant-time string comparison. Both sides are reduced to fixed-length
 * digests first, so neither the content nor the length of the secret leaks.
 */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = createHmac('sha256', comparisonKey).update(a).digest();
  const right = createHmac('sha256', comparisonKey).update(b).digest();
  return timingSafeEqual(left, right);
}

/**
 * The signing key is derived from SESSION_SECRET and the admin password, so
 * changing either one invalidates every session that is still out there.
 */
export function deriveSessionKey(secret, adminPassword) {
  return createHmac('sha256', secret).update(`gems-admin-session-key\0${adminPassword}`).digest();
}

function sign(key, expiresAt) {
  return createHmac('sha256', key).update(`gems_admin.v1\0${expiresAt}`).digest();
}

/** Token format: `<expiry in ms since epoch>.<base64url HMAC-SHA256>`. */
export function createSessionToken(key, expiresAt) {
  return `${expiresAt}.${sign(key, expiresAt).toString('base64url')}`;
}

/** Returns the expiry (ms since epoch) of a valid, unexpired token, else null. */
export function verifySessionToken(key, token, now = Date.now()) {
  const match = typeof token === 'string' ? TOKEN.exec(token) : null;
  if (!match) return null;
  const expiresAt = Number(match[1]);
  const signature = Buffer.from(match[2], 'base64url');
  const expected = sign(key, expiresAt);
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) return null;
  return expiresAt > now ? expiresAt : null;
}

/** Extracts the token of an `Authorization: Bearer <token>` header. */
export function bearerToken(header) {
  const match = typeof header === 'string' ? /^Bearer +(\S+)$/i.exec(header.trim()) : null;
  return match ? match[1] : null;
}
