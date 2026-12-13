import PDFDocument from 'pdfkit';
import { formatCents } from '../lib/money';
import type { CompanySettings } from './settings';
import { PALETTE, companyContactLines, displayCompanyName, getLogoBuffer } from './document-brand';
import { renderQrToPdf } from '../lib/qrcode';

export interface InvoicePdfItem {
  description: string;
  quantityDisplay: string;
  unitPriceCents: number;
  lineTotalCents: number;
}

export interface InvoicePdfData {
  invoiceNumber: string;
  status: string;
  currency: string;
  issueDate: string | null;
  dueDate: string | null;
  billingName: string | null;
  billingCompany: string | null;
  billingEmail: string | null;
  billingAddress: string | null;
  items: InvoicePdfItem[];
  subtotalCents: number;
  discountLabel: string | null;
  discountAmountCents: number;
  taxLabel: string | null;
  taxAmountCents: number;
  totalCents: number;
  amountPaidCents: number;
  balanceCents: number;
  terms: string | null;
  notes: string | null;
  trackingReference: string;
  origin: string;
  destination: string;
  shipmentStatus: string;
}

export interface ReceiptPdfData {
  receiptNumber: string;
  verificationRef: string;
  paymentDate: string;
  currency: string;
  amountCents: number;
  invoiceNumber: string;
  invoiceTotalCents: number;
  totalPaidAfterCents: number;
  remainingAfterCents: number;
  trackingReference: string;
  payerName: string | null;
  paymentReference: string | null;
  transactionReference?: string | null;
  customerName: string;
  customerCompany: string | null;
  customerEmail: string | null;
}

export interface TrackingDocEvent {
  status: string;
  title: string;
  description: string | null;
  eventAt: string | null;
  locationName: string | null;
  locationAddress: string | null;
}

export interface TrackingDocumentPdfData {
  trackingReference: string;
  status: string;
  generatedAt: string;
  trackingUrl: string;
  origin: string | null;
  destination: string | null;
  bookingDate: string | null;
  estimatedDeliveryDate: string | null;
  latestUpdate: string | null;
  senderName: string | null;
  senderCompany: string | null;
  recipientName: string | null;
  recipientCompany: string | null;
  parcelDescription: string | null;
  parcelType: string | null;
  quantity: number | null;
  weightKg: number | null;
  dimensions: string | null;
  events: TrackingDocEvent[];
}

function money(currency: string, cents: number): string {
  return `${currency} ${formatCents(cents)}`;
}

function safeText(v: string | null | undefined, fallback = '—'): string {
  const s = (v ?? '').toString().trim();
  return s || fallback;
}

function renderToBuffer(build: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, bufferPages: true, info: { Producer: 'GTN Platform', Creator: 'Global Transport Network' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      build(doc);
      // footers on all pages
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i);
        drawFooter(doc, i + 1, range.count);
      }
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function drawFooter(doc: PDFKit.PDFDocument, page: number, total: number) {
  const y = doc.page.height - 38;
  doc.save();
  doc.moveTo(50, y - 8).lineTo(doc.page.width - 50, y - 8).strokeColor(PALETTE.line).lineWidth(0.6).stroke();
  doc.font('Helvetica').fontSize(7.5).fillColor(PALETTE.steel)
    .text('Global Transport Network  •  globaltransportnetwork.org', 50, y, { width: 350, lineBreak: false });
  doc.text(`Page ${page} of ${total}`, 400, y, { width: 145, align: 'right', lineBreak: false });
  doc.restore();
}

function drawLetterhead(doc: PDFKit.PDFDocument, company: CompanySettings, title: string, reference: string, meta?: string) {
  // top band
  doc.save();
  doc.rect(0, 0, doc.page.width, 6).fill(PALETTE.navy);
  doc.rect(0, 6, doc.page.width, 2).fill(PALETTE.teal);
  doc.restore();

  const logo = getLogoBuffer();
  const logoX = 50;
  const logoY = 34;
  const logoSize = 42;
  if (logo) {
    try { doc.image(logo, logoX, logoY, { fit: [logoSize, logoSize] }); } catch { /* ignore */ }
  } else {
    // fallback mark
    doc.save();
    doc.roundedRect(logoX, logoY, logoSize, logoSize, 10).fill(PALETTE.navy);
    doc.font('Helvetica-Bold').fontSize(14).fillColor(PALETTE.white).text('GTN', logoX, logoY + 13, { width: logoSize, align: 'center' });
    doc.restore();
  }

  const textX = logo ? logoX + logoSize + 12 : logoX;
  doc.font('Helvetica-Bold').fontSize(15).fillColor(PALETTE.navy).text(displayCompanyName(company), textX, 36, { width: 260 });
  doc.font('Helvetica').fontSize(7.5).fillColor(PALETTE.muted);
  let cy = 54;
  for (const line of companyContactLines(company).slice(0, 4)) {
    doc.text(line, textX, cy, { width: 280, lineBreak: false, ellipsis: true });
    cy += 10;
  }

  // title block
  doc.font('Helvetica-Bold').fontSize(20).fillColor(PALETTE.navy).text(title, 320, 36, { width: 225, align: 'right' });
  doc.font('Helvetica-Bold').fontSize(10).fillColor(PALETTE.deep).text(reference || 'Draft', 320, 62, { width: 225, align: 'right' });
  if (meta) {
    doc.font('Helvetica').fontSize(8).fillColor(PALETTE.muted).text(meta, 320, 76, { width: 225, align: 'right' });
  }

  // divider
  const divY = 100;
  doc.moveTo(50, divY).lineTo(doc.page.width - 50, divY).strokeColor(PALETTE.line).lineWidth(0.8).stroke();
  doc.moveTo(50, divY).lineTo(170, divY).strokeColor(PALETTE.teal).lineWidth(1.5).stroke();

  return divY + 18;
}

function sectionTitle(doc: PDFKit.PDFDocument, text: string, x: number, y: number) {
  doc.font('Helvetica-Bold').fontSize(8).fillColor(PALETTE.teal).text(text.toUpperCase(), x, y, { characterSpacing: 0.6 });
  return y + 14;
}

function kv(doc: PDFKit.PDFDocument, label: string, value: string, x: number, y: number, width: number, opts?: { labelWidth?: number; bold?: boolean }) {
  const lw = opts?.labelWidth ?? Math.min(120, width * 0.45);
  doc.font('Helvetica').fontSize(8.5).fillColor(PALETTE.muted).text(label, x, y, { width: lw });
  doc.font(opts?.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor(PALETTE.ink).text(value || '—', x + lw, y, { width: width - lw });
  const h = Math.max(doc.heightOfString(label, { width: lw }), doc.heightOfString(value || '—', { width: width - lw }));
  return y + Math.max(h, 12) + 4;
}

function ensureSpace(doc: PDFKit.PDFDocument, y: number, needed: number): number {
  if (y + needed > doc.page.height - 70) {
    doc.addPage();
    return 60;
  }
  return y;
}

function drawStamp(doc: PDFKit.PDFDocument, text: string, color: string, x: number, y: number, angle = -18) {
  doc.save();
  doc.translate(x, y);
  doc.rotate(angle);
  const w = Math.max(150, text.length * 10);
  const h = 34;
  doc.roundedRect(-w / 2, -h / 2, w, h, 4).lineWidth(2).strokeColor(color).stroke();
  doc.roundedRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6).lineWidth(0.7).strokeColor(color).stroke();
  doc.font('Helvetica-Bold').fontSize(16).fillColor(color).text(text, -w / 2, -8, { width: w, align: 'center', characterSpacing: 1.5 });
  doc.restore();
}

function statusLabel(status: string): string {
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function buildInvoicePdf(invoice: InvoicePdfData, company: CompanySettings): Promise<Buffer> {
  return renderToBuffer((doc) => {
    let y = drawLetterhead(doc, company, 'INVOICE', invoice.invoiceNumber || 'Draft', `Generated ${new Date().toISOString().slice(0, 10)}`);

    // Bill to / details
    const leftX = 50;
    const rightX = 320;
    const colW = 225;
    let ly = sectionTitle(doc, 'Bill to', leftX, y);
    const bill = [invoice.billingName, invoice.billingCompany, invoice.billingEmail, invoice.billingAddress].filter(Boolean) as string[];
    if (bill.length === 0) {
      doc.font('Helvetica').fontSize(9).fillColor(PALETTE.muted).text('Customer details on file', leftX, ly, { width: colW });
      ly += 16;
    } else {
      for (const line of bill) {
        doc.font('Helvetica').fontSize(9).fillColor(PALETTE.ink).text(line, leftX, ly, { width: colW });
        ly = doc.y + 2;
      }
    }

    let ry = sectionTitle(doc, 'Invoice details', rightX, y);
    ry = kv(doc, 'Status', statusLabel(invoice.status), rightX, ry, colW);
    ry = kv(doc, 'Tracking reference', invoice.trackingReference, rightX, ry, colW);
    ry = kv(doc, 'Shipment route', `${invoice.origin} → ${invoice.destination}`, rightX, ry, colW);
    ry = kv(doc, 'Issue date', safeText(invoice.issueDate), rightX, ry, colW);
    ry = kv(doc, 'Due date', safeText(invoice.dueDate), rightX, ry, colW);
    ry = kv(doc, 'Currency', invoice.currency, rightX, ry, colW);

    y = Math.max(ly, ry) + 12;
    y = ensureSpace(doc, y, 120);

    // Items table
    const tableX = 50;
    const tableW = doc.page.width - 100;
    const cols = { desc: 245, qty: 55, unit: 95, total: 100 };
    doc.save();
    doc.rect(tableX, y, tableW, 20).fill(PALETTE.navy);
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(PALETTE.white);
    doc.text('DESCRIPTION', tableX + 8, y + 6, { width: cols.desc - 8 });
    doc.text('QTY', tableX + cols.desc, y + 6, { width: cols.qty, align: 'right' });
    doc.text('UNIT PRICE', tableX + cols.desc + cols.qty, y + 6, { width: cols.unit, align: 'right' });
    doc.text('LINE TOTAL', tableX + cols.desc + cols.qty + cols.unit, y + 6, { width: cols.total - 8, align: 'right' });
    doc.restore();
    y += 24;

    doc.font('Helvetica').fontSize(9).fillColor(PALETTE.ink);
    invoice.items.forEach((item, idx) => {
      const descH = doc.heightOfString(item.description, { width: cols.desc - 16 });
      const rowH = Math.max(18, descH + 8);
      y = ensureSpace(doc, y, rowH + 24);
      if (idx % 2 === 0) {
        doc.save(); doc.rect(tableX, y - 2, tableW, rowH).fill('#F7F9FB'); doc.restore();
      }
      doc.fillColor(PALETTE.ink).font('Helvetica').fontSize(9);
      doc.text(item.description, tableX + 8, y + 2, { width: cols.desc - 16 });
      doc.text(item.quantityDisplay, tableX + cols.desc, y + 2, { width: cols.qty, align: 'right' });
      doc.text(money(invoice.currency, item.unitPriceCents), tableX + cols.desc + cols.qty, y + 2, { width: cols.unit, align: 'right' });
      doc.text(money(invoice.currency, item.lineTotalCents), tableX + cols.desc + cols.qty + cols.unit, y + 2, { width: cols.total - 8, align: 'right' });
      y += rowH;
      doc.moveTo(tableX, y).lineTo(tableX + tableW, y).strokeColor('#E8EDF2').lineWidth(0.5).stroke();
    });

    y += 14;
    y = ensureSpace(doc, y, 170);

    // payment summary box
    const boxX = 320;
    const boxW = 225;
    const boxY = y;
    const row = (label: string, value: string, opts?: { bold?: boolean; color?: string; size?: number }) => {
      doc.font(opts?.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(opts?.size ?? 9).fillColor(opts?.color ?? PALETTE.muted)
        .text(label, boxX + 10, y, { width: 100 });
      doc.font(opts?.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(opts?.size ?? 9).fillColor(opts?.color ?? PALETTE.ink)
        .text(value, boxX + 110, y, { width: boxW - 20 - 100, align: 'right' });
      y += (opts?.size ?? 9) + 7;
    };
    y += 10;
    row('Subtotal', money(invoice.currency, invoice.subtotalCents));
    if (invoice.discountAmountCents > 0) row(invoice.discountLabel || 'Discount', `-${money(invoice.currency, invoice.discountAmountCents)}`);
    if (invoice.taxAmountCents > 0) row(invoice.taxLabel || 'Tax', money(invoice.currency, invoice.taxAmountCents));
    y += 2;
    doc.moveTo(boxX + 10, y).lineTo(boxX + boxW - 10, y).strokeColor(PALETTE.line).lineWidth(0.8).stroke();
    y += 8;
    row('INVOICE TOTAL', money(invoice.currency, invoice.totalCents), { bold: true, color: PALETTE.navy, size: 10 });
    row('AMOUNT PAID', money(invoice.currency, invoice.amountPaidCents), { bold: true, color: PALETTE.teal, size: 10 });
    row('BALANCE DUE', money(invoice.currency, invoice.balanceCents), { bold: true, color: invoice.balanceCents > 0 ? PALETTE.coral : PALETTE.teal, size: 11 });
    y += 6;
    doc.save();
    doc.roundedRect(boxX, boxY, boxW, y - boxY, 4).lineWidth(0.8).strokeColor(PALETTE.line).stroke();
    doc.restore();

    // progress indicator
    const progX = 50;
    const progY = boxY;
    const progW = 240;
    doc.font('Helvetica-Bold').fontSize(8).fillColor(PALETTE.teal).text('PAYMENT PROGRESS', progX, progY, { characterSpacing: 0.5 });
    const ratio = invoice.totalCents > 0 ? Math.max(0, Math.min(1, invoice.amountPaidCents / invoice.totalCents)) : 0;
    const barY = progY + 18;
    doc.roundedRect(progX, barY, progW, 10, 3).fill('#E9EEF2');
    if (ratio > 0) doc.roundedRect(progX, barY, Math.max(6, progW * ratio), 10, 3).fill(invoice.balanceCents <= 0 ? PALETTE.teal : PALETTE.deep);
    doc.font('Helvetica').fontSize(8).fillColor(PALETTE.muted).text(`${Math.round(ratio * 100)}% settled`, progX, barY + 16, { width: progW });

    const statusY = barY + 36;
    const statusText = invoice.status === 'paid' ? 'PAID IN FULL' : invoice.status === 'partially_paid' ? 'PART PAYMENT RECEIVED' : invoice.status === 'void' ? 'VOID' : 'PAYMENT DUE';
    const statusColor = invoice.status === 'paid' ? PALETTE.teal : invoice.status === 'partially_paid' ? '#B56A1A' : invoice.status === 'void' ? PALETTE.coral : PALETTE.deep;
    doc.font('Helvetica-Bold').fontSize(9).fillColor(statusColor).text(statusText, progX, statusY, { width: progW });
    doc.font('Helvetica').fontSize(8).fillColor(PALETTE.muted)
      .text(`Outstanding balance: ${money(invoice.currency, Math.max(0, invoice.balanceCents))}`, progX, statusY + 14, { width: progW });
    doc.text(`Recorded payments: ${money(invoice.currency, invoice.amountPaidCents)}`, progX, statusY + 26, { width: progW });

    // Stamp
    const stampText = invoice.status === 'paid' ? 'PAID' : invoice.status === 'partially_paid' ? 'PARTIALLY PAID' : invoice.status === 'void' ? 'VOID' : null;
    const stampColor = invoice.status === 'paid' ? PALETTE.teal : invoice.status === 'partially_paid' ? '#B56A1A' : PALETTE.coral;
    if (stampText) drawStamp(doc, stampText, stampColor, 430, Math.max(y + 20, statusY + 10), -16);

    y = Math.max(y, statusY + 50) + 18;
    y = ensureSpace(doc, y, 70);
    if (invoice.terms) {
      y = sectionTitle(doc, 'Terms', 50, y);
      doc.font('Helvetica').fontSize(8.5).fillColor(PALETTE.muted).text(invoice.terms, 50, y, { width: 495 });
      y = doc.y + 10;
    }
    if (invoice.notes) {
      y = ensureSpace(doc, y, 40);
      y = sectionTitle(doc, 'Notes', 50, y);
      doc.font('Helvetica').fontSize(8.5).fillColor(PALETTE.muted).text(invoice.notes, 50, y, { width: 495 });
      y = doc.y + 10;
    }

    doc.font('Helvetica').fontSize(7.5).fillColor(PALETTE.steel)
      .text('This is a computer-generated GTN invoice. Payment status reflects confirmed payments recorded in the GTN system.', 50, doc.page.height - 62, { width: 495, align: 'center' });
  });
}

export function buildReceiptPdf(receipt: ReceiptPdfData, company: CompanySettings): Promise<Buffer> {
  return renderToBuffer((doc) => {
    let y = drawLetterhead(doc, company, 'PAYMENT RECEIPT', receipt.receiptNumber || 'Receipt', `Issued ${new Date().toISOString().slice(0, 10)}`);
    const isFull = receipt.remainingAfterCents <= 0;

    // Amount hero
    doc.font('Helvetica').fontSize(9).fillColor(PALETTE.muted).text(isFull ? 'Payment received — invoice settled in full' : 'Payment received — partial payment', 50, y);
    y += 16;
    doc.font('Helvetica-Bold').fontSize(26).fillColor(PALETTE.teal).text(money(receipt.currency, receipt.amountCents), 50, y);
    y += 36;
    doc.font('Helvetica').fontSize(8.5).fillColor(PALETTE.muted).text(`Receipt reference: ${receipt.receiptNumber}`, 50, y);
    y += 18;

    // details grid
    const leftX = 50; const rightX = 320; const colW = 225;
    let ly = sectionTitle(doc, 'Receipt details', leftX, y);
    ly = kv(doc, 'Receipt number', receipt.receiptNumber, leftX, ly, colW, { bold: true });
    ly = kv(doc, 'Payment reference', safeText(receipt.paymentReference), leftX, ly, colW);
    ly = kv(doc, 'Invoice reference', safeText(receipt.invoiceNumber), leftX, ly, colW);
    ly = kv(doc, 'Shipment reference', safeText(receipt.trackingReference), leftX, ly, colW);
    ly = kv(doc, 'Payment date', safeText(receipt.paymentDate), leftX, ly, colW);
    if (receipt.transactionReference) ly = kv(doc, 'Transaction reference', receipt.transactionReference, leftX, ly, colW);

    let ry = sectionTitle(doc, 'Customer', rightX, y);
    ry = kv(doc, 'Name', safeText(receipt.customerName), rightX, ry, colW);
    if (receipt.customerCompany) ry = kv(doc, 'Company', receipt.customerCompany, rightX, ry, colW);
    if (receipt.customerEmail) ry = kv(doc, 'Email', receipt.customerEmail, rightX, ry, colW);
    if (receipt.payerName) ry = kv(doc, 'Payer', receipt.payerName, rightX, ry, colW);

    y = Math.max(ly, ry) + 12;
    y = ensureSpace(doc, y, 150);

    // financial summary
    doc.save();
    doc.roundedRect(50, y, 495, 118, 4).fillAndStroke('#F8FAFB', PALETTE.line);
    doc.restore();
    y = sectionTitle(doc, 'Payment summary', 62, y + 10);
    const row = (label: string, value: string, bold = false, color = PALETTE.ink) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 10 : 9).fillColor(PALETTE.muted).text(label, 62, y, { width: 260 });
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 10 : 9).fillColor(color).text(value, 330, y, { width: 200, align: 'right' });
      y += bold ? 18 : 15;
    };
    row('Invoice total', money(receipt.currency, receipt.invoiceTotalCents));
    row('Amount received (this payment)', money(receipt.currency, receipt.amountCents), true, PALETTE.teal);
    row('Total paid to date', money(receipt.currency, receipt.totalPaidAfterCents));
    row('Remaining balance', money(receipt.currency, receipt.remainingAfterCents), true, receipt.remainingAfterCents > 0 ? PALETTE.coral : PALETTE.teal);
    y += 18;

    const stamp = isFull ? 'PAID IN FULL' : 'PAYMENT RECEIVED';
    drawStamp(doc, stamp, isFull ? PALETTE.teal : PALETTE.deep, 430, y - 18, -14);

    y = ensureSpace(doc, y, 60);
    doc.font('Helvetica-Bold').fontSize(8).fillColor(PALETTE.teal).text('VERIFICATION', 50, y);
    doc.font('Helvetica').fontSize(8.5).fillColor(PALETTE.muted).text(`Verification reference: ${receipt.verificationRef}`, 50, y + 12, { width: 495 });
    doc.font('Helvetica').fontSize(7.5).fillColor(PALETTE.steel)
      .text(isFull
        ? 'This receipt confirms the payment recorded above. The associated invoice is fully settled based on confirmed payments recorded in the GTN system.'
        : 'This receipt confirms the payment recorded above. It is a receipt for this payment transaction only and does not by itself indicate full settlement of the invoice unless the remaining balance shown is zero.',
        50, y + 28, { width: 495 });
  });
}

export function buildTrackingDocumentPdf(data: TrackingDocumentPdfData, company: CompanySettings): Promise<Buffer> {
  return renderToBuffer((doc) => {
    let y = drawLetterhead(doc, company, 'SHIPMENT TRACKING', data.trackingReference, `Generated ${data.generatedAt.slice(0, 10)}`);

    // prominent tracking ref + QR
    const qrSize = 112;
    const qrX = doc.page.width - 50 - qrSize;
    const qrY = y;
    doc.font('Helvetica-Bold').fontSize(8).fillColor(PALETTE.teal).text('TRACKING REFERENCE', 50, y, { characterSpacing: 0.6 });
    doc.font('Helvetica-Bold').fontSize(22).fillColor(PALETTE.navy).text(data.trackingReference, 50, y + 14, { width: 320 });
    doc.font('Helvetica').fontSize(9).fillColor(PALETTE.muted).text(`${safeText(data.origin)}  →  ${safeText(data.destination)}`, 50, y + 44, { width: 320 });
    doc.font('Helvetica-Bold').fontSize(9).fillColor(PALETTE.ink).text(`Current status: ${statusLabel(data.status)}`, 50, y + 62, { width: 320 });
    if (data.latestUpdate) doc.font('Helvetica').fontSize(8.5).fillColor(PALETTE.muted).text(`Latest update: ${data.latestUpdate}`, 50, y + 78, { width: 320 });

    // QR box
    doc.save();
    doc.roundedRect(qrX - 8, qrY - 8, qrSize + 16, qrSize + 38, 4).lineWidth(0.8).strokeColor(PALETTE.line).stroke();
    renderQrToPdf(doc, data.trackingUrl, qrX, qrY, qrSize);
    doc.font('Helvetica').fontSize(6.8).fillColor(PALETTE.muted).text('Scan to view live shipment tracking.', qrX - 6, qrY + qrSize + 4, { width: qrSize + 12, align: 'center' });
    doc.restore();

    y = Math.max(y + 100, qrY + qrSize + 40) + 10;
    y = ensureSpace(doc, y, 90);

    // shipment details
    const leftX = 50; const rightX = 320; const colW = 225;
    let ly = sectionTitle(doc, 'Shipment details', leftX, y);
    ly = kv(doc, 'Sender', [data.senderName, data.senderCompany].filter(Boolean).join(' — ') || '—', leftX, ly, colW);
    ly = kv(doc, 'Receiver', [data.recipientName, data.recipientCompany].filter(Boolean).join(' — ') || '—', leftX, ly, colW);
    ly = kv(doc, 'Origin', safeText(data.origin), leftX, ly, colW);
    ly = kv(doc, 'Destination', safeText(data.destination), leftX, ly, colW);
    ly = kv(doc, 'Booking date', safeText(data.bookingDate), leftX, ly, colW);
    ly = kv(doc, 'Estimated delivery', safeText(data.estimatedDeliveryDate), leftX, ly, colW);

    let ry = sectionTitle(doc, 'Package', rightX, y);
    ry = kv(doc, 'Description', safeText(data.parcelDescription), rightX, ry, colW);
    ry = kv(doc, 'Package type', safeText(data.parcelType), rightX, ry, colW);
    if (data.quantity != null) ry = kv(doc, 'Quantity', String(data.quantity), rightX, ry, colW);
    if (data.weightKg != null) ry = kv(doc, 'Weight', `${data.weightKg} kg`, rightX, ry, colW);
    if (data.dimensions) ry = kv(doc, 'Dimensions', data.dimensions, rightX, ry, colW);

    y = Math.max(ly, ry) + 10;
    y = ensureSpace(doc, y, 80);

    // journey / timeline
    y = sectionTitle(doc, 'Shipment journey', 50, y);
    if (data.events.length === 0) {
      doc.font('Helvetica').fontSize(9).fillColor(PALETTE.muted).text('No public tracking updates have been published yet.', 50, y, { width: 495 });
      y = doc.y + 10;
    } else {
      const events = [...data.events].sort((a,b)=> (a.eventAt||'').localeCompare(b.eventAt||''));
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        const isLast = i === events.length - 1;
        const rowH = 34 + (ev.description ? Math.min(30, doc.heightOfString(ev.description, { width: 390 })) : 0);
        y = ensureSpace(doc, y, rowH + 10);
        // dot/line
        const dotX = 58;
        const dotY = y + 5;
        doc.save();
        doc.circle(dotX, dotY, 4).fill(isLast ? PALETTE.teal : PALETTE.steel);
        if (!isLast) {
          doc.moveTo(dotX, dotY + 6).lineTo(dotX, y + rowH).dash(2, { space: 2 }).strokeColor(PALETTE.line).lineWidth(1).stroke().undash();
        }
        doc.restore();
        doc.font('Helvetica-Bold').fontSize(9).fillColor(PALETTE.ink).text(ev.title || statusLabel(ev.status), 72, y, { width: 280 });
        doc.font('Helvetica').fontSize(8).fillColor(PALETTE.muted).text(safeText(ev.eventAt), 360, y, { width: 185, align: 'right' });
        const meta = [ev.locationName, ev.locationAddress].filter(Boolean).join(' — ');
        if (meta) doc.font('Helvetica').fontSize(8.5).fillColor(PALETTE.muted).text(meta, 72, y + 12, { width: 470 });
        if (ev.description) doc.font('Helvetica').fontSize(8.5).fillColor(PALETTE.muted).text(ev.description, 72, y + (meta ? 24 : 12), { width: 470 });
        y += rowH;
      }
    }

    y = ensureSpace(doc, y, 40);
    doc.moveTo(50, doc.page.height - 72).lineTo(545, doc.page.height - 72).strokeColor(PALETTE.line).lineWidth(0.5).stroke();
    doc.font('Helvetica').fontSize(7.5).fillColor(PALETTE.steel)
      .text('This document reflects tracking information published by Global Transport Network at the time of generation. Live status may change; scan the QR code for the latest public update.', 50, doc.page.height - 66, { width: 495, align: 'center' });
  });
}
