export const SHIPMENT_STATUSES = [
  'created',
  'processing',
  'ready_for_dispatch',
  'picked_up',
  'in_transit',
  'at_facility',
  'customs_processing',
  'out_for_delivery',
  'delivered',
  'on_hold',
  'exception',
  'cancelled',
] as const;

export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  created: 'Shipment created',
  processing: 'Processing',
  ready_for_dispatch: 'Ready for dispatch',
  picked_up: 'Picked up',
  in_transit: 'In transit',
  at_facility: 'At facility',
  customs_processing: 'Customs processing',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  on_hold: 'On hold',
  exception: 'Exception',
  cancelled: 'Cancelled',
};

export const INVOICE_STATUSES = ['draft', 'issued', 'partially_paid', 'paid', 'overdue', 'void'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  draft: 'Draft',
  issued: 'Issued',
  partially_paid: 'Partially paid',
  paid: 'Paid',
  overdue: 'Overdue',
  void: 'Void',
};

export const QUOTE_STATUSES = ['new', 'reviewing', 'awaiting_information', 'quoted', 'accepted', 'declined', 'closed'] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];
export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  new: 'New',
  reviewing: 'Reviewing',
  awaiting_information: 'Awaiting information',
  quoted: 'Quoted',
  accepted: 'Accepted',
  declined: 'Declined',
  closed: 'Closed',
};

export const ENQUIRY_STATUSES = ['new', 'in_progress', 'resolved'] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];
export const ENQUIRY_STATUS_LABELS: Record<EnquiryStatus, string> = {
  new: 'New',
  in_progress: 'In progress',
  resolved: 'Resolved',
};

export const CUSTOMER_SOURCES = ['website', 'admin', 'import'] as const;

export function humanize(value: string): string {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
