import { Router } from 'express';
import { asyncHandler } from '../lib/errors';
import { query, queryOne } from '../db/pool';
import { parsePagination, likeTerm } from '../lib/http';
import { toMysqlUtc } from '../lib/datetime';

const router = Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset } = parsePagination(req);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    const q = String(req.query.q || '').trim();
    if (q) {
      const term = likeTerm(q);
      where.push('(a.action LIKE ? OR a.actor_email LIKE ? OR a.entity_type LIKE ? OR CAST(a.entity_id AS CHAR) LIKE ?)');
      params.push(term, term, term, term);
    }
    if (req.query.action) {
      where.push('a.action = ?');
      params.push(String(req.query.action));
    }
    if (req.query.entityType) {
      where.push('a.entity_type = ?');
      params.push(String(req.query.entityType));
    }
    if (req.query.actor) {
      where.push('a.actor_email = ?');
      params.push(String(req.query.actor));
    }
    if (req.query.from) {
      where.push('a.created_at >= ?');
      params.push(toMysqlUtc(req.query.from));
    }
    if (req.query.to) {
      where.push('a.created_at <= ?');
      params.push(toMysqlUtc(req.query.to));
    }
    const whereSql = where.join(' AND ');
    const count = await queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM audit_logs a WHERE ${whereSql}`, params);
    const rows = await query<Record<string, any>>(
      `SELECT a.*, u.name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
       WHERE ${whereSql} ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    res.json({
      items: rows.map((r) => ({
        id: Number(r.id),
        actorId: r.actor_id === null ? null : Number(r.actor_id),
        actorEmail: r.actor_email,
        actorName: r.actor_name ?? null,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id === null ? null : Number(r.entity_id),
        context: safeParse(r.context),
        ip: r.ip,
        createdAt: r.created_at,
      })),
      page,
      pageSize,
      total: Number(count?.total ?? 0),
    });
  }),
);

function safeParse(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export default router;
