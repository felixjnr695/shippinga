import { Router } from 'express';
import { z } from 'zod';
import { execute, query, queryOne, withTransaction } from '../db/pool';
import { ApiError, asyncHandler } from '../lib/errors';
import { parseBody, parsePagination, likeTerm } from '../lib/http';
import { SHIPMENT_STATUSES } from '../lib/constants';
import { toMysqlUtc } from '../lib/datetime';
import { writeAudit } from '../lib/audit';
import { clientIp } from '../lib/auth';
import type { AuthedRequest } from '../middleware/auth';
import { mapEvent } from './shipments';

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
      where.push('(e.title LIKE ? OR e.status LIKE ? OR e.location_name LIKE ? OR s.tracking_reference LIKE ?)');
      params.push(term, term, term, term);
    }
    if (req.query.shipmentId) {
      where.push('e.shipment_id = ?');
      params.push(Number(req.query.shipmentId));
    }
    if (req.query.status && SHIPMENT_STATUSES.includes(String(req.query.status) as never)) {
      where.push('e.status = ?');
      params.push(String(req.query.status));
    }
    if (String(req.query.publicOnly || '') === '1') where.push('e.is_public = 1');
    if (String(req.query.includeSuperseded || '') !== '1') where.push('e.is_active = 1');
    if (req.query.from) {
      where.push('e.event_at >= ?');
      params.push(toMysqlUtc(req.query.from));
    }
    if (req.query.to) {
      where.push('e.event_at <= ?');
      params.push(toMysqlUtc(req.query.to));
    }
    const whereSql = where.join(' AND ');
    const count = await queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM tracking_events e JOIN shipments s ON s.id = e.shipment_id WHERE ${whereSql}`,
      params,
    );
    const rows = await query<Record<string, any>>(
      `SELECT e.*, u.name AS created_by_name, s.tracking_reference
       FROM tracking_events e JOIN shipments s ON s.id = e.shipment_id LEFT JOIN users u ON u.id = e.created_by
       WHERE ${whereSql} ORDER BY e.event_at DESC, e.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    res.json({
      items: rows.map((r) => ({ ...mapEvent(r), trackingReference: r.tracking_reference })),
      page,
      pageSize,
      total: Number(count?.total ?? 0),
    });
  }),
);

router.patch(
  '/:id/publish',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(z.object({ isPublic: z.boolean() }), req.body);
    const event = await queryOne<Record<string, any>>('SELECT * FROM tracking_events WHERE id = ?', [id]);
    if (!event) throw ApiError.notFound('Tracking event not found');
    if (!Number(event.is_active)) throw ApiError.conflict('A superseded event cannot be published');
    const user = (req as AuthedRequest).user;
    await execute('UPDATE tracking_events SET is_public = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?', [body.isPublic ? 1 : 0, id]);
    await writeAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: body.isPublic ? 'tracking_event_published' : 'tracking_event_unpublished',
      entityType: 'tracking_event',
      entityId: id,
      context: { shipmentId: Number(event.shipment_id) },
      ip: clientIp(req),
    });
    res.json({ ok: true, isPublic: body.isPublic });
  }),
);

const correctionSchema = z.object({
  status: z.enum(SHIPMENT_STATUSES),
  title: z.string().trim().min(1, 'A customer-facing title is required').max(180),
  description: z.string().trim().max(4000).optional().default(''),
  eventAt: z.string().min(1, 'Event date and time is required'),
  locationName: z.string().trim().max(180).optional().default(''),
  locationAddress: z.string().trim().max(255).optional().default(''),
  latitude: z.union([z.number(), z.string(), z.null()]).optional(),
  longitude: z.union([z.number(), z.string(), z.null()]).optional(),
  isPublic: z.boolean().optional(),
  internalNote: z.string().trim().max(4000).optional().default(''),
  reason: z.string().trim().min(1, 'Explain why this event is being corrected').max(255),
});

function coords(latRaw: unknown, lngRaw: unknown) {
  const latStr = latRaw === null || latRaw === undefined ? '' : String(latRaw).trim();
  const lngStr = lngRaw === null || lngRaw === undefined ? '' : String(lngRaw).trim();
  if (!latStr && !lngStr) return { latitude: null as number | null, longitude: null as number | null };
  if (!latStr || !lngStr) throw ApiError.unprocessable('Provide both latitude and longitude, or neither');
  const latitude = Number(latStr);
  const longitude = Number(lngStr);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) throw ApiError.unprocessable('Latitude must be between -90 and 90');
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) throw ApiError.unprocessable('Longitude must be between -180 and 180');
  return { latitude: Number(latitude.toFixed(7)), longitude: Number(longitude.toFixed(7)) };
}

router.post(
  '/:id/correct',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const data = parseBody(correctionSchema, req.body);
    const user = (req as AuthedRequest).user;
    const newId = await withTransaction(async (conn) => {
      const [rows] = await conn.query('SELECT * FROM tracking_events WHERE id = ? FOR UPDATE', [id]);
      const original = (rows as Record<string, any>[])[0];
      if (!original) throw ApiError.notFound('Tracking event not found');
      if (!Number(original.is_active) || original.superseded_by_id) throw ApiError.conflict('This event has already been superseded');
      const c = coords(data.latitude, data.longitude);
      const [shipRows] = await conn.query('SELECT tracking_reference FROM shipments WHERE id = ?', [original.shipment_id]);
      const reference = (shipRows as Record<string, any>[])[0]?.tracking_reference;
      const isPublic = data.isPublic === undefined ? Boolean(Number(original.is_public)) : data.isPublic;
      const [result] = await conn.execute(
        `INSERT INTO tracking_events (shipment_id, status, title, description, event_at, location_name, location_address, latitude, longitude, is_public, internal_note, correction_reason, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [
          original.shipment_id,
          data.status,
          data.title,
          data.description || null,
          toMysqlUtc(data.eventAt),
          data.locationName || null,
          data.locationAddress || null,
          c.latitude,
          c.longitude,
          isPublic ? 1 : 0,
          data.internalNote || null,
          data.reason,
          user.id,
        ],
      );
      const insertedId = Number((result as { insertId: number }).insertId);
      await conn.execute('UPDATE tracking_events SET is_active = 0, superseded_by_id = ?, correction_reason = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?', [insertedId, data.reason, id]);
      await conn.execute('UPDATE shipments SET status = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?', [data.status, original.shipment_id]);
      await writeAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: 'tracking_event_corrected',
        entityType: 'tracking_event',
        entityId: insertedId,
        context: { supersededEventId: id, shipmentId: Number(original.shipment_id), trackingReference: reference, reason: data.reason },
        ip: clientIp(req),
        conn,
      });
      return insertedId;
    });
    const row = await queryOne<Record<string, any>>('SELECT * FROM tracking_events WHERE id = ?', [newId]);
    res.status(201).json({ event: mapEvent(row!) });
  }),
);

export default router;
