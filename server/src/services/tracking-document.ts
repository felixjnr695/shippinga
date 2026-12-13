import { queryOne, query } from '../db/pool';
import { ApiError } from '../lib/errors';
import { buildPublicTracking } from './public-tracking';
import { buildTrackingDocumentPdf } from './pdf';
import { getCompanySettings } from './settings';
import { config } from '../config';
import { safeFilenamePart } from './document-brand';

function fmtDate(value: unknown): string | null {
  if (!value) return null;
  const s = String(value);
  // handle mysql datetime/date
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + (s.length <= 10 ? 'T00:00:00Z' : 'Z'));
  if (Number.isNaN(d.getTime())) return s.slice(0, 16).replace('T', ' ');
  return d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

function fmtDateOnly(value: unknown): string | null {
  if (!value) return null;
  const s = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

export async function renderTrackingDocumentByReference(referenceRaw: string): Promise<{ pdf: Buffer; filename: string; reference: string }> {
  const reference = String(referenceRaw || '').trim().toUpperCase();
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
  if (!shipment || shipment.archived_at) throw ApiError.notFound('Shipment not found');

  const events = await query<Record<string, any>>(
    `SELECT id, status, title, description, event_at, location_name, location_address, latitude, longitude
     FROM tracking_events
     WHERE shipment_id = ? AND is_public = 1 AND is_active = 1 AND superseded_by_id IS NULL
     ORDER BY event_at ASC, id ASC`,
    [shipment.id],
  );

  const pub = buildPublicTracking(shipment, events);
  const company = await getCompanySettings();
  const baseUrl = (config.publicSiteUrl || 'https://globaltransportnetwork.org').replace(/\/$/, '');
  const trackingUrl = `${baseUrl}/track?tracking=${encodeURIComponent(pub.trackingReference)}`;

  const dims = pub.packageDimensions
    ? [pub.packageDimensions.lengthCm, pub.packageDimensions.widthCm, pub.packageDimensions.heightCm]
        .some((v) => v !== null)
      ? [pub.packageDimensions.lengthCm ?? '—', pub.packageDimensions.widthCm ?? '—', pub.packageDimensions.heightCm ?? '—'].join(' × ') + ' cm'
      : null
    : null;

  const pdf = await buildTrackingDocumentPdf({
    trackingReference: pub.trackingReference,
    status: pub.currentStatus,
    generatedAt: new Date().toISOString(),
    trackingUrl,
    origin: pub.origin,
    destination: pub.destination,
    bookingDate: fmtDateOnly(pub.bookingDate),
    estimatedDeliveryDate: fmtDateOnly(pub.estimatedDeliveryDate),
    latestUpdate: pub.lastTrackingUpdate ? fmtDate(pub.lastTrackingUpdate) : null,
    senderName: pub.sender.name,
    senderCompany: pub.sender.company,
    recipientName: pub.receiver.name,
    recipientCompany: pub.receiver.company,
    parcelDescription: pub.parcelDescription,
    parcelType: pub.parcelType,
    quantity: pub.quantity,
    weightKg: pub.weightKg,
    dimensions: dims,
    events: pub.timeline.map((e) => ({
      status: e.status,
      title: e.title,
      description: e.description,
      eventAt: e.eventAt ? fmtDate(e.eventAt) : null,
      locationName: e.locationName,
      locationAddress: e.locationAddress,
    })),
  }, company);

  return { pdf, filename: `GTN-Tracking-${safeFilenamePart(pub.trackingReference)}.pdf`, reference: pub.trackingReference };
}

export async function renderTrackingDocumentByShipmentId(id: number): Promise<{ pdf: Buffer; filename: string; reference: string }> {
  const row = await queryOne<{ tracking_reference: string }>('SELECT tracking_reference FROM shipments WHERE id = ? LIMIT 1', [id]);
  if (!row) throw ApiError.notFound('Shipment not found');
  return renderTrackingDocumentByReference(row.tracking_reference);
}
