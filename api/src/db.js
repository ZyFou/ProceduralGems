import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { apiRoot } from './config.js';

export const migrationsDirectory = join(apiRoot, 'migrations');

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  // In-memory databases report "memory" here and simply ignore WAL.
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA synchronous = NORMAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  return db;
}

/** Runs `work` in one write transaction; rolls back if it throws. */
export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/**
 * Applies every `NNNN_*.sql` file in order, once. Each applied file is
 * checksummed so a later edit to an applied migration is refused.
 */
export function runMigrations(db, { directory = migrationsDirectory, log = () => {} } = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       TEXT PRIMARY KEY NOT NULL,
      checksum   TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    ) STRICT
  `);

  const files = readdirSync(directory)
    .filter((name) => /^\d+.*\.sql$/.test(name))
    .sort((a, b) => a.localeCompare(b));
  const applied = [];

  for (const name of files) {
    // Checksum the LF form so a Windows checkout and a Linux server agree.
    const sql = readFileSync(join(directory, name), 'utf8').replace(/\r\n/g, '\n');
    const checksum = createHash('sha256').update(sql).digest('hex');
    const existing = db.prepare('SELECT checksum FROM schema_migrations WHERE name = ?').get(name);
    if (existing) {
      if (existing.checksum !== checksum) throw new Error(`Applied migration ${name} has been modified`);
      log(`skip  ${name}`);
      continue;
    }
    log(`apply ${name}`);
    transaction(db, () => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (name, checksum) VALUES (?, ?)').run(name, checksum);
    });
    applied.push(name);
  }

  return applied;
}
