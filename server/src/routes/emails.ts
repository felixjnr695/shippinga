import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne } from '../db/pool';
import { ApiError, asyncHandler } from '../lib/errors';
import { parseBody, parsePagination, likeTerm } from '../lib/http';
import { toMysqlUtc } from '../lib/datetime';
import { config } from '../config';
import { formatCents, parseCents } from '../lib/money';
import { sendEmail, isValidEmail } from '../services/email';
import { renderInvoicePdf } from '../services/invoice-document';
import { getCompanySettings } from '../services/settings';
import { SHIPMENT_STATUS_LABELS, humanize, type ShipmentStatus } from '../lib/constants';
import { writeAudit } from '../lib/audit';
import { clientIp } from '../lib/auth';
import type { AuthedRequest } from '../middleware/auth';

const router = Router();

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function wrap(companyName: string, bodyHtml: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:system-ui,-apple-system,Segoe UI,Arial,sans-serif;color:#0f172a">
  <div style="max-width:600px;margin:0 auto;padding:24px">
    <div style="background:#0b2545;color:#fff;padding:20px 24px;border-radius:12px 12px 0 0;font-size:18px;font-weight:700">${esc(companyName)}</div>
    <div style="background:#fff;padding:24px;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 12px 12px;line-height:1.6">${bodyHtml}</div>
    <p style="color:#64748b;font-size:12px;margin-top:16px">This message was sent because of your shipment or invoice with ${esc(companyName)}. Please contact us if you received it in error.</p>
  </div></body></html>`;
}

function moneyLabel(cents: number, currency: string): string {
  return `${currency} ${formatCents(cents)}`;
}

function textFromHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h\d|tr|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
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
      where.push('(el.to_email LIKE ? OR el.subject LIKE ? OR el.message_type LIKE ?)');
      params.push(term, term, term);
    }
    if (req.query.status) {
      where.push('el.status = ?');
      params.push(String(req.query.status));
    }
    if (req.query.type) {
      where.push('el.message_type = ?');
      params.push(String(req.query.type));
    }
    if (req.query.from) {
      where.push('el.created_at >= ?');
      params.push(toMysqlUtc(req.query.from));
    }
    if (req.query.to) {
      where.push('el.created_at <= ?');
      params.push(toMysqlUtc(req.query.to));
    }
    const whereSql = where.join(' AND ');
    const count = await queryOne<{ total: number }>(`SELECT COUNT(*) AS total FROM email_logs el WHERE ${whereSql}`, params);
    const rows = await query<Record<string, any>>(
      `SELECT el.*, u.name AS sent_by_name FROM email_logs el LEFT JOIN users u ON u.id = el.sent_by
       WHERE ${whereSql} ORDER BY el.created_at DESC, el.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );
    res.json({
      items: rows.map((r) => ({
        id: Number(r.id),
        to: r.to_email,
        subject: r.subject,
        messageType: r.message_type,
        relatedType: r.related_type,
        relatedId: r.related_id === null ? null : Number(r.related_id),
        status: r.status,
        provider: r.provider,
        providerResponse: r.provider_response,
        error: r.error,
        sentBy: r.sent_by_name ?? null,
        createdAt: r.created_at,
      })),
      page,
      pageSize,
      total: Number(count?.total ?? 0),
    });
  }),
);

router.post(
  '/invoices/:id/send',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(z.object({ to: z.string().trim().max(255).optional(), message: z.string().trim().max(4000).optional() }), req.body ?? {});
    const invoice = await queryOne<Record<string, any>>('SELECT * FROM invoices WHERE id = ?', [id]);
    if (!invoice) throw ApiError.notFound('Invoice not found');
    const company = await getCompanySettings();
    const to = (body.to || invoice.billing_email || '').trim();
    if (!isValidEmail(to)) throw ApiError.unprocessable('A valid recipient email is required');
    const { pdf, invoiceNumber } = await renderInvoicePdf(id);
    const balance = parseCents(invoice.total) - parseCents(invoice.amount_paid);
    const portalLink = `${config.publicSiteUrl}/contact`;
    const html = wrap(
      company.name,
      `<p>Dear ${esc(invoice.billing_name || 'customer')},</p>
       <p>Please find attached invoice <strong>${esc(invoiceNumber)}</strong>.</p>
       <table style="width:100%;border-collapse:collapse;margin:16px 0">
         <tr><td style="padding:6px 0;color:#475569">Invoice total</td><td style="text-align:right;font-weight:600">${esc(moneyLabel(parseCents(invoice.total), invoice.currency))}</td></tr>
         <tr><td style="padding:6px 0;color:#475569">Amount paid</td><td style="text-align:right">${esc(moneyLabel(parseCents(invoice.amount_paid), invoice.currency))}</td></tr>
         <tr><td style="padding:6px 0;color:#475569">Balance due</td><td style="text-align:right;font-weight:700">${esc(moneyLabel(balance, invoice.currency))}</td></tr>
         ${invoice.due_date ? `<tr><td style="padding:6px 0;color:#475569">Due date</td><td style="text-align:right">${esc(String(invoice.due_date))}</td></tr>` : ''}
       </table>
       ${body.message ? `<p>${esc(body.message).replace(/\n/g, '<br>')}</p>` : ''}
       ${invoice.terms ? `<p style="color:#475569">${esc(invoice.terms)}</p>` : ''}
       <p>If you have any questions, reply to this email or contact us via <a href="${esc(portalLink)}">${esc(portalLink)}</a>.</p>
       <p>Kind regards,<br>${esc(company.name)}</p>`,
    );
    const text = textFromHtml(html);
    const result = await sendEmail({
      to,
      subject: `Invoice ${invoiceNumber} from ${company.name}`,
      html,
      text,
      replyTo: company.email || undefined,
      messageType: 'invoice',
      relatedType: 'invoice',
      relatedId: id,
      attachments: [{ filename: `${invoiceNumber || `invoice-${id}`}.pdf`, content: pdf, contentType: 'application/pdf' }],
      sentBy: (req as AuthedRequest).user.id,
    });
    await writeAudit({
      actorId: (req as AuthedRequest).user.id,
      actorEmail: (req as AuthedRequest).user.email,
      action: 'invoice_emailed',
      entityType: 'invoice',
      entityId: id,
      context: { to, status: result.status, logId: result.logId, redirectedTo: result.redirectedTo ?? null },
      ip: clientIp(req),
    });
    if (!result.ok) throw ApiError.unprocessable(result.error || 'The email could not be sent');
    res.json({ ok: true, status: result.status, logId: result.logId, redirectedTo: result.redirectedTo ?? null });
  }),
);

router.post(
  '/invoices/:id/payment-instructions',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(z.object({ to: z.string().trim().max(255).optional(), message: z.string().trim().max(4000).optional() }), req.body ?? {});
    const invoice = await queryOne<Record<string, any>>('SELECT * FROM invoices WHERE id = ?', [id]);
    if (!invoice) throw ApiError.notFound('Invoice not found');
    const company = await getCompanySettings();
    const to = (body.to || invoice.billing_email || '').trim();
    if (!isValidEmail(to)) throw ApiError.unprocessable('A valid recipient email is required');
    const balance = parseCents(invoice.total) - parseCents(invoice.amount_paid);
    const contactLines = [company.email, company.phone].filter(Boolean).map(esc).join(' &middot; ');
    const html = wrap(
      company.name,
      `<p>Dear ${esc(invoice.billing_name || 'customer')},</p>
       <p>This is a payment reminder for invoice <strong>${esc(invoice.invoice_number || String(id))}</strong>. Please quote this reference when making payment so we can allocate it correctly.</p>
       <table style="width:100%;border-collapse:collapse;margin:16px 0">
         <tr><td style="padding:6px 0;color:#475569">Outstanding balance</td><td style="text-align:right;font-weight:700">${esc(moneyLabel(balance, invoice.currency))}</td></tr>
         ${invoice.due_date ? `<tr><td style="padding:6px 0;color:#475569">Due date</td><td style="text-align:right">${esc(String(invoice.due_date))}</td></tr>` : ''}
       </table>
       ${invoice.terms ? `<p style="color:#475569">${esc(invoice.terms)}</p>` : ''}
       ${body.message ? `<p>${esc(body.message).replace(/\n/g, '<br>')}</p>` : ''}
       <p>To arrange or confirm payment, please contact us${contactLines ? `: ${contactLines}` : ''}. Our team will confirm receipt and provide a receipt once payment has been recorded.</p>
       <p>Kind regards,<br>${esc(company.name)}</p>`,
    );
    const result = await sendEmail({
      to,
      subject: `Payment reminder - invoice ${invoice.invoice_number || id}`,
      html,
      text: textFromHtml(html),
      replyTo: company.email || undefined,
      messageType: 'payment_instructions',
      relatedType: 'invoice',
      relatedId: id,
      sentBy: (req as AuthedRequest).user.id,
    });
    await writeAudit({
      actorId: (req as AuthedRequest).user.id,
      actorEmail: (req as AuthedRequest).user.email,
      action: 'payment_instructions_sent',
      entityType: 'invoice',
      entityId: id,
      context: { to, status: result.status, logId: result.logId },
      ip: clientIp(req),
    });
    if (!result.ok) throw ApiError.unprocessable(result.error || 'The email could not be sent');
    res.json({ ok: true, status: result.status, logId: result.logId, redirectedTo: result.redirectedTo ?? null });
  }),
);

router.post(
  '/shipments/:id/notify',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const body = parseBody(
      z.object({ to: z.string().trim().max(255).optional(), subject: z.string().trim().max(200).optional(), message: z.string().trim().max(4000).optional() }),
      req.body ?? {},
    );
    const shipment = await queryOne<Record<string, any>>('SELECT * FROM shipments WHERE id = ?', [id]);
    if (!shipment) throw ApiError.notFound('Shipment not found');
    const company = await getCompanySettings();
    const to = (body.to || shipment.recipient_email || '').trim();
    if (!isValidEmail(to)) throw ApiError.unprocessable('A valid recipient email is required');
    const latest = await queryOne<Record<string, any>>(
      'SELECT * FROM tracking_events WHERE shipment_id = ? AND is_public = 1 AND is_active = 1 AND superseded_by_id IS NULL ORDER BY event_at DESC, id DESC LIMIT 1',
      [id],
    );
    const status = (latest?.status || shipment.status) as ShipmentStatus;
    const statusLabel = SHIPMENT_STATUS_LABELS[status] || humanize(String(status));
    const trackUrl = `${config.publicSiteUrl}/track?tracking=${encodeURIComponent(shipment.tracking_reference)}`;
    const html = wrap(
      company.name,
      `<p>Dear ${esc(shipment.recipient_name || shipment.sender_name || 'customer')},</p>
       <p>An update is available for your shipment <strong>${esc(shipment.tracking_reference)}</strong>.</p>
       <table style="width:100%;border-collapse:collapse;margin:16px 0">
         <tr><td style="padding:6px 0;color:#475569">Current status</td><td style="text-align:right;font-weight:700">${esc(statusLabel)}</td></tr>
         <tr><td style="padding:6px 0;color:#475569">Route</td><td style="text-align:right">${esc(shipment.origin)} &rarr; ${esc(shipment.destination)}</td></tr>
         ${latest?.location_name ? `<tr><td style="padding:6px 0;color:#475569">Location</td><td style="text-align:right">${esc(latest.location_name)}</td></tr>` : ''}
         ${latest?.event_at ? `<tr><td style="padding:6px 0;color:#475569">Updated</td><td style="text-align:right">${esc(new Date(latest.event_at).toISOString().slice(0, 16).replace('T', ' '))} UTC</td></tr>` : ''}
       </table>
       ${latest?.description ? `<p>${esc(latest.description)}</p>` : ''}
       ${body.message ? `<p>${esc(body.message).replace(/\n/g, '<br>')}</p>` : ''}
       <p>Track your shipment: <a href="${esc(trackUrl)}">${esc(trackUrl)}</a></p>
       <p>Kind regards,<br>${esc(company.name)}</p>`,
    );
    const subject = body.subject || `Shipment update - ${shipment.tracking_reference}`;
    const result = await sendEmail({
      to,
      subject,
      html,
      text: textFromHtml(html),
      replyTo: company.email || undefined,
      messageType: 'shipment_notification',
      relatedType: 'shipment',
      relatedId: id,
      sentBy: (req as AuthedRequest).user.id,
    });
    await writeAudit({
      actorId: (req as AuthedRequest).user.id,
      actorEmail: (req as AuthedRequest).user.email,
      action: 'shipment_notification_sent',
      entityType: 'shipment',
      entityId: id,
      context: { to, status: result.status, logId: result.logId },
      ip: clientIp(req),
    });
    if (!result.ok) throw ApiError.unprocessable(result.error || 'The email could not be sent');
    res.json({ ok: true, status: result.status, logId: result.logId, redirectedTo: result.redirectedTo ?? null });
  }),
);

export default router;
