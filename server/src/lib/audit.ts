import type { PoolConnection } from 'mysql2/promise';
import { execute, type Row } from '../db/pool';
import { clientIp } from '../lib/auth';
import type { Request } from 'express';

export interface AuditInput {
  actorId?: number | null;
  actorEmail?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: number | null;
  context?: unknown;
  ip?: string;
  conn?: PoolConnection;
}

export async function writeAudit(input: AuditInput): Promise<void> {
  const contextJson = input.context === undefined ? null : JSON.stringify(input.context);
  const params = [
    input.actorId ?? null,
    input.actorEmail ?? null,
    input.action,
    input.entityType ?? null,
    input.entityId ?? null,
    contextJson,
    input.ip ?? null,
  ];
  const sql = `INSERT INTO audit_logs (actor_id, actor_email, action, entity_type, entity_id, context, ip, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`;
  if (input.conn) {
    await input.conn.execute(sql, params);
  } else {
    await execute(sql, params);
  }
}

/** Convenience for route handlers: derive actor + IP from the request. */
export function auditFromRequest(req: Request, data: Omit<AuditInput, 'actorId' | 'actorEmail' | 'ip'>): Promise<void> {
  const user = (req as unknown as { user?: { id: number; email: string } }).user;
  return writeAudit({
    ...data,
    actorId: user?.id ?? null,
    actorEmail: user?.email ?? null,
    ip: clientIp(req),
  });
}

export function diffFields(before: Row, after: Row, fields: string[]): Record<string, { from: unknown; to: unknown }> {
  const diff: Record<string, { from: unknown; to: unknown }> = {};
  for (const f of fields) {
    const a = before[f];
    const b = after[f];
    if (String(a ?? '') !== String(b ?? '')) diff[f] = { from: a ?? null, to: b ?? null };
  }
  return diff;
}
