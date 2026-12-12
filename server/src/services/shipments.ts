import { execute, query, queryOne } from '../db/pool';
import { formatCents } from '../lib/money';
import { trackingReference } from '../lib/ids';
import { ApiError } from '../lib/errors';
import { findOrCreateCustomerByEmail } from './crm';

export interface ShipmentFinancialSummary {
  invoiceCount: number;
  invoiceTotalCents: number;
  paidTotalCents: number;
  outstandingCents: number;
  invoices: Array<Record<string, unknown>>;
}

/** Compute a shipment's financial position from real invoices and confirmed payments. */
export async function getShipmentFinancials(shipmentId: number): Promise<ShipmentFinancialSummary> {
  const invoices = await query<Record<string, any>>(
    `SELECT i.id, i.invoice_number, i.status, i.currency, i.total, i.amount_paid, i.issue_date, i.due_date, i.created_at,
            (SELECT COUNT(*) FROM payments p WHERE p.invoice_id = i.id AND p.status = 'confirmed') AS payment_count
     FROM invoices i WHERE i.shipment_id = ? ORDER BY i.created_at ASC, i.id ASC`,
    [shipmentId],
  );

  let invoiceTotalCents = 0;
  let paidTotalCents = 0;
  const mapped = invoices.map((inv) => {
    const totalCents = Math.round(Number(inv.total) * 100);
    const paidCents = Math.round(Number(inv.amount_paid) * 100);
    if (inv.status !== 'void') {
      invoiceTotalCents += totalCents;
      paidTotalCents += paidCents;
    }
    return {
      id: Number(inv.id),
      invoiceNumber: inv.invoice_number,
      status: inv.status,
      currency: inv.currency,
      total: inv.total,
      amountPaid: inv.amount_paid,
      balance: formatCents(totalCents - paidCents),
      issueDate: inv.issue_date,
      dueDate: inv.due_date,
      paymentCount: Number(inv.payment_count),
      createdAt: inv.created_at,
    };
  });

  return {
    invoiceCount: invoices.length,
    invoiceTotalCents,
    paidTotalCents,
    outstandingCents: invoiceTotalCents - paidTotalCents,
    invoices: mapped,
  };
}

/** Reconcile an invoice status from its confirmed payments (issued invoices only). */
export function invoiceStatusFor(totalCents: number, paidCents: number, dueDate: string | null, current: string): string {
  if (current === 'void' || current === 'draft') return current;
  if (paidCents >= totalCents && totalCents > 0) return 'paid';
  if (paidCents > 0) return 'partially_paid';
  // unpaid issued invoice: overdue if past due date
  if (dueDate) {
    const today = new Date().toISOString().slice(0, 10);
    if (dueDate < today) return 'overdue';
  }
  return 'issued';
}

export async function shipmentExists(shipmentId: number): Promise<boolean> {
  const row = await queryOne('SELECT id FROM shipments WHERE id = ? LIMIT 1', [shipmentId]);
  return Boolean(row);
}

export interface ShipmentInput {
  senderName: string;
  senderCompany?: string | null;
  senderEmail?: string | null;
  senderPhone?: string | null;
  senderAddress?: string | null;
  senderCity?: string | null;
  senderRegion?: string | null;
  senderPostalCode?: string | null;
  senderCountry?: string | null;
  recipientName: string;
  recipientCompany?: string | null;
  recipientEmail?: string | null;
  recipientPhone?: string | null;
  recipientAddress?: string | null;
  recipientCity?: string | null;
  recipientRegion?: string | null;
  recipientPostalCode?: string | null;
  recipientCountry?: string | null;
  origin: string;
  destination: string;
  estimatedDeliveryDate?: string | null;
  parcelDescription?: string | null;
  parcelType?: string | null;
  quantity?: number | null;
  weightKg?: string | null;
  packageLengthCm?: string | null;
  packageWidthCm?: string | null;
  packageHeightCm?: string | null;
  specialHandling?: string | null;
  customsInfo?: string | null;
  declaredValue?: string | null;
  declaredValueCurrency?: string | null;
  showDeclaredValue?: boolean;
  serviceType?: string | null;
  customerId?: number | null;
  status?: string;
}

function nz(v: string | null | undefined): string | null {
  const s = (v ?? '').toString().trim();
  return s ? s : null;
}

export async function createShipment(input: ShipmentInput, actorId: number): Promise<{ id: number; trackingReference: string }> {
  let customerId = input.customerId ?? null;
  if (!customerId && input.recipientEmail) {
    customerId = await findOrCreateCustomerByEmail({
      name: input.recipientName,
      company: input.recipientCompany,
      email: input.recipientEmail,
      phone: input.recipientPhone,
      address: input.recipientAddress,
    });
  }
  const status = input.status || 'created';
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const reference = trackingReference();
    try {
      const result = await execute(
        `INSERT INTO shipments (tracking_reference, status, customer_id, sender_name, sender_company, sender_email, sender_phone, sender_address,
           sender_city, sender_region, sender_postal_code, sender_country,
           recipient_name, recipient_company, recipient_email, recipient_phone, recipient_address,
           recipient_city, recipient_region, recipient_postal_code, recipient_country,
           origin, destination, estimated_delivery_date,
           parcel_description, parcel_type, quantity, weight_kg,
           package_length_cm, package_width_cm, package_height_cm,
           special_handling, customs_info, declared_value, declared_value_currency, show_declared_value,
           service_type, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [
          reference,
          status,
          customerId,
          input.senderName,
          nz(input.senderCompany),
          nz(input.senderEmail),
          nz(input.senderPhone),
          nz(input.senderAddress),
          nz(input.senderCity),
          nz(input.senderRegion),
          nz(input.senderPostalCode),
          nz(input.senderCountry),
          input.recipientName,
          nz(input.recipientCompany),
          nz(input.recipientEmail),
          nz(input.recipientPhone),
          nz(input.recipientAddress),
          nz(input.recipientCity),
          nz(input.recipientRegion),
          nz(input.recipientPostalCode),
          nz(input.recipientCountry),
          input.origin,
          input.destination,
          nz(input.estimatedDeliveryDate),
          nz(input.parcelDescription),
          nz(input.parcelType),
          input.quantity ?? null,
          nz(input.weightKg),
          nz(input.packageLengthCm),
          nz(input.packageWidthCm),
          nz(input.packageHeightCm),
          nz(input.specialHandling),
          nz(input.customsInfo),
          nz(input.declaredValue),
          nz(input.declaredValueCurrency),
          input.showDeclaredValue ? 1 : 0,
          nz(input.serviceType),
          actorId,
        ],
      );
      return { id: result.insertId, trackingReference: reference };
    } catch (err) {
      lastError = err;
      if ((err as { code?: string }).code === 'ER_DUP_ENTRY') continue;
      throw err;
    }
  }
  void lastError;
  throw ApiError.conflict('Could not generate a unique tracking reference. Please try again.');
}
