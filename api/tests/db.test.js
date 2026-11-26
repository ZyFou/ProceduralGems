import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openDatabase, runMigrations, transaction } from '../src/db.js';

test('migrations create the schema once and are skipped afterwards', (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());

  assert.deepEqual(runMigrations(db), ['0001_init.sql']);
  assert.deepEqual(runMigrations(db), []);

  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all()
    .map((row) => row.name);
  assert.deepEqual(tables, ['audit_log', 'events', 'schema_migrations', 'versions']);

  const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'events' ORDER BY name").all()
    .map((row) => row.name);
  assert.deepEqual(indexes, ['events_day', 'events_kind_day', 'events_name_day']);

  const applied = db.prepare('SELECT name, checksum FROM schema_migrations').all();
  assert.equal(applied.length, 1);
  assert.match(applied[0].checksum, /^[0-9a-f]{64}$/);
});

test('an applied migration that was edited is refused, whatever its line endings', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'gems-migrations-'));
  const db = openDatabase(':memory:');
  t.after(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  const file = join(directory, '0001_one.sql');
  writeFileSync(file, 'CREATE TABLE one (id INTEGER PRIMARY KEY);\n');
  assert.deepEqual(runMigrations(db, { directory }), ['0001_one.sql']);

  writeFileSync(file, 'CREATE TABLE one (id INTEGER PRIMARY KEY);\r\n');
  assert.deepEqual(runMigrations(db, { directory }), [], 'CRLF and LF checksum the same');

  writeFileSync(file, 'CREATE TABLE one (id INTEGER PRIMARY KEY, extra TEXT);\n');
  assert.throws(() => runMigrations(db, { directory }), /0001_one\.sql has been modified/);
});

test('a failing migration leaves nothing behind', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'gems-migrations-'));
  const db = openDatabase(':memory:');
  t.after(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  writeFileSync(join(directory, '0001_bad.sql'), 'CREATE TABLE good (id INTEGER);\nCREATE TABLE broken (;\n');
  assert.throws(() => runMigrations(db, { directory }));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'good'").get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM schema_migrations').get().n, 0);
});

test('transaction rolls back when the work throws', (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE things (name TEXT)');

  assert.equal(transaction(db, () => {
    db.prepare('INSERT INTO things VALUES (?)').run('kept');
    return 'done';
  }), 'done');
  assert.throws(() => transaction(db, () => {
    db.prepare('INSERT INTO things VALUES (?)').run('dropped');
    throw new Error('boom');
  }), /boom/);
  assert.deepEqual(db.prepare('SELECT name FROM things').all().map((row) => row.name), ['kept']);
});
