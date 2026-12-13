import { Router } from 'express';
import type { PoolConnection } from 'mysql2/promise';
import { z } from 'zod';
import { execute, query, queryOne, withTransaction } from '../db/pool';
import { ApiError, asyncHandler } from '../lib/errors';
import { parseBody, parsePagination, likeTerm } from '../lib/http';
import { formatCents, parseCents } from '../lib/money';
import { paymentReference, receiptReference, sha256, verificationReference } from '../lib/ids';
import { toDateOnly } from '../lib/datetime';
import { writeAudit } from '../lib/audit';
import { clientIp } from '../lib/auth';
import { invoiceStatusFor } from '../services/shipments';
import type { AuthedRequest } from '../middleware/auth';

const router = Router();

export async function recomputeInvoicePaid(conn: PoolConnection, invoiceId: number): Promise<{ paidCents: number; totalCents: number; status: string }> {
  const [invRows] = await conn.query('SELECT total, due_date, status FROM invoices WHERE id = ? FOR UPDATE', [invoiceId]);
  const inv = (invRows as Record<string, any>[])[0];
  if (!inv) throw ApiError.notFound('Invoice not found');
  const [sumRows] = await conn.query("SELECT COALESCE(SUM(amount), 0) AS paid FROM payments WHERE invoice_id = ? AND status = 'confirmed'", [invoiceId]);
  const paidCents = parseCents((sumRows as Record<string, any>[])[0]?.paid ?? 0);
  const totalCents = parseCents(inv.total);
  const status = invoiceStatusFor(totalCents, paidCents, inv.due_date, inv.status);
  await conn.execute('UPDATE invoices SET amount_paid = ?, status = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?', [formatCents(paidCents), status, invoiceId]);
  return { paidCents, totalCents, status };
}

function mapPayment(row: Record<string, any>) {
  return {
    id: Number(row.id),
    paymentReference: row.payment_reference ?? null,
    invoiceId: Number(row.invoice_id),
    invoiceNumber: row.invoice_number ?? null,
    shipmentId: Number(row.shipment_id),
    trackingReference: row.tracking_reference ?? null,
    amount: row.amount,
    currency: row.currency,
    receivedDate: row.received_date,
    referenceNumber: row.reference_number,
    payerName: row.payer_name,
    note: row.note,
    status: row.status,
    receiptId: row.receipt_id === null || row.receipt_id === undefined ? null : Number(row.receipt_id),
    receiptNumber: row.receipt_number ?? null,
    recordedBy: row.recorded_by_name ?? null,
    createdAt: row.created_at,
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
      where.push('(p.payment_reference LIKE ? OR i.invoice_number LIKE ? OR s.tracking_reference LIKE ? OR p.reference_number LIKE ? OR p.payer_name LIKE ?)');
      params.push(term, term, term, term, term);
    }
    if (req.query.invoiceId) {
      where.push('p.invoice_id = ?');
      params.push(Number(req.query.invoiceId));
    }
    if (req.query.shipmentId) {
      where.push('p.shipment_id = ?');
      params.push(Number(req.query.shipmentId));
    }
    if (req.query.status === 'confirmed' || req.query.status === 'reversed') {
      where.push('p.status = ?');
      params.push(req.query.status);
    }
    if (req.query.from) {
      where.push('p.received_date >= ?');
      params.push(toDateOnly(req.query.from));
    }
    if (req.query.to) {
      where.push('p.received_date <= ?');
      params.push(toDateOnly(req.query.to));
    }
    const whereSql = where.join(' AND ');
    const base = `FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN shipments s ON s.id = p.shipment_id LEFT JOIN receipts r ON r.payment_id = p.id LEFT JOIN users u ON u.id = p.recorded_by WHERE ${whereSql}`;
    const count = await queryOne<{ total: number }>(`SELECT COUNT(*) AS total ${base}`, params);
    const sum = await queryOne<{ paid: string }>(`SELECT COALESCE(SUM(CASE WHEN p.status = 'confirmed' THEN p.amount ELSE 0 END), 0) AS paid ${base}`, params);
    const rows = await query<Record<string, any>>(
      `SELECT p.*, i.invoice_number, s.tracking_reference, r.id AS receipt_id, r.receipt_number, u.name AS recorded_by_name ${base}
       ORDER BY p.received_date DESC, p.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    res.json({ items: rows.map(mapPayment), page, pageSize, total: Number(count?.total ?? 0), confirmedTotal: String(sum?.paid ?? '0') });
  }),
);

const paymentSchema = z.object({
  invoiceId: z.union([z.number().int().positive(), z.string().regex(/^\d+$/)]),
  amount: z.union([z.string(), z.number()]),
  receivedDate: z.string().optional(),
  currency: z.string().trim().length(3).optional(),
  referenceNumber: z.string().trim().max(120).optional().default(''),
  payerName: z.string().trim().max(160).optional().default(''),
  note: z.string().trim().max(4000).optional().default(''),
});

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = parseBody(paymentSchema, req.body);
    const invoiceId = Number(data.invoiceId);
    let amountCents: number;
    try {
      amountCents = parseCents(data.amount);
    } catch {
      throw ApiError.unprocessable('Enter a valid payment amount', { amount: 'Invalid amount' });
    }
    if (amountCents <= 0) throw ApiError.unprocessable('Payment amount must be greater than zero', { amount: 'Amount must be greater than zero' });
    const receivedDate = data.receivedDate ? toDateOnly(data.receivedDate) : new Date().toISOString().slice(0, 10);

    const rawKey = String(req.headers['idempotency-key'] || req.body?.idempotencyKey || '').trim();
    const idempotencyKey = (rawKey || sha256(JSON.stringify({ invoiceId, amountCents, receivedDate, ref: data.referenceNumber, payer: data.payerName, note: data.note }))).slice(0, 64);

    const existing = await queryOne<{ id: number }>('SELECT id FROM payments WHERE idempotency_key = ?', [idempotencyKey]);
    if (existing) {
      const payment = await queryOne<Record<string, any>>(
        `SELECT p.*, i.invoice_number, s.tracking_reference, r.id AS receipt_id, r.receipt_number, u.name AS recorded_by_name
         FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN shipments s ON s.id = p.shipment_id
         LEFT JOIN receipts r ON r.payment_id = p.id LEFT JOIN users u ON u.id = p.recorded_by WHERE p.id = ?`,
        [existing.id],
      );
      return res.status(200).json({ payment: mapPayment(payment!), duplicate: true });
    }

    const user = (req as AuthedRequest).user;
    const result = await withTransaction(async (conn) => {
      const [invRows] = await conn.query('SELECT * FROM invoices WHERE id = ? FOR UPDATE', [invoiceId]);
      const invoice = (invRows as Record<string, any>[])[0];
      if (!invoice) throw ApiError.notFound('Invoice not found');
      if (invoice.status === 'draft') throw ApiError.conflict('Issue the invoice before recording a payment');
      if (invoice.status === 'void') throw ApiError.conflict('Cannot record a payment against a void invoice');
      if (data.currency && String(data.currency).toUpperCase() !== String(invoice.currency).toUpperCase()) {
        throw ApiError.unprocessable('Payment currency must match the invoice currency');
      }
      const totalCents = parseCents(invoice.total);
      const currentPaid = parseCents(invoice.amount_paid);
      if (currentPaid + amountCents > totalCents) {
        throw ApiError.conflict(`Payment exceeds the outstanding balance of ${invoice.currency} ${formatCents(totalCents - currentPaid)}`, {
          amount: `Maximum ${formatCents(totalCents - currentPaid)}`,
        });
      }

      let paymentId = 0;
      let payRef = '';
      for (let attempt = 0; attempt < 6; attempt += 1) {
        payRef = paymentReference();
        try {
          const [pResult] = await conn.execute(
            `INSERT INTO payments (payment_reference, invoice_id, shipment_id, amount, currency, received_date, reference_number, payer_name, note, status, recorded_by, idempotency_key, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, UTC_TIMESTAMP(3))`,
            [
              payRef,
              invoiceId,
              invoice.shipment_id,
              formatCents(amountCents),
              invoice.currency,
              receivedDate,
              data.referenceNumber || null,
              data.payerName || null,
              data.note || null,
              user.id,
              idempotencyKey,
            ],
          );
          paymentId = Number((pResult as { insertId: number }).insertId);
          break;
        } catch (err) {
          if ((err as { code?: string }).code === 'ER_DUP_ENTRY' && attempt < 5) continue;
          throw err;
        }
      }
      if (!paymentId) throw ApiError.conflict('Could not generate a unique payment reference. Please try again.');
      const newPaid = currentPaid + amountCents;
      const remaining = totalCents - newPaid;
      const status = invoiceStatusFor(totalCents, newPaid, invoice.due_date, invoice.status);
      await conn.execute('UPDATE invoices SET amount_paid = ?, status = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?', [formatCents(newPaid), status, invoiceId]);

      let receiptId = 0;
      let rRef = '';
      for (let attempt = 0; attempt < 6; attempt += 1) {
        rRef = receiptReference();
        try {
          const [rResult] = await conn.execute(
            `INSERT INTO receipts (receipt_number, payment_id, invoice_id, shipment_id, amount, currency, payment_date, invoice_total, total_paid_after, remaining_after, verification_ref, issued_at, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), ?, UTC_TIMESTAMP(3))`,
            [
              rRef,
              paymentId,
              invoiceId,
              invoice.shipment_id,
              formatCents(amountCents),
              invoice.currency,
              receivedDate,
              formatCents(totalCents),
              formatCents(newPaid),
              formatCents(remaining),
              verificationReference(),
              user.id,
            ],
          );
          receiptId = Number((rResult as { insertId: number }).insertId);
          break;
        } catch (err) {
          if ((err as { code?: string }).code === 'ER_DUP_ENTRY' && attempt < 5) continue;
          throw err;
        }
      }
      if (!receiptId) throw ApiError.conflict('Could not generate a unique receipt reference. Please try again.');

      await writeAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: 'payment_recorded',
        entityType: 'payment',
        entityId: paymentId,
        context: { invoiceId, amount: formatCents(amountCents), currency: invoice.currency, remaining: formatCents(remaining) },
        ip: clientIp(req),
        conn,
      });
      await writeAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: 'receipt_generated',
        entityType: 'receipt',
        entityId: receiptId,
        context: { paymentId, invoiceId },
        ip: clientIp(req),
        conn,
      });
      return { paymentId, receiptId, status, newPaid, remaining };
    });

    const payment = await queryOne<Record<string, any>>(
      `SELECT p.*, i.invoice_number, s.tracking_reference, r.id AS receipt_id, r.receipt_number, u.name AS recorded_by_name
       FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN shipments s ON s.id = p.shipment_id
       LEFT JOIN receipts r ON r.payment_id = p.id LEFT JOIN users u ON u.id = p.recorded_by WHERE p.id = ?`,
      [result.paymentId],
    );
    res.status(201).json({
      payment: mapPayment(payment!),
      summary: {
        total: formatCents(result.newPaid + result.remaining),
        paid: formatCents(result.newPaid),
        remaining: formatCents(result.remaining),
        status: result.status,
      },
      receiptId: result.receiptId,
    });
  }),
);

router.post(
  '/:id/reverse',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(z.object({ reason: z.string().trim().min(1, 'A reversal reason is required').max(255) }), req.body);
    const user = (req as AuthedRequest).user;
    const summary = await withTransaction(async (conn) => {
      const [rows] = await conn.query('SELECT * FROM payments WHERE id = ? FOR UPDATE', [id]);
      const payment = (rows as Record<string, any>[])[0];
      if (!payment) throw ApiError.notFound('Payment not found');
      if (payment.status === 'reversed') throw ApiError.conflict('This payment has already been reversed');
      await conn.execute('INSERT INTO payment_reversals (payment_id, amount, reason, created_by, created_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3))', [
        id,
        payment.amount,
        body.reason,
        user.id,
      ]);
      await conn.execute("UPDATE payments SET status = 'reversed' WHERE id = ?", [id]);
      const result = await recomputeInvoicePaid(conn, Number(payment.invoice_id));
      await writeAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: 'payment_reversed',
        entityType: 'payment',
        entityId: id,
        context: { invoiceId: Number(payment.invoice_id), amount: payment.amount, reason: body.reason },
        ip: clientIp(req),
        conn,
      });
      return result;
    });
    res.json({ ok: true, invoice: { paid: formatCents(summary.paidCents), status: summary.status, total: formatCents(summary.totalCents) } });
  }),
);

export default router;
