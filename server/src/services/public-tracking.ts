/**
 * Public tracking projection.
 *
 * The public tracking endpoint must never expose raw shipment rows. This module
 * is the single, explicit allowlist that turns persisted shipment/event data
 * into the customer-safe payload rendered on /track.
 */

export interface PublicParty {
  name: string | null;
  company: string | null;
  address: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  emailMasked: string | null;
  phoneMasked: string | null;
}

export interface PublicTrackingEvent {
  status: string;
  title: string;
  description: string | null;
  eventAt: string | null;
  locationName: string | null;
  locationAddress: string | null;
  hasCoordinates: boolean;
  latitude: number | null;
  longitude: number | null;
}

export interface PublicTransitLocation {
  name: string;
  address: string | null;
}

export interface PublicDeclaredValue {
  amount: string;
  currency: string | null;
}

export interface PublicPackageDimensions {
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
}

export interface PublicTrackingShipment {
  trackingReference: string;
  currentStatus: string;
  bookingDate: string | null;
  lastTrackingUpdate: string | null;
  estimatedDeliveryDate: string | null;
  origin: string | null;
  destination: string | null;
  sender: PublicParty;
  receiver: PublicParty;
  parcelDescription: string | null;
  parcelType: string | null;
  quantity: number | null;
  weightKg: number | null;
  packageDimensions: PublicPackageDimensions | null;
  specialHandling: string | null;
  customsInfo: string | null;
  declaredValue: PublicDeclaredValue | null;
  transitLocations: PublicTransitLocation[];
  latestUpdate: PublicTrackingEvent | null;
  timeline: PublicTrackingEvent[];
  mapEvents: Array<Pick<PublicTrackingEvent, 'status' | 'title' | 'eventAt' | 'locationName' | 'latitude' | 'longitude'>>;
  hasMapData: boolean;
}

function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s || null;
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function decimalString(value: unknown): string | null {
  const n = numberOrNull(value);
  return n === null ? null : n.toFixed(2);
}

/** Mask an email address so the domain remains recognizable but the identity does not. */
export function maskEmail(value: unknown): string | null {
  const email = text(value);
  if (!email) return null;
  const at = email.lastIndexOf('@');
  if (at <= 0 || at === email.length - 1) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  return `${local.slice(0, 1)}${local.length > 1 ? '•••' : ''}@${domain}`;
}

/** Mask a phone number, retaining only the last four digits when available. */
export function maskPhone(value: unknown): string | null {
  const phone = text(value);
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length <= 4) return '••••';
  return `•••• ${digits.slice(-4)}`;
}

function party(row: Record<string, any>, prefix: 'sender' | 'recipient'): PublicParty {
  return {
    name: text(row[`${prefix}_name`]),
    company: text(row[`${prefix}_company`]),
    address: text(row[`${prefix}_address`]),
    city: text(row[`${prefix}_city`]),
    region: text(row[`${prefix}_region`]),
    postalCode: text(row[`${prefix}_postal_code`]),
    country: text(row[`${prefix}_country`]),
    emailMasked: maskEmail(row[`${prefix}_email`]),
    phoneMasked: maskPhone(row[`${prefix}_phone`]),
  };
}

function mapEvent(row: Record<string, any>): PublicTrackingEvent {
  const latitude = numberOrNull(row.latitude);
  const longitude = numberOrNull(row.longitude);
  const hasCoordinates = latitude !== null && longitude !== null;
  return {
    status: String(row.status),
    title: String(row.title),
    description: text(row.description),
    eventAt: text(row.event_at),
    locationName: text(row.location_name),
    locationAddress: text(row.location_address),
    hasCoordinates,
    latitude: hasCoordinates ? latitude : null,
    longitude: hasCoordinates ? longitude : null,
  };
}

/**
 * Build the public-safe shipment payload. Only fields explicitly listed here
 * are returned; internal notes, financial data, staff metadata and raw contact
 * details are never copied through.
 */
export function buildPublicTracking(
  shipment: Record<string, any>,
  eventRows: Array<Record<string, any>>,
): PublicTrackingShipment {
  const timeline = eventRows.map(mapEvent);
  const latest = timeline.length ? timeline[timeline.length - 1] : null;

  const mapEvents = timeline
    .filter((event) => event.hasCoordinates)
    .map((event) => ({
      status: event.status,
      title: event.title,
      eventAt: event.eventAt,
      locationName: event.locationName,
      latitude: event.latitude,
      longitude: event.longitude,
    }));

  const seenLocations = new Set<string>();
  const transitLocations: PublicTransitLocation[] = [];
  for (const event of timeline) {
    if (!event.locationName || seenLocations.has(event.locationName)) continue;
    seenLocations.add(event.locationName);
    transitLocations.push({ name: event.locationName, address: event.locationAddress });
  }

  const lengthCm = numberOrNull(shipment.package_length_cm);
  const widthCm = numberOrNull(shipment.package_width_cm);
  const heightCm = numberOrNull(shipment.package_height_cm);
  const hasDimensions = lengthCm !== null || widthCm !== null || heightCm !== null;

  const showDeclaredValue = Boolean(Number(shipment.show_declared_value));
  const declaredAmount = decimalString(shipment.declared_value);
  const declaredValue: PublicDeclaredValue | null =
    showDeclaredValue && declaredAmount !== null
      ? { amount: declaredAmount, currency: text(shipment.declared_value_currency) }
      : null;

  return {
    trackingReference: String(shipment.tracking_reference),
    currentStatus: String(shipment.status),
    bookingDate: text(shipment.created_at),
    lastTrackingUpdate: latest?.eventAt ?? null,
    estimatedDeliveryDate: text(shipment.estimated_delivery_date),
    origin: text(shipment.origin),
    destination: text(shipment.destination),
    sender: party(shipment, 'sender'),
    receiver: party(shipment, 'recipient'),
    parcelDescription: text(shipment.parcel_description),
    parcelType: text(shipment.parcel_type),
    quantity: numberOrNull(shipment.quantity),
    weightKg: numberOrNull(shipment.weight_kg),
    packageDimensions: hasDimensions ? { lengthCm, widthCm, heightCm } : null,
    specialHandling: text(shipment.special_handling),
    customsInfo: showDeclaredValue ? text(shipment.customs_info) : null,
    declaredValue,
    transitLocations,
    latestUpdate: latest,
    timeline,
    mapEvents,
    hasMapData: mapEvents.length > 0,
  };
}
