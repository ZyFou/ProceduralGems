import { buildApp } from './app.js';
import { loadConfig, loadEnvFile } from './config.js';
import { openDatabase, runMigrations } from './db.js';

loadEnvFile();
const config = loadConfig();
const db = openDatabase(config.dbPath);

let app;
try {
  const applied = runMigrations(db);
  app = await buildApp({ config, db });
  if (applied.length > 0) app.log.info({ applied }, 'database migrated');
} catch (error) {
  console.error(error);
  db.close();
  process.exit(1);
}

async function shutdown(signal) {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  db.close();
  process.exit(0);
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error(error);
  db.close();
  process.exit(1);
}
