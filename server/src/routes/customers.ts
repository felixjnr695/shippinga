import { Router } from 'express';
import { z } from 'zod';
import { execute, query, queryOne } from '../db/pool';
import { ApiError, asyncHandler } from '../lib/errors';
import { parseBody, parsePagination, likeTerm } from '../lib/http';
import { formatCents, parseCents } from '../lib/money';
import { writeAudit } from '../lib/audit';
import { clientIp } from '../lib/auth';
import type { AuthedRequest } from '../middleware/auth';

const router = Router();

function mapCustomer(row: Record<string, any>) {
  return {
    id: Number(row.id),
    name: row.name,
    company: row.company,
    email: row.email,
    phone: row.phone,
    address: row.address,
    city: row.city,
    region: row.region,
    postalCode: row.postal_code,
    country: row.country,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    shipmentCount: row.shipment_count === undefined ? undefined : Number(row.shipment_count),
    invoiceCount: row.invoice_count === undefined ? undefined : Number(row.invoice_count),
    outstanding: row.outstanding ?? undefined,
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
      where.push('(c.name LIKE ? OR c.company LIKE ? OR c.email LIKE ? OR c.phone LIKE ?)');
      params.push(term, term, term, term);
    }
    const whereSql = where.join(' AND ');
    const count = await queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM customers c WHERE ${whereSql}`, params);
    const rows = await query<Record<string, any>>(
      `SELECT c.*,
        (SELECT COUNT(*) FROM shipments s WHERE s.customer_id = c.id) AS shipment_count,
        (SELECT COUNT(*) FROM invoices i WHERE i.customer_id = c.id) AS invoice_count,
        (SELECT COALESCE(SUM(i.total - i.amount_paid), 0) FROM invoices i WHERE i.customer_id = c.id AND i.status IN ('issued','partially_paid','overdue')) AS outstanding
       FROM customers c WHERE ${whereSql} ORDER BY c.created_at DESC, c.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    res.json({ items: rows.map(mapCustomer), page, pageSize, total: Number(count?.total ?? 0) });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const row = await queryOne<Record<string, any>>('SELECT * FROM customers WHERE id = ?', [id]);
    if (!row) throw ApiError.notFound('Customer not found');
    const shipments = await query<Record<string, any>>(
      'SELECT id, tracking_reference, status, origin, destination, created_at FROM shipments WHERE customer_id = ? ORDER BY created_at DESC, id DESC LIMIT 50',
      [id],
    );
    const invoices = await query<Record<string, any>>(
      'SELECT id, invoice_number, status, currency, total, amount_paid, due_date, created_at FROM invoices WHERE customer_id = ? ORDER BY created_at DESC, id DESC LIMIT 50',
      [id],
    );
    const payments = await query<Record<string, any>>(
      `SELECT p.id, p.amount, p.currency, p.received_date, p.status, i.invoice_number FROM payments p JOIN invoices i ON i.id = p.invoice_id
       WHERE i.customer_id = ? ORDER BY p.received_date DESC, p.id DESC LIMIT 50`,
      [id],
    );
    const receipts = await query<Record<string, any>>(
      `SELECT r.id, r.receipt_number, r.amount, r.currency, r.payment_date FROM receipts r JOIN invoices i ON i.id = r.invoice_id
       WHERE i.customer_id = ? ORDER BY r.issued_at DESC, r.id DESC LIMIT 50`,
      [id],
    );
    const followUps = await query<Record<string, any>>(
      `SELECT f.*, u.name AS created_by_name FROM follow_ups f LEFT JOIN users u ON u.id = f.created_by
       WHERE f.entity_type = 'customer' AND f.entity_id = ? ORDER BY f.created_at DESC, f.id DESC`,
      [id],
    );
    let outstanding = 0;
    for (const inv of invoices) {
      if (['issued', 'partially_paid', 'overdue'].includes(inv.status)) outstanding += parseCents(inv.total) - parseCents(inv.amount_paid);
    }
    res.json({
      customer: mapCustomer({ ...row, shipment_count: shipments.length, invoice_count: invoices.length, outstanding: formatCents(outstanding) }),
      shipments: shipments.map((s) => ({ id: Number(s.id), trackingReference: s.tracking_reference, status: s.status, origin: s.origin, destination: s.destination, createdAt: s.created_at })),
      invoices: invoices.map((i) => ({ id: Number(i.id), invoiceNumber: i.invoice_number, status: i.status, currency: i.currency, total: i.total, amountPaid: i.amount_paid, dueDate: i.due_date, createdAt: i.created_at })),
      payments: payments.map((p) => ({ id: Number(p.id), amount: p.amount, currency: p.currency, receivedDate: p.received_date, status: p.status, invoiceNumber: p.invoice_number })),
      receipts: receipts.map((r) => ({ id: Number(r.id), receiptNumber: r.receipt_number, amount: r.amount, currency: r.currency, paymentDate: r.payment_date })),
      followUps: followUps.map((f) => ({ id: Number(f.id), activityType: f.activity_type, note: f.note, createdBy: f.created_by_name, createdAt: f.created_at })),
    });
  }),
);

const customerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(160),
  company: z.string().trim().max(160).optional().default(''),
  email: z.string().trim().max(255).optional().default(''),
  phone: z.string().trim().max(60).optional().default(''),
  address: z.string().trim().max(255).optional().default(''),
  city: z.string().trim().max(120).optional().default(''),
  region: z.string().trim().max(120).optional().default(''),
  postalCode: z.string().trim().max(40).optional().default(''),
  country: z.string().trim().max(120).optional().default(''),
  notes: z.string().trim().max(4000).optional().default(''),
});

function nz(v: string | undefined): string | null {
  const s = (v ?? '').trim();
  return s ? s : null;
}

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = parseBody(customerSchema, req.body);
    const user = (req as AuthedRequest).user;
    const result = await execute(
      `INSERT INTO customers (name, company, email, phone, address, city, region, postal_code, country, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [data.name, nz(data.company), nz(data.email), nz(data.phone), nz(data.address), nz(data.city), nz(data.region), nz(data.postalCode), nz(data.country), nz(data.notes)],
    );
    await writeAudit({ actorId: user.id, actorEmail: user.email, action: 'customer_created', entityType: 'customer', entityId: result.insertId, context: { name: data.name }, ip: clientIp(req) });
    const row = await queryOne<Record<string, any>>('SELECT * FROM customers WHERE id = ?', [result.insertId]);
    res.status(201).json({ customer: mapCustomer(row!) });
  }),
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne<Record<string, any>>('SELECT * FROM customers WHERE id = ?', [id]);
    if (!existing) throw ApiError.notFound('Customer not found');
    const data = parseBody(customerSchema.partial(), req.body);
    const fieldMap: Record<string, string> = {
      name: 'name',
      company: 'company',
      email: 'email',
      phone: 'phone',
      address: 'address',
      city: 'city',
      region: 'region',
      postalCode: 'postal_code',
      country: 'country',
      notes: 'notes',
    };
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, col] of Object.entries(fieldMap)) {
      if (data[key as keyof typeof data] !== undefined) {
        sets.push(`${col} = ?`);
        params.push(nz(data[key as keyof typeof data] as string));
      }
    }
    if (!sets.length) throw ApiError.badRequest('No changes supplied');
    const user = (req as AuthedRequest).user;
    await execute(`UPDATE customers SET ${sets.join(', ')}, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`, [...params, id]);
    await writeAudit({ actorId: user.id, actorEmail: user.email, action: 'customer_updated', entityType: 'customer', entityId: id, context: { fields: Object.keys(data) }, ip: clientIp(req) });
    const row = await queryOne<Record<string, any>>('SELECT * FROM customers WHERE id = ?', [id]);
    res.json({ customer: mapCustomer(row!) });
  }),
);

router.post(
  '/:id/follow-ups',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const customer = await queryOne('SELECT id FROM customers WHERE id = ?', [id]);
    if (!customer) throw ApiError.notFound('Customer not found');
    const body = parseBody(
      z.object({ activityType: z.enum(['note', 'call', 'email', 'status_change']).optional().default('note'), note: z.string().trim().min(1, 'Write a note').max(4000) }),
      req.body,
    );
    const user = (req as AuthedRequest).user;
    const result = await execute(
      "INSERT INTO follow_ups (entity_type, entity_id, activity_type, note, created_by, created_at) VALUES ('customer', ?, ?, ?, ?, UTC_TIMESTAMP(3))",
      [id, body.activityType, body.note, user.id],
    );
    await writeAudit({ actorId: user.id, actorEmail: user.email, action: 'customer_follow_up', entityType: 'customer', entityId: id, context: { followUpId: result.insertId }, ip: clientIp(req) });
    res.status(201).json({ ok: true, id: result.insertId });
  }),
);

export default router;
