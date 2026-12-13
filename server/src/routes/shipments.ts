import { Router } from 'express';
import { z } from 'zod';
import { execute, query, queryOne } from '../db/pool';
import { ApiError, asyncHandler } from '../lib/errors';
import { parseBody, parsePagination, likeTerm } from '../lib/http';
import { SHIPMENT_STATUSES } from '../lib/constants';
import { toMysqlUtc } from '../lib/datetime';
import { writeAudit } from '../lib/audit';
import { clientIp } from '../lib/auth';
import { createShipment, getShipmentFinancials } from '../services/shipments';
import { renderTrackingDocumentByShipmentId } from '../services/tracking-document';
import type { AuthedRequest } from '../middleware/auth';

const router = Router();

const statusEnum = z.enum(SHIPMENT_STATUSES);

function mapShipment(row: Record<string, any>) {
  return {
    id: Number(row.id),
    trackingReference: row.tracking_reference,
    status: row.status,
    customerId: row.customer_id === null ? null : Number(row.customer_id),
    customerName: row.customer_name ?? null,
    sender: {
      name: row.sender_name,
      company: row.sender_company,
      email: row.sender_email,
      phone: row.sender_phone,
      address: row.sender_address,
      city: row.sender_city,
      region: row.sender_region,
      postalCode: row.sender_postal_code,
      country: row.sender_country,
    },
    recipient: {
      name: row.recipient_name,
      company: row.recipient_company,
      email: row.recipient_email,
      phone: row.recipient_phone,
      address: row.recipient_address,
      city: row.recipient_city,
      region: row.recipient_region,
      postalCode: row.recipient_postal_code,
      country: row.recipient_country,
    },
    origin: row.origin,
    destination: row.destination,
    estimatedDeliveryDate: row.estimated_delivery_date,
    parcelDescription: row.parcel_description,
    parcelType: row.parcel_type,
    quantity: row.quantity === null ? null : Number(row.quantity),
    weightKg: row.weight_kg,
    packageLengthCm: row.package_length_cm,
    packageWidthCm: row.package_width_cm,
    packageHeightCm: row.package_height_cm,
    specialHandling: row.special_handling,
    customsInfo: row.customs_info,
    declaredValue: row.declared_value,
    declaredValueCurrency: row.declared_value_currency,
    showDeclaredValue: Boolean(Number(row.show_declared_value)),
    serviceType: row.service_type,
    archivedAt: row.archived_at,
    cancelledAt: row.cancelled_at,
    cancelReason: row.cancel_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const decimalSchema = (label: string) =>
  z.union([
    z.string().regex(/^\d*(\.\d{1,2})?$/, `${label} must be a number with up to 2 decimals`),
    z.number().min(0),
    z.null(),
  ]).optional();
const moneySchema = (label: string) =>
  z.union([
    z.string().regex(/^\d*(\.\d{1,2})?$/, `${label} must be an amount with up to 2 decimals`),
    z.number().min(0),
    z.null(),
  ]).optional();
const dateSchema = z.union([
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date'),
  z.literal(''),
  z.null(),
]).optional();

const createSchema = z.object({
  senderName: z.string().trim().min(1, 'Sender name is required').max(160),
  senderCompany: z.string().trim().max(160).optional().default(''),
  senderEmail: z.string().trim().max(255).optional().default(''),
  senderPhone: z.string().trim().max(60).optional().default(''),
  senderAddress: z.string().trim().max(255).optional().default(''),
  senderCity: z.string().trim().max(120).optional().default(''),
  senderRegion: z.string().trim().max(120).optional().default(''),
  senderPostalCode: z.string().trim().max(40).optional().default(''),
  senderCountry: z.string().trim().max(120).optional().default(''),
  recipientName: z.string().trim().min(1, 'Recipient name is required').max(160),
  recipientCompany: z.string().trim().max(160).optional().default(''),
  recipientEmail: z.string().trim().max(255).optional().default(''),
  recipientPhone: z.string().trim().max(60).optional().default(''),
  recipientAddress: z.string().trim().max(255).optional().default(''),
  recipientCity: z.string().trim().max(120).optional().default(''),
  recipientRegion: z.string().trim().max(120).optional().default(''),
  recipientPostalCode: z.string().trim().max(40).optional().default(''),
  recipientCountry: z.string().trim().max(120).optional().default(''),
  origin: z.string().trim().min(1, 'Origin is required').max(180),
  destination: z.string().trim().min(1, 'Destination is required').max(180),
  estimatedDeliveryDate: dateSchema,
  parcelDescription: z.string().trim().max(4000).optional().default(''),
  parcelType: z.string().trim().max(80).optional().default(''),
  quantity: z.union([z.number().int().min(0).max(1000000), z.string().regex(/^\d*$/, 'Quantity must be a whole number'), z.null()]).optional(),
  weightKg: z.union([z.string().regex(/^\d*(\.\d{1,3})?$/, 'Weight must be a number with up to 3 decimals'), z.number().min(0), z.null()]).optional(),
  packageLengthCm: decimalSchema('Length'),
  packageWidthCm: decimalSchema('Width'),
  packageHeightCm: decimalSchema('Height'),
  specialHandling: z.string().trim().max(4000).optional().default(''),
  customsInfo: z.string().trim().max(4000).optional().default(''),
  declaredValue: moneySchema('Declared value'),
  declaredValueCurrency: z.union([z.string().trim().regex(/^[A-Za-z]{3}$/, 'Currency must be a 3-letter code'), z.literal(''), z.null()]).optional(),
  showDeclaredValue: z.boolean().optional().default(false),
  serviceType: z.string().trim().max(120).optional().default(''),
  customerId: z.union([z.number().int().positive(), z.string().regex(/^\d+$/), z.null()]).optional(),
  status: statusEnum.optional(),
});

function nullIfEmpty(v: string | undefined | null): string | null {
  const s = (v ?? '').toString().trim();
  return s ? s : null;
}

function decimalOrNull(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  return String(v);
}

function currencyOrNull(v: unknown): string | null {
  const s = nullIfEmpty(v as string | null | undefined);
  return s ? s.toUpperCase() : null;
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
      where.push(
        '(s.tracking_reference LIKE ? OR s.sender_name LIKE ? OR s.recipient_name LIKE ? OR s.sender_company LIKE ? OR s.recipient_company LIKE ? OR s.origin LIKE ? OR s.destination LIKE ? OR s.recipient_email LIKE ?)',
      );
      params.push(term, term, term, term, term, term, term, term);
    }
    const status = String(req.query.status || '').trim();
    if (status && SHIPMENT_STATUSES.includes(status as never)) {
      where.push('s.status = ?');
      params.push(status);
    }
    if (req.query.customerId) {
      where.push('s.customer_id = ?');
      params.push(Number(req.query.customerId));
    }
    if (String(req.query.includeArchived || '') !== '1') where.push('s.archived_at IS NULL');
    if (req.query.from) {
      where.push('s.created_at >= ?');
      params.push(toMysqlUtc(req.query.from));
    }
    if (req.query.to) {
      where.push('s.created_at <= ?');
      params.push(toMysqlUtc(req.query.to));
    }
    const whereSql = where.join(' AND ');
    const countRow = await queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM shipments s WHERE ${whereSql}`, params);
    const rows = await query<Record<string, any>>(
      `SELECT s.*, c.name AS customer_name FROM shipments s LEFT JOIN customers c ON c.id = s.customer_id
       WHERE ${whereSql} ORDER BY s.created_at DESC, s.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    res.json({ items: rows.map(mapShipment), page, pageSize, total: Number(countRow?.total ?? 0) });
  }),
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = parseBody(createSchema, req.body);
    const user = (req as AuthedRequest).user;

    let customerId = data.customerId ? Number(data.customerId) : null;
    if (customerId) {
      const c = await queryOne('SELECT id FROM customers WHERE id = ?', [customerId]);
      if (!c) throw ApiError.unprocessable('Selected customer does not exist');
    }

    const quantity = data.quantity === null || data.quantity === undefined || data.quantity === '' ? null : Number(data.quantity);
    const weight = data.weightKg === null || data.weightKg === undefined || data.weightKg === '' ? null : String(data.weightKg);

    const created = await createShipment(
      {
        senderName: data.senderName,
        senderCompany: data.senderCompany,
        senderEmail: data.senderEmail,
        senderPhone: data.senderPhone,
        senderAddress: data.senderAddress,
        senderCity: data.senderCity,
        senderRegion: data.senderRegion,
        senderPostalCode: data.senderPostalCode,
        senderCountry: data.senderCountry,
        recipientName: data.recipientName,
        recipientCompany: data.recipientCompany,
        recipientEmail: data.recipientEmail,
        recipientPhone: data.recipientPhone,
        recipientAddress: data.recipientAddress,
        recipientCity: data.recipientCity,
        recipientRegion: data.recipientRegion,
        recipientPostalCode: data.recipientPostalCode,
        recipientCountry: data.recipientCountry,
        origin: data.origin,
        destination: data.destination,
        estimatedDeliveryDate: nullIfEmpty(data.estimatedDeliveryDate as string | null | undefined),
        parcelDescription: data.parcelDescription,
        parcelType: data.parcelType,
        quantity,
        weightKg: weight,
        packageLengthCm: decimalOrNull(data.packageLengthCm),
        packageWidthCm: decimalOrNull(data.packageWidthCm),
        packageHeightCm: decimalOrNull(data.packageHeightCm),
        specialHandling: data.specialHandling,
        customsInfo: data.customsInfo,
        declaredValue: decimalOrNull(data.declaredValue),
        declaredValueCurrency: currencyOrNull(data.declaredValueCurrency),
        showDeclaredValue: data.showDeclaredValue,
        serviceType: data.serviceType,
        customerId,
        status: data.status ?? 'created',
      },
      user.id,
    );
    const insertedId = created.id;

    await writeAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'shipment_created',
      entityType: 'shipment',
      entityId: insertedId,
      context: { trackingReference: created.trackingReference, origin: data.origin, destination: data.destination },
      ip: clientIp(req),
    });

    const row = await queryOne<Record<string, any>>('SELECT * FROM shipments WHERE id = ?', [insertedId]);
    res.status(201).json({ shipment: mapShipment(row!) });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw ApiError.badRequest('Invalid shipment id');
    const row = await queryOne<Record<string, any>>(
      'SELECT s.*, c.name AS customer_name FROM shipments s LEFT JOIN customers c ON c.id = s.customer_id WHERE s.id = ?',
      [id],
    );
    if (!row) throw ApiError.notFound('Shipment not found');
    const events = await query<Record<string, any>>(
      `SELECT e.*, u.name AS created_by_name FROM tracking_events e LEFT JOIN users u ON u.id = e.created_by
       WHERE e.shipment_id = ? ORDER BY e.event_at DESC, e.id DESC`,
      [id],
    );
    const notes = await query<Record<string, any>>(
      `SELECT n.*, u.name AS created_by_name FROM shipment_notes n LEFT JOIN users u ON u.id = n.created_by
       WHERE n.shipment_id = ? ORDER BY n.created_at DESC, n.id DESC`,
      [id],
    );
    const financials = await getShipmentFinancials(id);
    res.json({
      shipment: mapShipment(row),
      events: events.map(mapEvent),
      notes: notes.map((n) => ({ id: Number(n.id), note: n.note, createdBy: n.created_by_name, createdAt: n.created_at })),
      financials,
    });
  }),
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw ApiError.badRequest('Invalid shipment id');
    const before = await queryOne<Record<string, any>>('SELECT * FROM shipments WHERE id = ?', [id]);
    if (!before) throw ApiError.notFound('Shipment not found');
    const data = parseBody(createSchema.partial(), req.body);
    const user = (req as AuthedRequest).user;

    const sets: string[] = [];
    const params: unknown[] = [];
    const assign = (column: string, value: unknown) => {
      sets.push(`${column} = ?`);
      params.push(value);
    };
    const fieldMap: Record<string, string> = {
      senderName: 'sender_name',
      senderCompany: 'sender_company',
      senderEmail: 'sender_email',
      senderPhone: 'sender_phone',
      senderAddress: 'sender_address',
      senderCity: 'sender_city',
      senderRegion: 'sender_region',
      senderPostalCode: 'sender_postal_code',
      senderCountry: 'sender_country',
      recipientName: 'recipient_name',
      recipientCompany: 'recipient_company',
      recipientEmail: 'recipient_email',
      recipientPhone: 'recipient_phone',
      recipientAddress: 'recipient_address',
      recipientCity: 'recipient_city',
      recipientRegion: 'recipient_region',
      recipientPostalCode: 'recipient_postal_code',
      recipientCountry: 'recipient_country',
      origin: 'origin',
      destination: 'destination',
      estimatedDeliveryDate: 'estimated_delivery_date',
      parcelDescription: 'parcel_description',
      parcelType: 'parcel_type',
      specialHandling: 'special_handling',
      customsInfo: 'customs_info',
      serviceType: 'service_type',
    };
    for (const [key, column] of Object.entries(fieldMap)) {
      if (data[key as keyof typeof data] !== undefined) assign(column, nullIfEmpty(data[key as keyof typeof data] as string));
    }
    if (data.quantity !== undefined) assign('quantity', data.quantity === null || data.quantity === '' ? null : Number(data.quantity));
    if (data.weightKg !== undefined) assign('weight_kg', data.weightKg === null || data.weightKg === '' ? null : String(data.weightKg));
    if (data.packageLengthCm !== undefined) assign('package_length_cm', decimalOrNull(data.packageLengthCm));
    if (data.packageWidthCm !== undefined) assign('package_width_cm', decimalOrNull(data.packageWidthCm));
    if (data.packageHeightCm !== undefined) assign('package_height_cm', decimalOrNull(data.packageHeightCm));
    if (data.declaredValue !== undefined) assign('declared_value', decimalOrNull(data.declaredValue));
    if (data.declaredValueCurrency !== undefined) assign('declared_value_currency', currencyOrNull(data.declaredValueCurrency));
    if (data.showDeclaredValue !== undefined) assign('show_declared_value', data.showDeclaredValue ? 1 : 0);
    if (data.customerId !== undefined) assign('customer_id', data.customerId === null ? null : Number(data.customerId));
    if (data.status !== undefined) {
      assign('status', data.status);
      if (data.status === 'cancelled') sets.push('cancelled_at = UTC_TIMESTAMP(3)');
    }
    if (sets.length === 0) throw ApiError.badRequest('No changes supplied');

    await execute(`UPDATE shipments SET ${sets.join(', ')}, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`, [...params, id]);
    const after = await queryOne<Record<string, any>>('SELECT * FROM shipments WHERE id = ?', [id]);
    const changed: Record<string, unknown> = {};
    for (const key of Object.keys(fieldMap)) {
      const col = fieldMap[key];
      if (String(before[col] ?? '') !== String(after![col] ?? '')) changed[key] = { from: before[col], to: after![col] };
    }
    if (before.status !== after!.status) changed.status = { from: before.status, to: after!.status };
    await writeAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'shipment_updated',
      entityType: 'shipment',
      entityId: id,
      context: { trackingReference: after!.tracking_reference, changes: changed },
      ip: clientIp(req),
    });
    res.json({ shipment: mapShipment(after!) });
  }),
);

router.post(
  '/:id/archive',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const row = await queryOne<Record<string, any>>('SELECT id, tracking_reference, archived_at FROM shipments WHERE id = ?', [id]);
    if (!row) throw ApiError.notFound('Shipment not found');
    const user = (req as AuthedRequest).user;
    const archive = req.body?.archived !== false;
    await execute(`UPDATE shipments SET archived_at = ${archive ? 'UTC_TIMESTAMP(3)' : 'NULL'}, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`, [id]);
    await writeAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: archive ? 'shipment_archived' : 'shipment_unarchived',
      entityType: 'shipment',
      entityId: id,
      context: { trackingReference: row.tracking_reference },
      ip: clientIp(req),
    });
    res.json({ ok: true, archived: archive });
  }),
);

router.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const before = await queryOne<Record<string, any>>('SELECT id, status, tracking_reference FROM shipments WHERE id = ?', [id]);
    if (!before) throw ApiError.notFound('Shipment not found');
    if (before.status === 'delivered') throw ApiError.conflict('A delivered shipment cannot be cancelled');
    const body = parseBody(z.object({ reason: z.string().trim().min(1, 'A cancellation reason is required').max(255) }), req.body);
    const user = (req as AuthedRequest).user;
    await execute("UPDATE shipments SET status = 'cancelled', cancelled_at = UTC_TIMESTAMP(3), cancel_reason = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [body.reason, id]);
    await writeAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'shipment_cancelled',
      entityType: 'shipment',
      entityId: id,
      context: { trackingReference: before.tracking_reference, reason: body.reason, previousStatus: before.status },
      ip: clientIp(req),
    });
    res.json({ ok: true });
  }),
);

router.get(
  '/:id/events',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const includeHistory = String(req.query.includeHistory || '') === '1';
    const rows = await query<Record<string, any>>(
      `SELECT e.*, u.name AS created_by_name FROM tracking_events e LEFT JOIN users u ON u.id = e.created_by
       WHERE e.shipment_id = ? ${includeHistory ? '' : 'AND e.is_active = 1'} ORDER BY e.event_at ASC, e.id ASC`,
      [id],
    );
    res.json({ items: rows.map(mapEvent) });
  }),
);

const eventSchema = z.object({
  status: statusEnum,
  title: z.string().trim().min(1, 'A customer-facing title is required').max(180),
  description: z.string().trim().max(4000).optional().default(''),
  eventAt: z.string().min(1, 'Event date and time is required'),
  locationName: z.string().trim().max(180).optional().default(''),
  locationAddress: z.string().trim().max(255).optional().default(''),
  latitude: z.union([z.number(), z.string(), z.null()]).optional(),
  longitude: z.union([z.number(), z.string(), z.null()]).optional(),
  isPublic: z.boolean().optional().default(false),
  internalNote: z.string().trim().max(4000).optional().default(''),
});

function normalizeCoords(latRaw: unknown, lngRaw: unknown): { latitude: number | null; longitude: number | null } {
  const latStr = latRaw === null || latRaw === undefined ? '' : String(latRaw).trim();
  const lngStr = lngRaw === null || lngRaw === undefined ? '' : String(lngRaw).trim();
  if (!latStr && !lngStr) return { latitude: null, longitude: null };
  if (!latStr || !lngStr) throw ApiError.unprocessable('Provide both latitude and longitude, or neither', { latitude: 'Both coordinates are required together' });
  const latitude = Number(latStr);
  const longitude = Number(lngStr);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) throw ApiError.unprocessable('Latitude must be between -90 and 90', { latitude: 'Invalid latitude' });
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) throw ApiError.unprocessable('Longitude must be between -180 and 180', { longitude: 'Invalid longitude' });
  return { latitude: Number(latitude.toFixed(7)), longitude: Number(longitude.toFixed(7)) };
}

router.post(
  '/:id/events',
  asyncHandler(async (req, res) => {
    const shipmentId = Number(req.params.id);
    const shipment = await queryOne<Record<string, any>>('SELECT id, tracking_reference FROM shipments WHERE id = ?', [shipmentId]);
    if (!shipment) throw ApiError.notFound('Shipment not found');
    const data = parseBody(eventSchema, req.body);
    const coords = normalizeCoords(data.latitude, data.longitude);
    const user = (req as AuthedRequest).user;
    const result = await execute(
      `INSERT INTO tracking_events (shipment_id, status, title, description, event_at, location_name, location_address, latitude, longitude, is_public, internal_note, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [
        shipmentId,
        data.status,
        data.title,
        nullIfEmpty(data.description),
        toMysqlUtc(data.eventAt),
        nullIfEmpty(data.locationName),
        nullIfEmpty(data.locationAddress),
        coords.latitude,
        coords.longitude,
        data.isPublic ? 1 : 0,
        nullIfEmpty(data.internalNote),
        user.id,
      ],
    );
    await execute('UPDATE shipments SET status = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?', [data.status, shipmentId]);
    await writeAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'tracking_event_created',
      entityType: 'tracking_event',
      entityId: result.insertId,
      context: { shipmentId, trackingReference: shipment.tracking_reference, status: data.status, isPublic: data.isPublic, hasCoordinates: coords.latitude !== null },
      ip: clientIp(req),
    });
    const row = await queryOne<Record<string, any>>('SELECT * FROM tracking_events WHERE id = ?', [result.insertId]);
    res.status(201).json({ event: mapEvent(row!) });
  }),
);

router.post(
  '/:id/notes',
  asyncHandler(async (req, res) => {
    const shipmentId = Number(req.params.id);
    const shipment = await queryOne('SELECT id FROM shipments WHERE id = ?', [shipmentId]);
    if (!shipment) throw ApiError.notFound('Shipment not found');
    const body = parseBody(z.object({ note: z.string().trim().min(1, 'Write a note').max(4000) }), req.body);
    const user = (req as AuthedRequest).user;
    const result = await execute('INSERT INTO shipment_notes (shipment_id, note, created_by, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))', [shipmentId, body.note, user.id]);
    await writeAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'shipment_note_added',
      entityType: 'shipment',
      entityId: shipmentId,
      context: { noteId: result.insertId },
      ip: clientIp(req),
    });
    res.status(201).json({ ok: true, id: result.insertId });
  }),
);

export function mapEvent(row: Record<string, any>) {
  return {
    id: Number(row.id),
    shipmentId: Number(row.shipment_id),
    status: row.status,
    title: row.title,
    description: row.description,
    eventAt: row.event_at,
    locationName: row.location_name,
    locationAddress: row.location_address,
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    isPublic: Boolean(Number(row.is_public)),
    internalNote: row.internal_note,
    isActive: Boolean(Number(row.is_active)),
    supersededById: row.superseded_by_id === null ? null : Number(row.superseded_by_id),
    correctionReason: row.correction_reason,
    createdBy: row.created_by_name ?? null,
    createdById: row.created_by === null ? null : Number(row.created_by),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

router.get(
  '/:id/tracking-document.pdf',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw ApiError.badRequest('Invalid shipment id');
    const { pdf, filename } = await renderTrackingDocumentByShipmentId(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(pdf);
  }),
);

export default router;
