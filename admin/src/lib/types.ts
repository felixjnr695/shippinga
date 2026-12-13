export type Role = 'super_admin' | 'admin';

export interface CurrentUser {
  id: number;
  email: string;
  name: string;
  role: Role;
  roleName: string;
  permissions: string[];
  mustChangePassword: boolean;
}

export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface ShipmentParty {
  name: string | null;
  company: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
}

export interface Shipment {
  id: number;
  trackingReference: string;
  status: string;
  customerId: number | null;
  customerName: string | null;
  sender: ShipmentParty;
  recipient: ShipmentParty;
  origin: string;
  destination: string;
  estimatedDeliveryDate: string | null;
  parcelDescription: string | null;
  parcelType: string | null;
  quantity: number | null;
  weightKg: string | null;
  packageLengthCm: string | null;
  packageWidthCm: string | null;
  packageHeightCm: string | null;
  specialHandling: string | null;
  customsInfo: string | null;
  declaredValue: string | null;
  declaredValueCurrency: string | null;
  showDeclaredValue: boolean;
  serviceType: string | null;
  archivedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShipmentFinancials {
  invoiceCount: number;
  invoiceTotalCents: number;
  paidTotalCents: number;
  outstandingCents: number;
  invoices: Array<{ id: number; invoiceNumber: string; status: string; total: string; amountPaid: string; currency: string }>;
}

export interface ShipmentNote {
  id: number;
  note: string;
  createdBy: string | null;
  createdAt: string;
}

export interface TrackingEvent {
  id: number;
  shipmentId?: number;
  status: string;
  title: string;
  description: string | null;
  eventAt: string;
  locationName: string | null;
  locationAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  isPublic: boolean;
  internalNote: string | null;
  isActive: boolean;
  supersededById: number | null;
  correctionReason: string | null;
  createdBy?: string | null;
  createdAt: string;
  updatedAt?: string;
  trackingReference?: string;
}

export interface InvoiceItem {
  id?: number;
  description: string;
  quantity: string;
  quantityDisplay?: string;
  unitPrice: string;
  lineTotal?: string;
}

export interface InvoiceRaw {
  id: number;
  invoice_number: string | null;
  shipment_id: number;
  status: string;
  currency: string;
  total: string;
  amount_paid: string;
  issue_date: string | null;
  due_date: string | null;
  discount_type: string;
  discount_value: string;
  tax_rate: string;
  track?: string;
  tracking_reference?: string;
  origin?: string;
  destination?: string;
  shipment_status?: string;
}

export interface Invoice {
  id: number;
  invoiceNumber: string;
  shipmentId: number;
  trackingReference: string;
  customerId: number | null;
  status: string;
  currency: string;
  subtotal: string;
  discountType: string;
  discountValue: string;
  discountAmount: string;
  taxRate: string;
  taxAmount: string;
  total: string;
  amountPaid: string;
  balance: string;
  issueDate: string | null;
  dueDate: string | null;
  terms: string | null;
  notes: string | null;
  billingName: string | null;
  billingCompany: string | null;
  billingEmail: string | null;
  billingAddress: string | null;
  createdAt: string;
  updatedAt: string;
  issuedAt: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  replacesInvoiceId: number | null;
}

export interface InvoiceDetail {
  invoice: Invoice;
  raw: InvoiceRaw;
  items: InvoiceItem[];
  payments: Payment[];
  receipts: Array<{ id: number; receiptNumber: string; amount: string; verificationRef: string; issuedAt: string }>;
  balanceCents: number;
  totalCents: number;
  paidCents: number;
}

export interface Payment {
  id: number;
  paymentReference?: string | null;
  invoiceId: number;
  invoiceNumber: string;
  shipmentId: number;
  trackingReference: string;
  amount: string;
  currency: string;
  receivedDate: string;
  referenceNumber: string | null;
  payerName: string | null;
  note: string | null;
  status: string;
  receiptId: number | null;
  receiptNumber: string | null;
  recordedBy: string | null;
  createdAt: string;
}

export interface Receipt {
  id: number;
  receiptNumber: string;
  paymentId: number;
  paymentReference?: string | null;
  invoiceId: number;
  invoiceNumber: string;
  shipmentId: number;
  trackingReference: string;
  amount: string;
  currency: string;
  paymentDate: string;
  invoiceTotal: string;
  totalPaidAfter: string;
  remainingAfter: string;
  verificationRef: string;
  issuedAt: string;
  paymentStatus: string;
  customerName: string | null;
  customerCompany: string | null;
  customerEmail: string | null;
}

export interface ReceiptDetail {
  receipt: Receipt;
  payment: { paymentReference?: string | null; referenceNumber: string | null; payerName: string | null; note: string | null; status: string; createdAt: string };
}

export interface Quote {
  id: number;
  reference: string;
  company: string | null;
  name: string;
  email: string;
  phone: string | null;
  website: string | null;
  origin: string | null;
  destination: string | null;
  shipmentType: string | null;
  cargoDetails: string | null;
  notes: string | null;
  status: string;
  source: string;
  customerId: number | null;
  convertedShipmentId: number | null;
  convertedTrackingReference: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FollowUp {
  id: number;
  activityType: string;
  note: string;
  createdBy: string | null;
  createdAt: string;
}

export interface QuoteDetail {
  quote: Quote;
  followUps: FollowUp[];
  customer: Customer | null;
}

export interface Enquiry {
  id: number;
  reference: string;
  name: string;
  email: string;
  company: string | null;
  topic: string | null;
  message: string;
  status: string;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface EnquiryDetail {
  enquiry: Enquiry;
  followUps: FollowUp[];
}

export interface Customer {
  id: number;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  shipmentCount?: number;
  invoiceCount?: number;
  outstanding?: string;
}

export interface CustomerDetail {
  customer: Customer;
  shipments: Array<{ id: number; trackingReference: string; status: string; origin: string; destination: string; createdAt: string }>;
  invoices: Array<{ id: number; invoiceNumber: string; status: string; currency: string; total: string; amountPaid: string; dueDate: string | null; createdAt: string }>;
  payments: Array<{ id: number; amount: string; currency: string; receivedDate: string; status: string; invoiceNumber: string }>;
  receipts: Array<{ id: number; receiptNumber: string; amount: string; currency: string; paymentDate: string }>;
  followUps: FollowUp[];
}

export interface UserAccount {
  id: number;
  email: string;
  name: string;
  role: Role;
  roleName: string;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Dashboard {
  range: { from: string | null; to: string | null };
  shipments: { total: number; createdInRange: number; inTransit: number; delivered: number; exceptions: number; byStatus: Record<string, number> };
  quotes: { total: number; new: number };
  enquiries: { total: number; new: number };
  financial: { outstandingTotal: string; outstandingInvoiceCount: number; partiallyPaidCount: number; overdueCount: number; invoiceTotalCount: number; paidTotal: string; paidInRange: string | null };
  recentMovements: Array<{ id: number; status: string; title: string; eventAt: string; locationName: string | null; isPublic: boolean; trackingReference: string; shipmentId: number }>;
  recentActivity: Array<{ id: number; actorEmail: string | null; action: string; entityType: string | null; entityId: number | null; createdAt: string }>;
  recentShipments: Array<{ id: number; trackingReference: string; status: string; origin: string; destination: string; createdAt: string }>;
  generatedAt: string;
}

export interface EmailLog {
  id: number;
  to: string;
  subject: string;
  messageType: string;
  relatedType: string | null;
  relatedId: number | null;
  status: string;
  provider: string;
  providerResponse: string | null;
  error: string | null;
  sentBy: string | null;
  createdAt: string;
}

export interface AuditLog {
  id: number;
  actorId: number | null;
  actorEmail: string | null;
  actorName: string | null;
  action: string;
  entityType: string | null;
  entityId: number | null;
  context: unknown;
  ip: string | null;
  createdAt: string;
}

export interface SettingsResponse {
  settings: Record<string, string>;
  company: Record<string, string>;
  map: { tileUrl: string; attribution: string; defaultLat: number | null; defaultLng: number | null; defaultZoom: number };
  editableKeys: string[];
  protectedKeys: string[];
}
