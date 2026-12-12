import { Router } from 'express';
import { z } from 'zod';
import { execute, query, queryOne } from '../db/pool';
import { ApiError, asyncHandler } from '../lib/errors';
import { parseBody, parsePagination, likeTerm } from '../lib/http';
import { QUOTE_STATUSES } from '../lib/constants';
import { toDateOnly, toMysqlUtc } from '../lib/datetime';
import { writeAudit } from '../lib/audit';
import { clientIp } from '../lib/auth';
import { createShipment } from '../services/shipments';
import type { AuthedRequest } from '../middleware/auth';

const router = Router();

function mapQuote(row: Record<string, any>) {
  return {
    id: Number(row.id),
    reference: row.reference,
    company: row.company,
    name: row.name,
    email: row.email,
    phone: row.phone,
    website: row.website,
    origin: row.origin,
    destination: row.destination,
    shipmentType: row.shipment_type,
    cargoDetails: row.cargo_details,
    notes: row.notes,
    status: row.status,
    source: row.source,
    customerId: row.customer_id === null ? null : Number(row.customer_id),
    convertedShipmentId: row.converted_shipment_id === null ? null : Number(row.converted_shipment_id),
    convertedTrackingReference: row.converted_tracking_reference ?? null,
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
      where.push('(qr.reference LIKE ? OR qr.company LIKE ? OR qr.name LIKE ? OR qr.email LIKE ? OR qr.origin LIKE ? OR qr.destination LIKE ?)');
      params.push(term, term, term, term, term, term);
    }
    if (req.query.status && QUOTE_STATUSES.includes(String(req.query.status) as never)) {
      where.push('qr.status = ?');
      params.push(String(req.query.status));
    }
    if (req.query.from) {
      where.push('qr.created_at >= ?');
      params.push(toMysqlUtc(req.query.from));
    }
    if (req.query.to) {
      where.push('qr.created_at <= ?');
      params.push(toMysqlUtc(req.query.to));
    }
    const whereSql = where.join(' AND ');
    const count = await queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM quote_requests qr WHERE ${whereSql}`, params);
    const rows = await query<Record<string, any>>(
      `SELECT qr.*, s.tracking_reference AS converted_tracking_reference FROM quote_requests qr
       LEFT JOIN shipments s ON s.id = qr.converted_shipment_id WHERE ${whereSql} ORDER BY qr.created_at DESC, qr.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    res.json({ items: rows.map(mapQuote), page, pageSize, total: Number(count?.total ?? 0) });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const row = await queryOne<Record<string, any>>(
      `SELECT qr.*, s.tracking_reference AS converted_tracking_reference FROM quote_requests qr
       LEFT JOIN shipments s ON s.id = qr.converted_shipment_id WHERE qr.id = ?`,
      [id],
    );
    if (!row) throw ApiError.notFound('Quote request not found');
    const followUps = await query<Record<string, any>>(
      `SELECT f.*, u.name AS created_by_name FROM follow_ups f LEFT JOIN users u ON u.id = f.created_by
       WHERE f.entity_type = 'quote' AND f.entity_id = ? ORDER BY f.created_at DESC, f.id DESC`,
      [id],
    );
    const customer = row.customer_id
      ? await queryOne<Record<string, any>>('SELECT id, name, company, email, phone FROM customers WHERE id = ?', [row.customer_id])
      : null;
    res.json({
      quote: mapQuote(row),
      followUps: followUps.map((f) => ({ id: Number(f.id), activityType: f.activity_type, note: f.note, createdBy: f.created_by_name, createdAt: f.created_at })),
      customer,
    });
  }),
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(z.object({ status: z.enum(QUOTE_STATUSES), note: z.string().trim().max(4000).optional() }), req.body);
    const existing = await queryOne<Record<string, any>>('SELECT * FROM quote_requests WHERE id = ?', [id]);
    if (!existing) throw ApiError.notFound('Quote request not found');
    const user = (req as AuthedRequest).user;
    await execute('UPDATE quote_requests SET status = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?', [body.status, id]);
    if (body.note) {
      await execute("INSERT INTO follow_ups (entity_type, entity_id, activity_type, note, created_by, created_at) VALUES ('quote', ?, 'status_change', ?, ?, UTC_TIMESTAMP(3))", [id, body.note, user.id]);
    }
    await writeAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'quote_status_changed',
      entityType: 'quote',
      entityId: id,
      context: { from: existing.status, to: body.status },
      ip: clientIp(req),
    });
    const row = await queryOne<Record<string, any>>('SELECT * FROM quote_requests WHERE id = ?', [id]);
    res.json({ quote: mapQuote(row!) });
  }),
);

router.post(
  '/:id/follow-ups',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const quote = await queryOne('SELECT id FROM quote_requests WHERE id = ?', [id]);
    if (!quote) throw ApiError.notFound('Quote request not found');
    const body = parseBody(
      z.object({ activityType: z.enum(['note', 'call', 'email', 'status_change']).optional().default('note'), note: z.string().trim().min(1, 'Write a note').max(4000) }),
      req.body,
    );
    const user = (req as AuthedRequest).user;
    const result = await execute(
      "INSERT INTO follow_ups (entity_type, entity_id, activity_type, note, created_by, created_at) VALUES ('quote', ?, ?, ?, ?, UTC_TIMESTAMP(3))",
      [id, body.activityType, body.note, user.id],
    );
    await writeAudit({ actorId: user.id, actorEmail: user.email, action: 'quote_follow_up', entityType: 'quote', entityId: id, context: { followUpId: result.insertId }, ip: clientIp(req) });
    res.status(201).json({ ok: true, id: result.insertId });
  }),
);

router.post(
  '/:id/convert',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const quote = await queryOne<Record<string, any>>('SELECT * FROM quote_requests WHERE id = ?', [id]);
    if (!quote) throw ApiError.notFound('Quote request not found');
    if (quote.converted_shipment_id) throw ApiError.conflict('This quote has already been converted to a shipment');
    const body = parseBody(
      z.object({
        recipientName: z.string().trim().min(1, 'Recipient name is required').max(160),
        recipientCompany: z.string().trim().max(160).optional().default(''),
        recipientEmail: z.string().trim().max(255).optional().default(''),
        recipientPhone: z.string().trim().max(60).optional().default(''),
        recipientAddress: z.string().trim().max(255).optional().default(''),
        senderName: z.string().trim().max(160).optional(),
        senderCompany: z.string().trim().max(160).optional(),
        origin: z.string().trim().max(180).optional(),
        destination: z.string().trim().max(180).optional(),
        parcelDescription: z.string().trim().max(4000).optional(),
        parcelType: z.string().trim().max(80).optional().default(''),
        serviceType: z.string().trim().max(120).optional().default(''),
        quantity: z.union([z.number().int().min(0), z.string().regex(/^\d*$/)]).optional(),
        weightKg: z.union([z.string().regex(/^\d*(\.\d{1,3})?$/), z.number().min(0)]).optional(),
      }),
      req.body,
    );
    const origin = (body.origin || quote.origin || '').trim();
    const destination = (body.destination || quote.destination || '').trim();
    if (!origin || !destination) throw ApiError.unprocessable('Origin and destination are required to create a shipment');
    const user = (req as AuthedRequest).user;
    const created = await createShipment(
      {
        senderName: body.senderName || quote.name,
        senderCompany: body.senderCompany || quote.company,
        senderEmail: quote.email,
        senderPhone: quote.phone,
        senderAddress: null,
        recipientName: body.recipientName,
        recipientCompany: body.recipientCompany,
        recipientEmail: body.recipientEmail,
        recipientPhone: body.recipientPhone,
        recipientAddress: body.recipientAddress,
        origin,
        destination,
        parcelDescription: body.parcelDescription || quote.cargo_details,
        parcelType: body.parcelType,
        serviceType: body.serviceType,
        quantity: body.quantity === undefined || body.quantity === '' ? null : Number(body.quantity),
        weightKg: body.weightKg === undefined || body.weightKg === '' ? null : String(body.weightKg),
        customerId: quote.customer_id ? Number(quote.customer_id) : null,
        status: 'created',
      },
      user.id,
    );
    await execute("UPDATE quote_requests SET converted_shipment_id = ?, status = 'accepted', updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [created.id, id]);
    await writeAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'quote_converted',
      entityType: 'quote',
      entityId: id,
      context: { shipmentId: created.id, trackingReference: created.trackingReference },
      ip: clientIp(req),
    });
    await writeAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'shipment_created',
      entityType: 'shipment',
      entityId: created.id,
      context: { trackingReference: created.trackingReference, fromQuote: id },
      ip: clientIp(req),
    });
    res.status(201).json({ shipmentId: created.id, trackingReference: created.trackingReference });
  }),
);

export default router;
