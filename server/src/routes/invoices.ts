import { Router } from 'express';
import type { PoolConnection } from 'mysql2/promise';
import { z } from 'zod';
import { execute, query, queryOne, withTransaction } from '../db/pool';
import { ApiError, asyncHandler } from '../lib/errors';
import { parseBody, parsePagination, likeTerm } from '../lib/http';
import { formatCents, formatQuantityMilli, formatRate, parseQuantityMilli } from '../lib/money';
import { invoiceReference } from '../lib/ids';
import { toDateOnly } from '../lib/datetime';
import { writeAudit } from '../lib/audit';
import { clientIp } from '../lib/auth';
import { calculateInvoice } from '../services/invoice-calculator';
import { invoiceStatusFor } from '../services/shipments';
import { getCompanySettings } from '../services/settings';
import { renderInvoicePdf } from '../services/invoice-document';
import type { AuthedRequest } from '../middleware/auth';

const router = Router();

export function mapInvoice(row: Record<string, any>) {
  const totalCents = Math.round(Number(row.total) * 100);
  const paidCents = Math.round(Number(row.amount_paid) * 100);
  return {
    id: Number(row.id),
    invoiceNumber: row.invoice_number,
    shipmentId: Number(row.shipment_id),
    trackingReference: row.tracking_reference ?? null,
    customerId: row.customer_id === null ? null : Number(row.customer_id),
    status: row.status,
    currency: row.currency,
    subtotal: row.subtotal,
    discountType: row.discount_type,
    discountValue: row.discount_value,
    discountAmount: row.discount_amount,
    taxRate: row.tax_rate,
    taxAmount: row.tax_amount,
    total: row.total,
    amountPaid: row.amount_paid,
    balance: formatCents(totalCents - paidCents),
    issueDate: row.issue_date,
    dueDate: row.due_date,
    terms: row.terms,
    notes: row.notes,
    billingName: row.billing_name,
    billingCompany: row.billing_company,
    billingEmail: row.billing_email,
    billingAddress: row.billing_address,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    issuedAt: row.issued_at,
    voidedAt: row.voided_at,
    voidReason: row.void_reason,
    replacesInvoiceId: row.replaces_invoice_id === null ? null : Number(row.replaces_invoice_id),
  };
}

export function mapItem(row: Record<string, any>) {
  return {
    id: Number(row.id),
    description: row.description,
    quantity: row.quantity,
    quantityDisplay: formatQuantityMilli(parseQuantityMilli(row.quantity)),
    unitPrice: row.unit_price,
    lineTotal: row.line_total,
  };
}

export async function refreshOverdueInvoices(): Promise<void> {
  await execute(
    "UPDATE invoices SET status = 'overdue', updated_at = UTC_TIMESTAMP(3) WHERE status = 'issued' AND due_date IS NOT NULL AND due_date < CURDATE() AND amount_paid < total",
  );
}

export async function loadInvoiceDetail(id: number) {
  const invoice = await queryOne<Record<string, any>>(
    `SELECT i.*, s.tracking_reference, s.origin, s.destination, s.status AS shipment_status
     FROM invoices i JOIN shipments s ON s.id = i.shipment_id WHERE i.id = ?`,
    [id],
  );
  if (!invoice) throw ApiError.notFound('Invoice not found');
  const items = await query<Record<string, any>>('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC, id ASC', [id]);
  const payments = await query<Record<string, any>>(
    `SELECT p.*, u.name AS recorded_by_name, r.receipt_number FROM payments p
     LEFT JOIN users u ON u.id = p.recorded_by LEFT JOIN receipts r ON r.payment_id = p.id
     WHERE p.invoice_id = ? ORDER BY p.received_date ASC, p.id ASC`,
    [id],
  );
  const receipts = await query<Record<string, any>>('SELECT * FROM receipts WHERE invoice_id = ? ORDER BY id ASC', [id]);
  const totalCents = Math.round(Number(invoice.total) * 100);
  const paidCents = Math.round(Number(invoice.amount_paid) * 100);
  return {
    invoice: mapInvoice(invoice),
    raw: invoice,
    items: items.map(mapItem),
    payments: payments.map((p) => ({
      id: Number(p.id),
      amount: p.amount,
      currency: p.currency,
      receivedDate: p.received_date,
      referenceNumber: p.reference_number,
      payerName: p.payer_name,
      note: p.note,
      status: p.status,
      receiptNumber: p.receipt_number ?? null,
      recordedBy: p.recorded_by_name,
      createdAt: p.created_at,
    })),
    receipts: receipts.map((r) => ({ id: Number(r.id), receiptNumber: r.receipt_number, amount: r.amount, verificationRef: r.verification_ref, issuedAt: r.issued_at })),
    balanceCents: totalCents - paidCents,
    totalCents,
    paidCents,
  };
}

const itemSchema = z.object({
  description: z.string().trim().min(1, 'Description is required').max(255),
  quantity: z.union([z.string(), z.number()]),
  unitPrice: z.union([z.string(), z.number()]),
});

const invoiceSchema = z.object({
  shipmentId: z.union([z.number().int().positive(), z.string().regex(/^\d+$/)]),
  currency: z.string().trim().length(3).optional(),
  items: z.array(itemSchema).min(1, 'Add at least one line item'),
  discountType: z.enum(['none', 'fixed', 'percent']).optional(),
  discountValue: z.union([z.string(), z.number()]).optional(),
  taxRate: z.union([z.string(), z.number()]).optional(),
  issueDate: z.string().optional().nullable(),
  dueDate: z.string().optional().nullable(),
  terms: z.string().trim().max(4000).optional(),
  notes: z.string().trim().max(4000).optional(),
  billingName: z.string().trim().max(160).optional(),
  billingCompany: z.string().trim().max(160).optional(),
  billingEmail: z.string().trim().max(255).optional(),
  billingAddress: z.string().trim().max(255).optional(),
  customerId: z.union([z.number().int().positive(), z.string().regex(/^\d+$/)]).optional().nullable(),
  replacesInvoiceId: z.union([z.number().int().positive(), z.string().regex(/^\d+$/)]).optional().nullable(),
});

async function insertItems(conn: PoolConnection, invoiceId: number, calc: ReturnType<typeof calculateInvoice>): Promise<void> {
  await conn.execute('DELETE FROM invoice_items WHERE invoice_id = ?', [invoiceId]);
  let order = 0;
  for (const item of calc.items) {
    await conn.execute(
      'INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, line_total, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))',
      [invoiceId, item.description, formatQuantityMilli(item.quantityMilli), formatCents(item.unitPriceCents), formatCents(item.lineTotalCents), order],
    );
    order += 1;
  }
}

function discountLabel(type: string, value: string): string | null {
  if (type === 'percent') return `Discount (${formatRate(Math.round(Number(value) * 10000))}%)`;
  if (type === 'fixed') return 'Discount';
  return null;
}
void discountLabel;

router.get(
  '/',
  asyncHandler(async (req, res) => {
    await refreshOverdueInvoices();
    const { page, pageSize, offset } = parsePagination(req);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    const q = String(req.query.q || '').trim();
    if (q) {
      const term = likeTerm(q);
      where.push('(i.invoice_number LIKE ? OR s.tracking_reference LIKE ? OR i.billing_name LIKE ? OR i.billing_company LIKE ? OR i.billing_email LIKE ?)');
      params.push(term, term, term, term, term);
    }
    const status = String(req.query.status || '').trim();
    const simple = ['draft', 'issued', 'partially_paid', 'paid', 'overdue', 'void'];
    if (status && simple.includes(status)) {
      where.push('i.status = ?');
      params.push(status);
    } else if (status === 'outstanding') {
      where.push("i.status IN ('issued','partially_paid','overdue') AND i.total > i.amount_paid");
    }
    if (req.query.shipmentId) {
      where.push('i.shipment_id = ?');
      params.push(Number(req.query.shipmentId));
    }
    if (req.query.from) {
      where.push('i.created_at >= ?');
      params.push(toDateOnly(req.query.from) + ' 00:00:00');
    }
    if (req.query.to) {
      where.push('i.created_at <= ?');
      params.push(toDateOnly(req.query.to) + ' 23:59:59');
    }
    const whereSql = where.join(' AND ');
    const count = await queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM invoices i JOIN shipments s ON s.id = i.shipment_id WHERE ${whereSql}`,
      params,
    );
    const rows = await query<Record<string, any>>(
      `SELECT i.*, s.tracking_reference FROM invoices i JOIN shipments s ON s.id = i.shipment_id
       WHERE ${whereSql} ORDER BY i.created_at DESC, i.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    res.json({ items: rows.map(mapInvoice), page, pageSize, total: Number(count?.total ?? 0) });
  }),
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = parseBody(invoiceSchema, req.body);
    const shipmentId = Number(data.shipmentId);
    const shipment = await queryOne<Record<string, any>>(
      'SELECT s.*, c.name AS customer_name, c.company AS customer_company, c.email AS customer_email, c.address AS customer_address FROM shipments s LEFT JOIN customers c ON c.id = s.customer_id WHERE s.id = ?',
      [shipmentId],
    );
    if (!shipment) throw ApiError.unprocessable('Shipment not found');
    if (shipment.cancelled_at) throw ApiError.conflict('Cannot invoice a cancelled shipment');

    const calc = calculateInvoice({
      items: data.items,
      discountType: data.discountType,
      discountValue: data.discountValue,
      taxRate: data.taxRate,
    });
    const settings = await getCompanySettings();
    const currency = (data.currency || settings.defaultCurrency).toUpperCase().slice(0, 3);
    const user = (req as AuthedRequest).user;

    const billingName = data.billingName || shipment.recipient_name || shipment.customer_name || null;
    const billingCompany = data.billingCompany || shipment.recipient_company || shipment.customer_company || null;
    const billingEmail = data.billingEmail || shipment.recipient_email || shipment.customer_email || null;
    const billingAddress = data.billingAddress || shipment.recipient_address || shipment.customer_address || null;
    const customerId = data.customerId ? Number(data.customerId) : shipment.customer_id;

    const id = await withTransaction(async (conn) => {
      let newId = 0;
      let ref = '';
      for (let attempt = 0; attempt < 6; attempt += 1) {
        ref = invoiceReference();
        try {
          const [result] = await conn.execute(
            `INSERT INTO invoices (invoice_number, shipment_id, customer_id, status, currency, subtotal, discount_type, discount_value, discount_amount, tax_rate, tax_amount, total, amount_paid,
               issue_date, due_date, terms, notes, billing_name, billing_company, billing_email, billing_address, created_by, replaces_invoice_id, created_at, updated_at)
             VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
            [
              ref,
              shipmentId,
              customerId ?? null,
              currency,
              formatCents(calc.subtotalCents),
              calc.discountType,
              calc.discountValueScaled,
              formatCents(calc.discountAmountCents),
              formatRate(calc.taxRateScaled),
              formatCents(calc.taxAmountCents),
              formatCents(calc.totalCents),
              data.issueDate ? toDateOnly(data.issueDate) : null,
              data.dueDate ? toDateOnly(data.dueDate) : null,
              data.terms ?? settings.invoiceTerms,
              data.notes ?? null,
              billingName,
              billingCompany,
              billingEmail,
              billingAddress,
              user.id,
              data.replacesInvoiceId ? Number(data.replacesInvoiceId) : null,
            ],
          );
          newId = Number((result as { insertId: number }).insertId);
          break;
        } catch (err) {
          if ((err as { code?: string }).code === 'ER_DUP_ENTRY' && attempt < 5) continue;
          throw err;
        }
      }
      if (!newId) throw ApiError.conflict('Could not generate a unique invoice reference. Please try again.');
      await insertItems(conn, newId, calc);
      await writeAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: 'invoice_created',
        entityType: 'invoice',
        entityId: newId,
        context: { shipmentId, total: formatCents(calc.totalCents), currency, invoiceNumber: ref },
        ip: clientIp(req),
        conn,
      });
      return newId;
    });

    res.status(201).json(await loadInvoiceDetail(id));
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const detail = await loadInvoiceDetail(Number(req.params.id));
    res.json(detail);
  }),
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const data = parseBody(invoiceSchema.omit({ shipmentId: true }), req.body);
    const existing = await queryOne<Record<string, any>>('SELECT * FROM invoices WHERE id = ?', [id]);
    if (!existing) throw ApiError.notFound('Invoice not found');
    if (existing.status !== 'draft') throw ApiError.conflict('Only draft invoices can be edited. Void this invoice and create a replacement to adjust an issued invoice.');

    const calc = calculateInvoice({
      items: data.items,
      discountType: data.discountType,
      discountValue: data.discountValue,
      taxRate: data.taxRate,
    });
    const currency = (data.currency || existing.currency).toUpperCase().slice(0, 3);
    const user = (req as AuthedRequest).user;

    await withTransaction(async (conn) => {
      await conn.execute(
        `UPDATE invoices SET currency = ?, subtotal = ?, discount_type = ?, discount_value = ?, discount_amount = ?, tax_rate = ?, tax_amount = ?, total = ?,
           issue_date = ?, due_date = ?, terms = ?, notes = ?, billing_name = ?, billing_company = ?, billing_email = ?, billing_address = ?, customer_id = ?, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ?`,
        [
          currency,
          formatCents(calc.subtotalCents),
          calc.discountType,
          calc.discountValueScaled,
          formatCents(calc.discountAmountCents),
          formatRate(calc.taxRateScaled),
          formatCents(calc.taxAmountCents),
          formatCents(calc.totalCents),
          data.issueDate ? toDateOnly(data.issueDate) : existing.issue_date,
          data.dueDate ? toDateOnly(data.dueDate) : existing.due_date,
          data.terms ?? existing.terms,
          data.notes ?? existing.notes,
          data.billingName ?? existing.billing_name,
          data.billingCompany ?? existing.billing_company,
          data.billingEmail ?? existing.billing_email,
          data.billingAddress ?? existing.billing_address,
          data.customerId ? Number(data.customerId) : existing.customer_id,
          id,
        ],
      );
      await insertItems(conn, id, calc);
      await writeAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: 'invoice_updated',
        entityType: 'invoice',
        entityId: id,
        context: { total: formatCents(calc.totalCents), currency },
        ip: clientIp(req),
        conn,
      });
    });
    res.json(await loadInvoiceDetail(id));
  }),
);

router.post(
  '/:id/issue',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(z.object({ issueDate: z.string().optional(), dueDate: z.string().optional() }), req.body ?? {});
    const existing = await queryOne<Record<string, any>>('SELECT * FROM invoices WHERE id = ?', [id]);
    if (!existing) throw ApiError.notFound('Invoice not found');
    if (existing.status !== 'draft') throw ApiError.conflict('Only draft invoices can be issued');
    const itemCount = await queryOne<{ n: number }>('SELECT COUNT(*) AS n FROM invoice_items WHERE invoice_id = ?', [id]);
    if (!Number(itemCount?.n)) throw ApiError.unprocessable('Add at least one line item before issuing');
    const issueDate = body.issueDate ? toDateOnly(body.issueDate) : new Date().toISOString().slice(0, 10);
    const dueDate = body.dueDate ? toDateOnly(body.dueDate) : existing.due_date;
    const totalCents = Math.round(Number(existing.total) * 100);
    const status = invoiceStatusFor(totalCents, 0, dueDate, 'issued');
    const user = (req as AuthedRequest).user;
    await execute(
      'UPDATE invoices SET status = ?, issue_date = ?, due_date = ?, issued_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3) WHERE id = ?',
      [status, issueDate, dueDate, id],
    );
    await writeAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'invoice_issued',
      entityType: 'invoice',
      entityId: id,
      context: { invoiceNumber: existing.invoice_number, status },
      ip: clientIp(req),
    });
    res.json(await loadInvoiceDetail(id));
  }),
);

router.post(
  '/:id/void',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(z.object({ reason: z.string().trim().min(1, 'A reason is required').max(255) }), req.body);
    const existing = await queryOne<Record<string, any>>('SELECT * FROM invoices WHERE id = ?', [id]);
    if (!existing) throw ApiError.notFound('Invoice not found');
    if (existing.status === 'void') throw ApiError.conflict('Invoice is already void');
    const paidCents = Math.round(Number(existing.amount_paid) * 100);
    if (paidCents > 0) throw ApiError.conflict('An invoice with confirmed payments cannot be voided. Reverse the payments first.');
    const user = (req as AuthedRequest).user;
    await execute("UPDATE invoices SET status = 'void', voided_at = UTC_TIMESTAMP(3), void_reason = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [body.reason, id]);
    await writeAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'invoice_voided',
      entityType: 'invoice',
      entityId: id,
      context: { invoiceNumber: existing.invoice_number, reason: body.reason, previousStatus: existing.status },
      ip: clientIp(req),
    });
    res.json(await loadInvoiceDetail(id));
  }),
);

router.get(
  '/:id/pdf',
  asyncHandler(async (req, res) => {
    const { pdf, filename } = await renderInvoicePdf(Number(req.params.id));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(pdf);
  }),
);

export default router;
