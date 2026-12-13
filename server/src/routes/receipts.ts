import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne } from '../db/pool';
import { ApiError, asyncHandler } from '../lib/errors';
import { parseBody, parsePagination, likeTerm } from '../lib/http';
import { parseCents } from '../lib/money';
import { toDateOnly } from '../lib/datetime';
import { writeAudit } from '../lib/audit';
import { clientIp } from '../lib/auth';
import { getCompanySettings } from '../services/settings';
import { buildReceiptPdf } from '../services/pdf';
import { sendEmail, isValidEmail } from '../services/email';
import type { AuthedRequest } from '../middleware/auth';

const router = Router();

function mapReceipt(row: Record<string, any>) {
  return {
    id: Number(row.id),
    receiptNumber: row.receipt_number,
    paymentId: Number(row.payment_id),
    paymentReference: row.payment_reference ?? null,
    invoiceId: Number(row.invoice_id),
    invoiceNumber: row.invoice_number ?? null,
    shipmentId: Number(row.shipment_id),
    trackingReference: row.tracking_reference ?? null,
    amount: row.amount,
    currency: row.currency,
    paymentDate: row.payment_date,
    invoiceTotal: row.invoice_total,
    totalPaidAfter: row.total_paid_after,
    remainingAfter: row.remaining_after,
    verificationRef: row.verification_ref,
    issuedAt: row.issued_at,
    paymentStatus: row.payment_status ?? null,
    customerName: row.billing_name ?? null,
    customerCompany: row.billing_company ?? null,
    customerEmail: row.billing_email ?? null,
  };
}

let paymentRefColumn: boolean | null = null;

async function hasPaymentReferenceColumn(): Promise<boolean> {
  if (paymentRefColumn === null) {
    const row = await queryOne<{ c: number }>(
      `SELECT COUNT(*) AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'payment_reference'`,
    );
    paymentRefColumn = Number(row?.c ?? 0) > 0;
  }
  return paymentRefColumn;
}

function receiptSelect(withPaymentReference: boolean): string {
  return `SELECT r.*, i.invoice_number, i.billing_name, i.billing_company, i.billing_email, s.tracking_reference, p.status AS payment_status${withPaymentReference ? ', p.payment_reference' : ''}
  FROM receipts r JOIN invoices i ON i.id = r.invoice_id JOIN shipments s ON s.id = r.shipment_id JOIN payments p ON p.id = r.payment_id`;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset } = parsePagination(req);
    const withPaymentReference = await hasPaymentReferenceColumn();
    const select = receiptSelect(withPaymentReference);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    const q = String(req.query.q || '').trim();
    if (q) {
      const term = likeTerm(q);
      if (withPaymentReference) {
        where.push('(r.receipt_number LIKE ? OR p.payment_reference LIKE ? OR i.invoice_number LIKE ? OR s.tracking_reference LIKE ? OR r.verification_ref LIKE ?)');
        params.push(term, term, term, term, term);
      } else {
        where.push('(r.receipt_number LIKE ? OR i.invoice_number LIKE ? OR s.tracking_reference LIKE ? OR r.verification_ref LIKE ?)');
        params.push(term, term, term, term);
      }
    }
    if (req.query.invoiceId) {
      where.push('r.invoice_id = ?');
      params.push(Number(req.query.invoiceId));
    }
    if (req.query.shipmentId) {
      where.push('r.shipment_id = ?');
      params.push(Number(req.query.shipmentId));
    }
    if (req.query.from) {
      where.push('r.payment_date >= ?');
      params.push(toDateOnly(req.query.from));
    }
    if (req.query.to) {
      where.push('r.payment_date <= ?');
      params.push(toDateOnly(req.query.to));
    }
    const whereSql = where.join(' AND ');
    const base = `${select} WHERE ${whereSql}`;
    const count = await queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM (${base}) t`, params);
    const sum = await queryOne<{ amount: string }>(`SELECT COALESCE(SUM(amount), 0) AS amount FROM (${base}) t`, params);
    const rows = await query<Record<string, any>>(`${base} ORDER BY r.issued_at DESC, r.id DESC LIMIT ? OFFSET ?`, [...params, pageSize, offset]);
    res.json({ items: rows.map(mapReceipt), page, pageSize, total: Number(count?.total ?? 0), totalAmount: String(sum?.amount ?? '0') });
  }),
);

async function loadReceipt(id: number) {
  const withPaymentReference = await hasPaymentReferenceColumn();
  const row = await queryOne<Record<string, any>>(`${receiptSelect(withPaymentReference)} WHERE r.id = ?`, [id]);
  if (!row) throw ApiError.notFound('Receipt not found');
  const payment = await queryOne<Record<string, any>>('SELECT * FROM payments WHERE id = ?', [row.payment_id]);
  const receipt = mapReceipt(row);
  if (payment?.payment_reference) receipt.paymentReference = String(payment.payment_reference);
  return { receipt, raw: row, payment };
}

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const detail = await loadReceipt(Number(req.params.id));
    res.json({
      receipt: detail.receipt,
      payment: detail.payment
        ? {
            paymentReference: detail.payment.payment_reference ?? null,
            referenceNumber: detail.payment.reference_number,
            payerName: detail.payment.payer_name,
            note: detail.payment.note,
            status: detail.payment.status,
            createdAt: detail.payment.created_at,
          }
        : null,
    });
  }),
);

async function renderPdf(id: number): Promise<{ pdf: Buffer; filename: string; receipt: Record<string, any> }> {
  const detail = await loadReceipt(id);
  const company = await getCompanySettings();
  const r = detail.raw;
  const pdf = await buildReceiptPdf(
    {
      receiptNumber: r.receipt_number,
      verificationRef: r.verification_ref,
      paymentDate: r.payment_date,
      currency: r.currency,
      amountCents: parseCents(r.amount),
      invoiceNumber: r.invoice_number,
      invoiceTotalCents: parseCents(r.invoice_total),
      totalPaidAfterCents: parseCents(r.total_paid_after),
      remainingAfterCents: parseCents(r.remaining_after),
      trackingReference: r.tracking_reference,
      payerName: detail.payment?.payer_name ?? null,
      paymentReference: r.payment_reference || detail.payment?.payment_reference || null,
      transactionReference: detail.payment?.reference_number ?? null,
      customerName: r.billing_name || 'Customer',
      customerCompany: r.billing_company,
      customerEmail: r.billing_email,
    },
    company,
  );
  return { pdf, filename: `${r.receipt_number || `receipt-${id}`}.pdf`, receipt: detail.receipt };
}

router.get(
  '/:id/pdf',
  asyncHandler(async (req, res) => {
    const { pdf, filename } = await renderPdf(Number(req.params.id));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(pdf);
  }),
);

router.post(
  '/:id/email',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(z.object({ to: z.string().trim().email('Enter a valid email address').optional() }), req.body ?? {});
    const detail = await loadReceipt(id);
    const to = body.to || detail.raw.billing_email;
    if (!to || !isValidEmail(String(to))) throw ApiError.unprocessable('No verified customer email is available for this receipt');
    const { pdf, filename, receipt } = await renderPdf(id);
    const user = (req as AuthedRequest).user;
    const company = await getCompanySettings();
    const result = await sendEmail({
      to: String(to),
      subject: `Receipt ${receipt.receiptNumber} from ${company.name}`,
      messageType: 'receipt',
      relatedType: 'receipt',
      relatedId: id,
      sentBy: user.id,
      html: `<p>Hello${receipt.customerName ? ` ${receipt.customerName}` : ''},</p>
        <p>Please find attached receipt <strong>${receipt.receiptNumber}</strong> for payment of ${receipt.currency} ${receipt.amount} against invoice ${receipt.invoiceNumber}.</p>
        <p>Remaining balance after this payment: ${receipt.currency} ${receipt.remainingAfter}.</p>
        <p>Verification reference: ${receipt.verificationRef}</p>
        <p>Thank you,<br/>${company.name}</p>`,
      text: `Receipt ${receipt.receiptNumber}\nAmount: ${receipt.currency} ${receipt.amount}\nInvoice: ${receipt.invoiceNumber}\nRemaining: ${receipt.currency} ${receipt.remainingAfter}`,
      attachments: [{ filename, content: pdf, contentType: 'application/pdf' }],
    });
    await writeAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'receipt_emailed',
      entityType: 'receipt',
      entityId: id,
      context: { to: result.redirectedTo ? result.redirectedTo : String(to), status: result.status, emailLogId: result.logId },
      ip: clientIp(req),
    });
    if (!result.ok) throw new ApiError(502, 'email_failed', 'The receipt could not be sent. Check the email configuration and try again.');
    res.json({ ok: true, status: result.status, emailLogId: result.logId, redirectedTo: result.redirectedTo ?? null });
  }),
);

export default router;
