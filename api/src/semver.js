// A small SemVer 2.0.0 parser and precedence compare (https://semver.org).

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;
const NUMERIC = /^\d+$/;
const MAX_LENGTH = 64;

export function parseSemver(value) {
  if (typeof value !== 'string' || value.length > MAX_LENGTH) return null;
  const match = SEMVER.exec(value);
  if (!match) return null;
  return {
    major: match[1],
    minor: match[2],
    patch: match[3],
    prerelease: match[4] ? match[4].split('.') : [],
    build: match[5] ?? null,
  };
}

export const isSemver = (value) => parseSemver(value) !== null;

// Numeric identifiers never have leading zeros, so the longer one is larger.
// Comparing as strings keeps this exact for numbers beyond 2^53.
function compareNumeric(a, b) {
  if (a.length !== b.length) return a.length < b.length ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareIdentifiers(a, b) {
  const aNumeric = NUMERIC.test(a);
  const bNumeric = NUMERIC.test(b);
  if (aNumeric && bNumeric) return compareNumeric(a, b);
  if (aNumeric !== bNumeric) return aNumeric ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function comparePrerelease(a, b) {
  // A release outranks any of its prereleases.
  if (a.length === 0 || b.length === 0) return (a.length === 0 ? 1 : 0) - (b.length === 0 ? 1 : 0);
  for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
    const result = compareIdentifiers(a[index], b[index]);
    if (result !== 0) return result;
  }
  return Math.sign(a.length - b.length);
}

/** Returns -1, 0 or 1 by SemVer precedence. Build metadata is ignored. */
export function compareSemver(a, b) {
  const left = parseSemver(a);
  const right = parseSemver(b);
  if (!left || !right) throw new TypeError(`Invalid SemVer: ${left ? b : a}`);
  return compareNumeric(left.major, right.major)
    || compareNumeric(left.minor, right.minor)
    || compareNumeric(left.patch, right.patch)
    || comparePrerelease(left.prerelease, right.prerelease);
}

/** Newest first. Versions equal in precedence fall back to string order. */
export function sortNewestFirst(items, versionOf = (item) => item) {
  return [...items].sort((a, b) => {
    const left = versionOf(a);
    const right = versionOf(b);
    return compareSemver(right, left) || (left < right ? 1 : left > right ? -1 : 0);
  });
}
