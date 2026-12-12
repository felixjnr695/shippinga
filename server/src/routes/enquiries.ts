import { Router } from 'express';
import { z } from 'zod';
import { execute, query, queryOne } from '../db/pool';
import { ApiError, asyncHandler } from '../lib/errors';
import { parseBody, parsePagination, likeTerm } from '../lib/http';
import { ENQUIRY_STATUSES } from '../lib/constants';
import { toMysqlUtc } from '../lib/datetime';
import { writeAudit } from '../lib/audit';
import { clientIp } from '../lib/auth';
import type { AuthedRequest } from '../middleware/auth';

const router = Router();

function mapEnquiry(row: Record<string, any>) {
  return {
    id: Number(row.id),
    reference: row.reference,
    name: row.name,
    email: row.email,
    company: row.company,
    topic: row.topic,
    message: row.message,
    status: row.status,
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset } = parsePagination(req);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    const q = String(req.query.q || '').trim();
    if (q) {
      const term = likeTerm(q);
      where.push('(ce.reference LIKE ? OR ce.name LIKE ? OR ce.email LIKE ? OR ce.company LIKE ? OR ce.topic LIKE ? OR ce.message LIKE ?)');
      params.push(term, term, term, term, term, term);
    }
    if (req.query.status && ENQUIRY_STATUSES.includes(String(req.query.status) as never)) {
      where.push('ce.status = ?');
      params.push(String(req.query.status));
    }
    if (req.query.from) {
      where.push('ce.created_at >= ?');
      params.push(toMysqlUtc(req.query.from));
    }
    if (req.query.to) {
      where.push('ce.created_at <= ?');
      params.push(toMysqlUtc(req.query.to));
    }
    const whereSql = where.join(' AND ');
    const count = await queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM contact_enquiries ce WHERE ${whereSql}`, params);
    const rows = await query<Record<string, any>>(
      `SELECT ce.* FROM contact_enquiries ce WHERE ${whereSql} ORDER BY ce.created_at DESC, ce.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    res.json({ items: rows.map(mapEnquiry), page, pageSize, total: Number(count?.total ?? 0) });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const row = await queryOne<Record<string, any>>('SELECT * FROM contact_enquiries WHERE id = ?', [id]);
    if (!row) throw ApiError.notFound('Enquiry not found');
    const followUps = await query<Record<string, any>>(
      `SELECT f.*, u.name AS created_by_name FROM follow_ups f LEFT JOIN users u ON u.id = f.created_by
       WHERE f.entity_type = 'enquiry' AND f.entity_id = ? ORDER BY f.created_at DESC, f.id DESC`,
      [id],
    );
    res.json({
      enquiry: mapEnquiry(row),
      followUps: followUps.map((f) => ({ id: Number(f.id), activityType: f.activity_type, note: f.note, createdBy: f.created_by_name, createdAt: f.created_at })),
    });
  }),
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(z.object({ status: z.enum(ENQUIRY_STATUSES), note: z.string().trim().max(4000).optional() }), req.body);
    const existing = await queryOne<Record<string, any>>('SELECT * FROM contact_enquiries WHERE id = ?', [id]);
    if (!existing) throw ApiError.notFound('Enquiry not found');
    const user = (req as AuthedRequest).user;
    await execute('UPDATE contact_enquiries SET status = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?', [body.status, id]);
    if (body.note) {
      await execute("INSERT INTO follow_ups (entity_type, entity_id, activity_type, note, created_by, created_at) VALUES ('enquiry', ?, 'status_change', ?, ?, UTC_TIMESTAMP(3))", [id, body.note, user.id]);
    }
    await writeAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'enquiry_status_changed',
      entityType: 'enquiry',
      entityId: id,
      context: { from: existing.status, to: body.status },
      ip: clientIp(req),
    });
    const row = await queryOne<Record<string, any>>('SELECT * FROM contact_enquiries WHERE id = ?', [id]);
    res.json({ enquiry: mapEnquiry(row!) });
  }),
);

router.post(
  '/:id/follow-ups',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const enquiry = await queryOne('SELECT id FROM contact_enquiries WHERE id = ?', [id]);
    if (!enquiry) throw ApiError.notFound('Enquiry not found');
    const body = parseBody(
      z.object({ activityType: z.enum(['note', 'call', 'email', 'status_change']).optional().default('note'), note: z.string().trim().min(1, 'Write a note').max(4000) }),
      req.body,
    );
    const user = (req as AuthedRequest).user;
    const result = await execute(
      "INSERT INTO follow_ups (entity_type, entity_id, activity_type, note, created_by, created_at) VALUES ('enquiry', ?, ?, ?, ?, UTC_TIMESTAMP(3))",
      [id, body.activityType, body.note, user.id],
    );
    await writeAudit({ actorId: user.id, actorEmail: user.email, action: 'enquiry_follow_up', entityType: 'enquiry', entityId: id, context: { followUpId: result.insertId }, ip: clientIp(req) });
    res.status(201).json({ ok: true, id: result.insertId });
  }),
);

export default router;
