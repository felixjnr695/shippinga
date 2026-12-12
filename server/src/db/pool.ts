import mysql, { type Pool, type PoolConnection } from 'mysql2/promise';
import { config } from '../config';

let pool: Pool | null = null;

export function getPool(): Pool {
  if (pool) return pool;
  const base = {
    waitForConnections: true,
    connectionLimit: config.db.connectionLimit,
    queueLimit: 0,
    timezone: 'Z' as const,
    dateStrings: true as const,
    decimalNumbers: false as const,
    charset: 'utf8mb4',
    supportBigNumbers: true as const,
    bigNumberStrings: false as const,
  };
  pool = config.db.url
    ? mysql.createPool({ uri: config.db.url, ...base })
    : mysql.createPool({
        host: config.db.host,
        port: config.db.port,
        user: config.db.user,
        password: config.db.password,
        database: config.db.database,
        ...base,
      });
  return pool;
}

/**
 * All datetimes are stored and compared in UTC via SQL (UTC_TIMESTAMP / DATE),
 * and the driver converts with `timezone: 'Z'`, so no per-connection session
 * tweak is required. Kept as a hook for future connection initialisation.
 */
export function initPoolTimezone(): void {
  getPool();
}

export type Row = Record<string, unknown>;

export async function query<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  const [rows] = await getPool().query(sql, params);
  return rows as T[];
}

export async function queryOne<T = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows.length ? rows[0] : null;
}

export async function execute(sql: string, params: unknown[] = []): Promise<{ insertId: number; affectedRows: number }> {
  const [res] = await getPool().execute(sql, params as never[]);
  const r = res as { insertId?: number; affectedRows?: number };
  return { insertId: Number(r.insertId ?? 0), affectedRows: Number(r.affectedRows ?? 0) };
}

export async function withTransaction<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      /* ignore */
    }
    throw err;
  } finally {
    conn.release();
  }
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
