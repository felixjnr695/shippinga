import type { PoolConnection } from 'mysql2/promise';
import { queryOne, execute } from '../db/pool';

export interface CustomerInput {
  name?: string | null;
  company?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  region?: string | null;
  postalCode?: string | null;
  country?: string | null;
}

/** Find a customer by email, or create a lightweight record. Never duplicates by email. */
export async function findOrCreateCustomerByEmail(input: CustomerInput, conn?: PoolConnection): Promise<number | null> {
  const email = input.email ? String(input.email).trim() : '';
  if (!email) return null;
  const run = conn
    ? async (sql: string, params: unknown[]) => {
        const [rows] = await conn.query(sql, params);
        return rows as Record<string, unknown>[];
      }
    : async (sql: string, params: unknown[]) => {
        const rows = await queryOne<Record<string, unknown>>(sql, params);
        return rows ? [rows] : [];
      };

  const existing = await run('SELECT id FROM customers WHERE email = ? ORDER BY id ASC LIMIT 1', [email]);
  if (existing.length) return Number(existing[0].id);

  const insertSql = `INSERT INTO customers (name, company, email, phone, address, city, region, postal_code, country, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`;
  const params = [
    input.name || 'Unnamed',
    input.company || null,
    email,
    input.phone || null,
    input.address || null,
    input.city || null,
    input.region || null,
    input.postalCode || null,
    input.country || null,
  ];
  if (conn) {
    const [res] = await conn.execute(insertSql, params);
    return Number((res as { insertId: number }).insertId);
  }
  const res = await execute(insertSql, params);
  return res.insertId;
}
