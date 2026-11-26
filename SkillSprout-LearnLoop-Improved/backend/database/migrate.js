/**
 * Versioned, transactional migration runner.
 * Migrations live in ./migrations as NNN_name.js exporting { up(db) }.
 * Applied versions are recorded in schema_migrations, so each file runs exactly once.
 * Run manually with: npm run migrate   (also runs automatically on server start)
 */
const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');

function loadMigrations(dir = path.join(__dirname, 'migrations')) {
  return fs.readdirSync(dir).filter(file => /^\d{3}_.+\.js$/.test(file)).sort()
    .map(file => ({ version: Number(file.slice(0, 3)), name: file.replace(/\.js$/, ''), ...require(path.join(dir, file)) }));
}

function migrate(db, migrations = loadMigrations()) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  const applied = new Set(db.prepare('SELECT version FROM schema_migrations').all().map(row => row.version));
  const seen = new Set();
  const ran = [];
  for (const migration of migrations) {
    if (seen.has(migration.version)) throw new Error(`Duplicate migration version ${migration.version}`);
    seen.add(migration.version);
    if (applied.has(migration.version)) continue;
    db.transaction(() => {
      migration.up(db);
      db.prepare('INSERT INTO schema_migrations (version,name) VALUES (?,?)').run(migration.version, migration.name);
    })();
    logger.info('migration applied', { version: migration.version, name: migration.name });
    ran.push(migration.name);
  }
  return ran;
}

module.exports = { migrate, loadMigrations };

if (require.main === module) {
  require('dotenv').config();
  const db = require('./db');
  console.log('Applied migrations:', db.prepare('SELECT version,name,applied_at FROM schema_migrations ORDER BY version').all());
  db.close();
}
