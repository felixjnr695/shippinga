import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { execute, query, queryOne } from '../db/pool';
import { ApiError, asyncHandler } from '../lib/errors';
import { parseBody } from '../lib/http';
import { enquiryReference, quoteReference } from '../lib/ids';
import { getMapSettings } from '../services/settings';
import { findOrCreateCustomerByEmail } from '../services/crm';
import { buildPublicTracking } from '../services/public-tracking';
import { renderTrackingDocumentByReference } from '../services/tracking-document';

const router = Router();

const publicWriteLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Too many submissions. Please try again in a few minutes.' } },
});

const trackingLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Too many tracking lookups. Please slow down.' } },
});

function idempotencyKey(headers: Record<string, unknown>, body: Record<string, unknown>): string | null {
  const raw = String(headers['idempotency-key'] || body.idempotencyKey || body._idempotency || '').trim();
  if (!raw) return null;
  return raw.slice(0, 64);
}

router.get(
  '/health',
  asyncHandler(async (_req, res) => {
    let db = 'ok';
    try {
      await query('SELECT 1');
    } catch {
      db = 'error';
    }
    res.status(db === 'ok' ? 200 : 503).json({ ok: db === 'ok', status: db === 'ok' ? 'ok' : 'degraded', db, time: new Date().toISOString() });
  }),
);

router.get(
  '/map-config',
  asyncHandler(async (_req, res) => {
    const map = await getMapSettings();
    res.json({
      tileUrl: map.tileUrl,
      attribution: map.attribution,
      defaultLat: map.defaultLat,
      defaultLng: map.defaultLng,
      defaultZoom: map.defaultZoom,
    });
  }),
);

router.get(
  '/tracking/:reference',
  trackingLimiter,
  asyncHandler(async (req, res) => {
    const reference = String(req.params.reference || '').trim().toUpperCase();
    if (!reference || reference.length > 40) throw ApiError.badRequest('Enter a tracking reference');

    const shipment = await queryOne<Record<string, any>>(
      `SELECT id, tracking_reference, origin, destination, status, archived_at, cancelled_at, created_at,
              estimated_delivery_date,
              sender_name, sender_company, sender_email, sender_phone, sender_address,
              sender_city, sender_region, sender_postal_code, sender_country,
              recipient_name, recipient_company, recipient_email, recipient_phone, recipient_address,
              recipient_city, recipient_region, recipient_postal_code, recipient_country,
              parcel_description, parcel_type, quantity, weight_kg,
              package_length_cm, package_width_cm, package_height_cm,
              special_handling, customs_info, declared_value, declared_value_currency, show_declared_value
       FROM shipments WHERE tracking_reference = ? LIMIT 1`,
      [reference],
    );
    if (!shipment || shipment.archived_at) {
      throw new ApiError(404, 'not_found', 'No shipment found for that tracking reference. Check the reference and try again.');
    }

    const events = await query<Record<string, any>>(
      `SELECT id, status, title, description, event_at, location_name, location_address, latitude, longitude
       FROM tracking_events
       WHERE shipment_id = ? AND is_public = 1 AND is_active = 1 AND superseded_by_id IS NULL
       ORDER BY event_at ASC, id ASC`,
      [shipment.id],
    );

    res.json({ shipment: buildPublicTracking(shipment, events) });
  }),
);

router.get(
  '/tracking/:reference/document.pdf',
  trackingLimiter,
  asyncHandler(async (req, res) => {
    const reference = String(req.params.reference || '').trim().toUpperCase();
    if (!reference || reference.length > 40) throw ApiError.badRequest('Enter a tracking reference');
    const { pdf, filename } = await renderTrackingDocumentByReference(reference);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(pdf);
  }),
);

function digits(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s || null;
}

router.post(
  '/quote',
  publicWriteLimiter,
  asyncHandler(async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const data = parseBody(
      z.object({
        company: z.string().trim().max(160).optional().default(''),
        name: z.string().trim().min(1, 'Name is required').max(160),
        email: z.string().trim().toLowerCase().email('Enter a valid email address').max(255),
        phone: z.string().trim().max(60).optional().default(''),
        website: z.string().trim().max(255).optional().default(''),
        origin: z.string().trim().max(180).optional().default(''),
        destination: z.string().trim().max(180).optional().default(''),
        shipment_type: z.string().trim().max(120).optional().default(''),
        cargo_details: z.string().trim().max(4000).optional().default(''),
        notes: z.string().trim().max(4000).optional().default(''),
      }),
      body,
    );

    const key = idempotencyKey(req.headers as Record<string, unknown>, body);
    if (key) {
      const existing = await queryOne<{ reference: string }>('SELECT reference FROM quote_requests WHERE idempotency_key = ?', [key]);
      if (existing) return res.status(200).json({ ok: true, reference: existing.reference, duplicate: true });
    }

    const customerId = await findOrCreateCustomerByEmail({ name: data.name, company: data.company, email: data.email, phone: data.phone });
    const reference = quoteReference();
    try {
      await execute(
        `INSERT INTO quote_requests (reference, company, name, email, phone, website, origin, destination, shipment_type, cargo_details, notes, status, source, customer_id, idempotency_key, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 'website', ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [
          reference,
          digits(data.company),
          data.name,
          data.email,
          digits(data.phone),
          digits(data.website),
          digits(data.origin),
          digits(data.destination),
          digits(data.shipment_type),
          digits(data.cargo_details),
          digits(data.notes),
          customerId,
          key,
        ],
      );
    } catch (err) {
      if (key && (err as { code?: string }).code === 'ER_DUP_ENTRY') {
        const existing = await queryOne<{ reference: string }>('SELECT reference FROM quote_requests WHERE idempotency_key = ?', [key]);
        if (existing) return res.status(200).json({ ok: true, reference: existing.reference, duplicate: true });
      }
      throw err;
    }
    res.status(201).json({ ok: true, reference });
  }),
);

router.post(
  '/contact',
  publicWriteLimiter,
  asyncHandler(async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const data = parseBody(
      z.object({
        name: z.string().trim().min(1, 'Name is required').max(160),
        email: z.string().trim().toLowerCase().email('Enter a valid email address').max(255),
        company: z.string().trim().max(160).optional().default(''),
        topic: z.string().trim().max(120).optional().default(''),
        message: z.string().trim().min(1, 'Message is required').max(5000),
      }),
      body,
    );

    const key = idempotencyKey(req.headers as Record<string, unknown>, body);
    if (key) {
      const existing = await queryOne<{ reference: string }>('SELECT reference FROM contact_enquiries WHERE idempotency_key = ?', [key]);
      if (existing) return res.status(200).json({ ok: true, reference: existing.reference, duplicate: true });
    }

    await findOrCreateCustomerByEmail({ name: data.name, company: data.company, email: data.email });
    const reference = enquiryReference();
    try {
      await execute(
        `INSERT INTO contact_enquiries (reference, name, email, company, topic, message, status, source, idempotency_key, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'new', 'website', ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [reference, data.name, data.email, digits(data.company), digits(data.topic), data.message, key],
      );
    } catch (err) {
      if (key && (err as { code?: string }).code === 'ER_DUP_ENTRY') {
        const existing = await queryOne<{ reference: string }>('SELECT reference FROM contact_enquiries WHERE idempotency_key = ?', [key]);
        if (existing) return res.status(200).json({ ok: true, reference: existing.reference, duplicate: true });
      }
      throw err;
    }
    res.status(201).json({ ok: true, reference });
  }),
);

export default router;
