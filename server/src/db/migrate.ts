import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { config } from '../config';

const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

function connectionOptions(): mysql.ConnectionOptions {
  const base: mysql.ConnectionOptions = {
    multipleStatements: true,
    timezone: 'Z',
    dateStrings: true,
    charset: 'utf8mb4',
  };
  if (config.db.url) return { uri: config.db.url, ...base } as mysql.ConnectionOptions;
  return {
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    ...base,
  };
}

type Migration = { name: string; up: string; down: string | null };

function loadMigrations(): Migration[] {
  if (!fs.existsSync(MIGRATIONS_DIR)) throw new Error(`Migrations directory not found: ${MIGRATIONS_DIR}`);
  const files = fs.readdirSync(MIGRATIONS_DIR);
  const names = Array.from(new Set(files.filter((f) => f.endsWith('.up.sql')).map((f) => f.replace(/\.up\.sql$/, '')))).sort();
  return names.map((name) => {
    const upPath = path.join(MIGRATIONS_DIR, `${name}.up.sql`);
    const downPath = path.join(MIGRATIONS_DIR, `${name}.down.sql`);
    return {
      name,
      up: fs.readFileSync(upPath, 'utf8'),
      down: fs.existsSync(downPath) ? fs.readFileSync(downPath, 'utf8') : null,
    };
  });
}

async function ensureTable(conn: mysql.Connection): Promise<void> {
  await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(255) NOT NULL,
    applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_migrations_name (name)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}

async function appliedNames(conn: mysql.Connection): Promise<string[]> {
  const [rows] = await conn.query('SELECT name FROM schema_migrations ORDER BY id ASC');
  return (rows as { name: string }[]).map((r) => r.name);
}

export async function migrateUp(): Promise<void> {
  const conn = await mysql.createConnection(connectionOptions());
  try {
    await conn.query("SET time_zone = '+00:00'");
    await ensureTable(conn);
    const applied = new Set(await appliedNames(conn));
    const migrations = loadMigrations();
    let ran = 0;
    for (const m of migrations) {
      if (applied.has(m.name)) continue;
      // eslint-disable-next-line no-console
      console.log(`Applying migration ${m.name} ...`);
      await conn.query(m.up);
      await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [m.name]);
      ran += 1;
    }
    // eslint-disable-next-line no-console
    console.log(ran ? `Applied ${ran} migration(s).` : 'Database is up to date.');
  } finally {
    await conn.end();
  }
}

export async function migrateDown(steps = 1): Promise<void> {
  const conn = await mysql.createConnection(connectionOptions());
  try {
    await conn.query("SET time_zone = '+00:00'");
    await ensureTable(conn);
    const migrations = new Map(loadMigrations().map((m) => [m.name, m]));
    for (let i = 0; i < steps; i += 1) {
      const [rows] = await conn.query('SELECT name FROM schema_migrations ORDER BY id DESC LIMIT 1');
      const last = (rows as { name: string }[])[0];
      if (!last) {
        // eslint-disable-next-line no-console
        console.log('Nothing to roll back.');
        return;
      }
      const m = migrations.get(last.name);
      if (!m || !m.down) throw new Error(`No down migration available for ${last.name}`);
      // eslint-disable-next-line no-console
      console.log(`Rolling back ${m.name} ...`);
      await conn.query(m.down);
      await conn.query('DELETE FROM schema_migrations WHERE name = ?', [m.name]);
    }
    // eslint-disable-next-line no-console
    console.log(`Rolled back ${steps} migration(s).`);
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  const cmd = process.argv[2] || 'up';
  const steps = Number(process.argv[3] || 1);
  const run = cmd === 'down' ? migrateDown(steps) : migrateUp();
  run
    .then(() => process.exit(0))
    .catch((err) => {
      // eslint-disable-next-line no-console
      console.error('[migrate] failed:', err);
      process.exit(1);
    });
}
