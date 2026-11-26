import { compareSemver, parseSemver, sortNewestFirst } from './semver.js';

export const CHANNELS = ['latest', 'next'];
export const STATUSES = ['draft', 'published', 'deprecated', 'yanked'];
export const PUBLIC_STATUSES = ['published', 'deprecated'];

const COLUMNS = 'version, channel, status, notes, git_sha, size_bytes, gzip_bytes, published_at, created_at, updated_at';
const EDITABLE = ['channel', 'status', 'notes', 'git_sha', 'size_bytes', 'gzip_bytes', 'published_at'];

/** Prereleases go to `next`; everything else to `latest`. */
export const defaultChannel = (version) => (parseSemver(version)?.prerelease.length ? 'next' : 'latest');

/** All rows, newest first by SemVer. */
export function listVersions(db) {
  return sortNewestFirst(db.prepare(`SELECT ${COLUMNS} FROM versions`).all(), (row) => row.version);
}

export function getVersion(db, version) {
  return db.prepare(`SELECT ${COLUMNS} FROM versions WHERE version = ?`).get(version) ?? null;
}

export function createVersion(db, fields, now) {
  const row = {
    version: fields.version,
    channel: fields.channel ?? defaultChannel(fields.version),
    status: fields.status ?? 'draft',
    notes: fields.notes ?? '',
    git_sha: fields.git_sha ?? null,
    size_bytes: fields.size_bytes ?? null,
    gzip_bytes: fields.gzip_bytes ?? null,
    published_at: fields.published_at ?? null,
    created_at: now,
    updated_at: now,
  };
  if (row.status === 'published' && !row.published_at) row.published_at = now;
  db.prepare(
    `INSERT INTO versions (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.version, row.channel, row.status, row.notes, row.git_sha,
    row.size_bytes, row.gzip_bytes, row.published_at, row.created_at, row.updated_at,
  );
  return row;
}

/**
 * Applies `changes` to an existing row. Returns the resulting row and the
 * names of the columns that really changed (empty when nothing did).
 */
export function updateVersion(db, current, changes, now) {
  const next = { ...current };
  for (const column of EDITABLE) {
    if (changes[column] !== undefined) next[column] = changes[column];
  }
  // Publishing a version that has no publish date stamps it now.
  if (next.status === 'published' && !next.published_at) next.published_at = now;

  const changed = EDITABLE.filter((column) => next[column] !== current[column]);
  if (changed.length === 0) return { row: current, changed };

  next.updated_at = now;
  db.prepare(
    `UPDATE versions
        SET channel = ?, status = ?, notes = ?, git_sha = ?, size_bytes = ?,
            gzip_bytes = ?, published_at = ?, updated_at = ?
      WHERE version = ?`,
  ).run(
    next.channel, next.status, next.notes, next.git_sha, next.size_bytes,
    next.gzip_bytes, next.published_at, next.updated_at, next.version,
  );
  return { row: next, changed };
}

export function deleteVersion(db, version) {
  db.prepare('DELETE FROM versions WHERE version = ?').run(version);
}

/**
 * `latest` is the highest published version on the `latest` channel. `next` is
 * the highest published version on the `next` channel, but only while it is
 * still ahead of `latest`; a prerelease that has been superseded is not "next".
 */
export function resolveHeads(rowsNewestFirst) {
  const head = (channel) => rowsNewestFirst.find((row) => row.status === 'published' && row.channel === channel) ?? null;
  const latest = head('latest');
  let next = head('next');
  if (latest && next && compareSemver(next.version, latest.version) <= 0) next = null;
  return { latest, next };
}

export const publicVersion = (row) => ({
  version: row.version,
  channel: row.channel,
  status: row.status,
  notes: row.notes,
  gitSha: row.git_sha,
  sizeBytes: row.size_bytes,
  gzipBytes: row.gzip_bytes,
  publishedAt: row.published_at,
});

export const adminVersion = (row) => ({
  ...publicVersion(row),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});
