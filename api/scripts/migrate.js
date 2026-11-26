import { loadConfig, loadEnvFile } from '../src/config.js';
import { openDatabase, runMigrations } from '../src/db.js';

loadEnvFile();
const config = loadConfig();
const db = openDatabase(config.dbPath);

try {
  runMigrations(db, { log: (line) => console.log(line) });
  console.log(`Database is up to date (${config.dbPath}).`);
} finally {
  db.close();
}
