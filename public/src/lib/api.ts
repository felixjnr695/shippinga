const BASE = ((import.meta.env.VITE_API_URL as string | undefined) || '').replace(/\/+$/, '');

export class PublicApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, string>;
  constructor(status: number, code: string, message: string, details?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(BASE + path, {
      ...init,
      headers: { Accept: 'application/json', ...(init.headers || {}) },
    });
  } catch {
    throw new PublicApiError(0, 'network_error', 'We could not reach the GTN service. Please check your connection and try again.');
  }
  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const error = (payload as { error?: { code?: string; message?: string; details?: Record<string, string> } } | null)?.error;
    throw new PublicApiError(
      response.status,
      error?.code || 'error',
      error?.message || 'Something went wrong. Please try again.',
      error?.details,
    );
  }
  return payload as T;
}

function idempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey() },
    body: JSON.stringify(body),
  });
}

export interface TrackingParty {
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

export interface TrackingEvent {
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

export interface TransitLocation {
  name: string;
  address: string | null;
}

export interface TrackingShipment {
  trackingReference: string;
  currentStatus: string;
  bookingDate: string | null;
  lastTrackingUpdate: string | null;
  estimatedDeliveryDate: string | null;
  origin: string | null;
  destination: string | null;
  sender: TrackingParty;
  receiver: TrackingParty;
  parcelDescription: string | null;
  parcelType: string | null;
  quantity: number | null;
  weightKg: number | null;
  packageDimensions: { lengthCm: number | null; widthCm: number | null; heightCm: number | null } | null;
  specialHandling: string | null;
  customsInfo: string | null;
  declaredValue: { amount: string; currency: string | null } | null;
  transitLocations: TransitLocation[];
  latestUpdate: TrackingEvent | null;
  timeline: TrackingEvent[];
  mapEvents: Array<Pick<TrackingEvent, 'status' | 'title' | 'eventAt' | 'locationName' | 'latitude' | 'longitude'>>;
  hasMapData: boolean;
}

export interface MapConfig {
  tileUrl: string;
  attribution: string;
  defaultLat: number | null;
  defaultLng: number | null;
  defaultZoom: number;
}

export const publicApi = {
  tracking(reference: string): Promise<{ shipment: TrackingShipment }> {
    return request(`/api/public/tracking/${encodeURIComponent(reference)}`);
  },
  trackingDocumentUrl(reference: string): string {
    return `${BASE}/api/public/tracking/${encodeURIComponent(reference)}/document.pdf`;
  },
  mapConfig(): Promise<MapConfig> {
    return request('/api/public/map-config');
  },
  submitQuote(body: Record<string, unknown>): Promise<{ ok: boolean; reference: string; duplicate?: boolean }> {
    return postJson('/api/public/quote', body);
  },
  submitContact(body: Record<string, unknown>): Promise<{ ok: boolean; reference: string; duplicate?: boolean }> {
    return postJson('/api/public/contact', body);
  },
};
