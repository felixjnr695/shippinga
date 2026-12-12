import { query, queryOne } from '../db/pool';
import { formatCents, formatQuantityMilli, formatRate, parseCents, parseQuantityMilli } from '../lib/money';
import { ApiError } from '../lib/errors';
import { getCompanySettings } from './settings';
import { buildInvoicePdf } from './pdf';

function discountLabel(type: string, value: string): string | null {
  if (type === 'percent') return `Discount (${formatRate(Math.round(Number(value) * 10000))}%)`;
  if (type === 'fixed') return 'Discount';
  return null;
}

export async function renderInvoicePdf(invoiceId: number): Promise<{ pdf: Buffer; filename: string; invoiceNumber: string }> {
  const invoice = await queryOne<Record<string, any>>(
    `SELECT i.*, s.tracking_reference, s.origin, s.destination, s.status AS shipment_status
     FROM invoices i JOIN shipments s ON s.id = i.shipment_id WHERE i.id = ?`,
    [invoiceId],
  );
  if (!invoice) throw ApiError.notFound('Invoice not found');
  const items = await query<Record<string, any>>('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC, id ASC', [invoiceId]);
  const company = await getCompanySettings();
  const totalCents = parseCents(invoice.total);
  const paidCents = parseCents(invoice.amount_paid);
  const pdf = await buildInvoicePdf(
    {
      invoiceNumber: invoice.invoice_number,
      status: invoice.status,
      currency: invoice.currency,
      issueDate: invoice.issue_date,
      dueDate: invoice.due_date,
      billingName: invoice.billing_name,
      billingCompany: invoice.billing_company,
      billingEmail: invoice.billing_email,
      billingAddress: invoice.billing_address,
      items: items.map((i) => ({
        description: i.description,
        quantityDisplay: formatQuantityMilli(parseQuantityMilli(i.quantity)),
        unitPriceCents: parseCents(i.unit_price),
        lineTotalCents: parseCents(i.line_total),
      })),
      subtotalCents: parseCents(invoice.subtotal),
      discountLabel: discountLabel(invoice.discount_type, invoice.discount_value),
      discountAmountCents: parseCents(invoice.discount_amount),
      taxLabel: parseCents(invoice.tax_amount) > 0 ? `Tax (${formatRate(Math.round(Number(invoice.tax_rate) * 10000))}%)` : null,
      taxAmountCents: parseCents(invoice.tax_amount),
      totalCents,
      amountPaidCents: paidCents,
      balanceCents: totalCents - paidCents,
      terms: invoice.terms,
      notes: invoice.notes,
      trackingReference: invoice.tracking_reference,
      origin: invoice.origin,
      destination: invoice.destination,
      shipmentStatus: invoice.shipment_status,
    },
    company,
  );
  return { pdf, filename: `${invoice.invoice_number || `invoice-${invoiceId}`}.pdf`, invoiceNumber: invoice.invoice_number };
}

/** Inline money helpers are re-exported for routes that also need them. */
export { formatCents };
