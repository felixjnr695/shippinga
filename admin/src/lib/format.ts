export const SHIPMENT_STATUSES = [
  'created', 'processing', 'ready_for_dispatch', 'picked_up', 'in_transit', 'at_facility',
  'customs_processing', 'out_for_delivery', 'delivered', 'on_hold', 'exception', 'cancelled',
] as const;

export const SHIPMENT_STATUS_LABELS: Record<string, string> = {
  created: 'Shipment created', processing: 'Processing', ready_for_dispatch: 'Ready for dispatch',
  picked_up: 'Picked up', in_transit: 'In transit', at_facility: 'At facility',
  customs_processing: 'Customs processing', out_for_delivery: 'Out for delivery',
  delivered: 'Delivered', on_hold: 'On hold', exception: 'Exception', cancelled: 'Cancelled',
};

export const INVOICE_STATUSES = ['draft', 'issued', 'partially_paid', 'paid', 'overdue', 'void'] as const;
export const INVOICE_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft', issued: 'Issued', partially_paid: 'Partially paid', paid: 'Paid', overdue: 'Overdue', void: 'Void',
};

export const QUOTE_STATUSES = ['new', 'reviewing', 'awaiting_information', 'quoted', 'accepted', 'declined', 'closed'] as const;
export const QUOTE_STATUS_LABELS: Record<string, string> = {
  new: 'New', reviewing: 'Reviewing', awaiting_information: 'Awaiting information', quoted: 'Quoted',
  accepted: 'Accepted', declined: 'Declined', closed: 'Closed',
};

export const ENQUIRY_STATUSES = ['new', 'in_progress', 'resolved'] as const;
export const ENQUIRY_STATUS_LABELS: Record<string, string> = { new: 'New', in_progress: 'In progress', resolved: 'Resolved' };

export function humanize(value: string | null | undefined): string {
  if (!value) return '—';
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function statusLabel(value: string): string {
  return SHIPMENT_STATUS_LABELS[value] || INVOICE_STATUS_LABELS[value] || QUOTE_STATUS_LABELS[value] || ENQUIRY_STATUS_LABELS[value] || humanize(value);
}

export function parseUtc(value: string | null | undefined): Date | null {
  if (!value) return null;
  let s = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(s + 'T00:00:00Z');
  if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) s = s.replace(' ', 'T') + 'Z';
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(value: string | null | undefined): string {
  const d = parseUtc(value);
  if (!d) return '—';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: '2-digit', timeZone: 'UTC' });
}

export function formatDateTime(value: string | null | undefined): string {
  const d = parseUtc(value);
  if (!d) return '—';
  return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function formatRelative(value: string | null | undefined): string {
  const d = parseUtc(value);
  if (!d) return '—';
  const diff = Date.now() - d.getTime();
  const mins = Math.round(diff / 60000);
  if (Math.abs(mins) < 1) return 'just now';
  if (Math.abs(mins) < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (Math.abs(hours) < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 30) return `${days}d ago`;
  return formatDate(value);
}

export function money(amount: string | number | null | undefined, currency = 'USD'): string {
  if (amount === null || amount === undefined || amount === '') return `${currency} 0.00`;
  const n = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(n)) return `${currency} ${amount}`;
  return `${currency} ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function centsToMoney(cents: number, currency = 'USD'): string {
  return money((cents / 100).toFixed(2), currency);
}

export function formatRatePercent(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '0';
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return String(value);
  // tax_rate is stored as a fraction (e.g. 0.1500 = 15%)
  return (n * 100).toFixed(2).replace(/\.?0+$/, '');
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function nowLocalInput(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
