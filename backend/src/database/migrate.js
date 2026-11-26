import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { query, exec, closeDb } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function runMigrations() {
  console.log('--- Running Migrations ---');
  // Create migrations table if not exists
  await exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) NOT NULL UNIQUE,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const appliedRows = await query('SELECT name FROM _migrations');
  const applied = new Set(appliedRows.rows.map(r => r.name));

  const migrationsDir = path.resolve(__dirname, 'migrations');
  const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();

  for (const file of files) {
    if (!applied.has(file)) {
      console.log(`Applying migration: ${file}...`);
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await exec(sql);
      await query('INSERT INTO _migrations (name) VALUES ($1)', [file]);
      console.log(`Migration ${file} applied successfully.`);
    } else {
      console.log(`Migration ${file} already applied.`);
    }
  }
  console.log('--- Migrations Complete ---');
}

// Run standalone if executed directly
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then(async () => {
      await closeDb();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Migration failed:', err);
      await closeDb();
      process.exit(1);
    });
}
