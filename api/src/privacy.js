import { createHmac } from 'node:crypto';

const BOT_USER_AGENT = /bot|crawl|spider|headless/i;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/g;

export function privacyHash(secret, value, scope = 'general') {
  return createHmac('sha256', secret)
    .update(`${scope}\0${String(value ?? '')}`)
    .digest();
}

/**
 * One-way visitor identifier. The scope contains the UTC day, so the same
 * browser produces an unrelated hash tomorrow. Neither the IP address nor the
 * user agent is stored anywhere.
 */
export function visitorHash(secret, { ip, userAgent, day }) {
  const agent = String(userAgent ?? '').slice(0, 512);
  return privacyHash(secret, `${ip || 'unknown'}\0${agent}`, `visitor:${day}`);
}

export const isBot = (userAgent) => BOT_USER_AGENT.test(String(userAgent ?? ''));

/** Do Not Track and Global Privacy Control both mean: do not record this. */
export const hasOptedOut = (headers) => headers.dnt === '1' || headers['sec-gpc'] === '1';

/** Hostname of an http(s) URL, lowercased; null for anything else. */
export function hostnameOf(value) {
  if (typeof value !== 'string' || value === '') return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.hostname.toLowerCase().slice(0, 255) || null;
  } catch {
    return null;
  }
}

/** Keeps only the referrer's hostname, and nothing for visits from our own site. */
export function referrerHost(referrer, ownHosts) {
  const host = hostnameOf(referrer);
  return host && !ownHosts.has(host) ? host : null;
}

/** Query strings and fragments can carry personal data, so they are dropped. */
export function cleanPath(path) {
  return path.split(/[?#]/, 1)[0].replace(CONTROL_CHARACTERS, '').slice(0, 255) || '/';
}
