import type {
  AuditLog,
  CurrentUser,
  Customer,
  CustomerDetail,
  Dashboard,
  EmailLog,
  Enquiry,
  EnquiryDetail,
  Invoice,
  InvoiceDetail,
  Paged,
  Payment,
  Quote,
  QuoteDetail,
  Receipt,
  ReceiptDetail,
  SettingsResponse,
  Shipment,
  ShipmentFinancials,
  ShipmentNote,
  TrackingEvent,
  UserAccount,
} from './types';

const BASE = ((import.meta.env.VITE_API_URL as string | undefined) || '').replace(/\/+$/, '');

export class ApiError extends Error {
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

function readCookie(name: string): string {
  const match = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : '';
}

export function apiUrl(path: string): string {
  return BASE + path;
}

function buildQuery(query?: Record<string, string | number | boolean | null | undefined>): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue;
    params.set(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

async function ensureCsrf(): Promise<string> {
  const existing = readCookie('gtn_csrf');
  if (existing) return existing;
  await fetch(apiUrl('/api/auth/csrf'), { credentials: 'include', headers: { Accept: 'application/json' } });
  return readCookie('gtn_csrf');
}

async function request<T>(
  method: string,
  path: string,
  options: { body?: unknown; query?: Record<string, string | number | boolean | null | undefined>; headers?: Record<string, string> } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (!['GET', 'HEAD'].includes(method)) {
    headers['X-CSRF-Token'] = await ensureCsrf();
  }
  const res = await fetch(apiUrl(path + buildQuery(options.query)), {
    method,
    credentials: 'include',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  if (!res.ok) {
    const error = (payload as { error?: { code?: string; message?: string; details?: Record<string, string> } } | null)?.error;
    const apiError = new ApiError(res.status, error?.code || 'error', error?.message || `Request failed (${res.status})`, error?.details);
    if (apiError.code === 'password_change_required') {
      window.dispatchEvent(new CustomEvent('gtn:password-required'));
    }
    throw apiError;
  }
  return payload as T;
}

export const api = {
  auth: {
    async me(): Promise<CurrentUser | null> {
      try {
        const res = await request<{ user: CurrentUser }>('GET', '/api/auth/me');
        return res.user;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    async primeCsrf(): Promise<void> {
      await ensureCsrf();
    },
    login(email: string, password: string): Promise<{ user: CurrentUser }> {
      return request('POST', '/api/auth/login', { body: { email, password } });
    },
    logout(): Promise<{ ok: boolean }> {
      return request('POST', '/api/auth/logout');
    },
    changePassword(currentPassword: string, newPassword: string): Promise<{ ok: boolean }> {
      return request('POST', '/api/auth/change-password', { body: { currentPassword, newPassword } });
    },
  },

  dashboard: {
    overview(query?: { from?: string; to?: string }): Promise<Dashboard> {
      return request('GET', '/api/dashboard/overview', { query });
    },
  },

  shipments: {
    list(query?: Record<string, string | number | boolean | null | undefined>): Promise<Paged<Shipment>> {
      return request('GET', '/api/shipments', { query });
    },
    get(id: number): Promise<{ shipment: Shipment; events: TrackingEvent[]; notes: ShipmentNote[]; financials: ShipmentFinancials }> {
      return request('GET', `/api/shipments/${id}`);
    },
    trackingDocumentUrl(id: number): string {
      return apiUrl(`/api/shipments/${id}/tracking-document.pdf`);
    },
    create(body: Record<string, unknown>): Promise<{ shipment: Shipment }> {
      return request('POST', '/api/shipments', { body });
    },
    update(id: number, body: Record<string, unknown>): Promise<{ shipment: Shipment }> {
      return request('PATCH', `/api/shipments/${id}`, { body });
    },
    archive(id: number): Promise<{ shipment: Shipment }> {
      return request('POST', `/api/shipments/${id}/archive`);
    },
    cancel(id: number, reason: string): Promise<{ shipment: Shipment }> {
      return request('POST', `/api/shipments/${id}/cancel`, { body: { reason } });
    },
    addEvent(id: number, body: Record<string, unknown>): Promise<{ event: TrackingEvent }> {
      return request('POST', `/api/shipments/${id}/events`, { body });
    },
    addNote(id: number, note: string): Promise<{ ok: boolean; id: number }> {
      return request('POST', `/api/shipments/${id}/notes`, { body: { note } });
    },
  },

  tracking: {
    list(query?: Record<string, string | number | boolean | null | undefined>): Promise<Paged<TrackingEvent>> {
      return request('GET', '/api/tracking-events', { query });
    },
    publish(id: number, isPublic: boolean): Promise<{ ok: boolean; isPublic: boolean }> {
      return request('PATCH', `/api/tracking-events/${id}/publish`, { body: { isPublic } });
    },
    correct(id: number, body: Record<string, unknown>): Promise<{ event: TrackingEvent }> {
      return request('POST', `/api/tracking-events/${id}/correct`, { body });
    },
  },

  invoices: {
    list(query?: Record<string, string | number | boolean | null | undefined>): Promise<Paged<Invoice>> {
      return request('GET', '/api/invoices', { query });
    },
    get(id: number): Promise<InvoiceDetail> {
      return request('GET', `/api/invoices/${id}`);
    },
    create(body: Record<string, unknown>): Promise<InvoiceDetail> {
      return request('POST', '/api/invoices', { body });
    },
    update(id: number, body: Record<string, unknown>): Promise<InvoiceDetail> {
      return request('PATCH', `/api/invoices/${id}`, { body });
    },
    issue(id: number, body: Record<string, unknown> = {}): Promise<{ invoice: Invoice }> {
      return request('POST', `/api/invoices/${id}/issue`, { body });
    },
    void(id: number, reason: string): Promise<{ invoice: Invoice }> {
      return request('POST', `/api/invoices/${id}/void`, { body: { reason } });
    },
  },

  payments: {
    list(query?: Record<string, string | number | boolean | null | undefined>): Promise<Paged<Payment> & { confirmedTotal: string }> {
      return request('GET', '/api/payments', { query });
    },
    create(body: Record<string, unknown>): Promise<{ payment: Payment; receipt?: Receipt }> {
      return request('POST', '/api/payments', { body });
    },
    reverse(id: number, reason: string): Promise<{ ok: boolean }> {
      return request('POST', `/api/payments/${id}/reverse`, { body: { reason } });
    },
  },

  receipts: {
    list(query?: Record<string, string | number | boolean | null | undefined>): Promise<Paged<Receipt> & { totalAmount: string }> {
      return request('GET', '/api/receipts', { query });
    },
    get(id: number): Promise<ReceiptDetail> {
      return request('GET', `/api/receipts/${id}`);
    },
    email(id: number, body: { to?: string }): Promise<{ ok: boolean; status: string }> {
      return request('POST', `/api/receipts/${id}/email`, { body });
    },
  },

  quotes: {
    list(query?: Record<string, string | number | boolean | null | undefined>): Promise<Paged<Quote>> {
      return request('GET', '/api/quotes', { query });
    },
    get(id: number): Promise<QuoteDetail> {
      return request('GET', `/api/quotes/${id}`);
    },
    update(id: number, body: { status: string; note?: string }): Promise<{ quote: Quote }> {
      return request('PATCH', `/api/quotes/${id}`, { body });
    },
    followUp(id: number, body: { activityType?: string; note: string }): Promise<{ ok: boolean; id: number }> {
      return request('POST', `/api/quotes/${id}/follow-ups`, { body });
    },
    convert(id: number, body: Record<string, unknown>): Promise<{ shipmentId: number; trackingReference: string }> {
      return request('POST', `/api/quotes/${id}/convert`, { body });
    },
  },

  enquiries: {
    list(query?: Record<string, string | number | boolean | null | undefined>): Promise<Paged<Enquiry>> {
      return request('GET', '/api/enquiries', { query });
    },
    get(id: number): Promise<EnquiryDetail> {
      return request('GET', `/api/enquiries/${id}`);
    },
    update(id: number, body: { status: string; note?: string }): Promise<{ enquiry: Enquiry }> {
      return request('PATCH', `/api/enquiries/${id}`, { body });
    },
    followUp(id: number, body: { activityType?: string; note: string }): Promise<{ ok: boolean; id: number }> {
      return request('POST', `/api/enquiries/${id}/follow-ups`, { body });
    },
  },

  customers: {
    list(query?: Record<string, string | number | boolean | null | undefined>): Promise<Paged<Customer>> {
      return request('GET', '/api/customers', { query });
    },
    get(id: number): Promise<CustomerDetail> {
      return request('GET', `/api/customers/${id}`);
    },
    create(body: Record<string, unknown>): Promise<{ customer: Customer }> {
      return request('POST', '/api/customers', { body });
    },
    update(id: number, body: Record<string, unknown>): Promise<{ customer: Customer }> {
      return request('PATCH', `/api/customers/${id}`, { body });
    },
    followUp(id: number, body: { activityType?: string; note: string }): Promise<{ ok: boolean; id: number }> {
      return request('POST', `/api/customers/${id}/follow-ups`, { body });
    },
  },

  users: {
    list(query?: Record<string, string | number | boolean | null | undefined>): Promise<Paged<UserAccount>> {
      return request('GET', '/api/users', { query });
    },
    create(body: Record<string, unknown>): Promise<{ user: UserAccount; temporaryPassword?: string; passwordWasGenerated?: boolean }> {
      return request('POST', '/api/users', { body });
    },
    update(id: number, body: Record<string, unknown>): Promise<{ user: UserAccount }> {
      return request('PATCH', `/api/users/${id}`, { body });
    },
    resetPassword(id: number, password?: string): Promise<{ ok: boolean; temporaryPassword?: string; passwordWasGenerated?: boolean }> {
      return request('POST', `/api/users/${id}/reset-password`, { body: { password } });
    },
    revokeSessions(id: number): Promise<{ ok: boolean }> {
      return request('POST', `/api/users/${id}/revoke-sessions`);
    },
  },

  emails: {
    list(query?: Record<string, string | number | boolean | null | undefined>): Promise<Paged<EmailLog>> {
      return request('GET', '/api/emails', { query });
    },
    sendInvoice(id: number, body: { to?: string; message?: string }): Promise<{ ok: boolean; status: string }> {
      return request('POST', `/api/emails/invoices/${id}/send`, { body });
    },
    sendPaymentInstructions(id: number, body: { to?: string; message?: string }): Promise<{ ok: boolean; status: string }> {
      return request('POST', `/api/emails/invoices/${id}/payment-instructions`, { body });
    },
    notifyShipment(id: number, body: { to?: string; subject?: string; message?: string }): Promise<{ ok: boolean; status: string }> {
      return request('POST', `/api/emails/shipments/${id}/notify`, { body });
    },
  },

  audit: {
    list(query?: Record<string, string | number | boolean | null | undefined>): Promise<Paged<AuditLog>> {
      return request('GET', '/api/audit-logs', { query });
    },
  },

  settings: {
    get(): Promise<SettingsResponse> {
      return request('GET', '/api/settings');
    },
    update(settings: Record<string, string>): Promise<SettingsResponse & { updated: string[] }> {
      return request('PATCH', '/api/settings', { body: { settings } });
    },
  },
};
