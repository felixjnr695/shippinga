import PDFDocument from 'pdfkit';
import { formatCents } from '../lib/money';
import type { CompanySettings } from './settings';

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
  customerName: string;
  customerCompany: string | null;
  customerEmail: string | null;
}

function money(currency: string, cents: number): string {
  return `${currency} ${formatCents(cents)}`;
}

function renderToBuffer(build: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Producer: 'GTN Platform' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      build(doc);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function companyLines(doc: PDFKit.PDFDocument, company: CompanySettings, y: number): number {
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#0E1B2C').text(company.name || 'Global Transport Network', 50, y);
  doc.font('Helvetica').fontSize(8.5).fillColor('#5A6675');
  const detail = [
    company.legalName && company.legalName !== company.name ? company.legalName : '',
    company.address,
    company.email,
    company.phone,
    company.website,
    company.taxId ? `Tax ID: ${company.taxId}` : '',
  ].filter(Boolean);
  for (const line of detail) doc.text(line, { width: 230 });
  return doc.y;
}

function header(doc: PDFKit.PDFDocument, company: CompanySettings, title: string, number: string): void {
  doc.rect(0, 0, doc.page.width, 8).fill('#12B5A6');
  companyLines(doc, company, 42);
  doc.font('Helvetica-Bold').fontSize(24).fillColor('#0E1B2C').text(title.toUpperCase(), 300, 46, { width: 245, align: 'right' });
  doc.font('Helvetica').fontSize(10).fillColor('#5A6675').text(number, 300, 78, { width: 245, align: 'right' });
  doc.moveTo(50, 128).lineTo(545, 128).strokeColor('#D9DEE4').lineWidth(1).stroke();
}

function labelValue(doc: PDFKit.PDFDocument, label: string, value: string, x: number, y: number, width: number): number {
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#5A6675').text(label.toUpperCase(), x, y, { width });
  doc.font('Helvetica').fontSize(10).fillColor('#0E1B2C').text(value || '—', x, y + 12, { width });
  return doc.y;
}

export function buildInvoicePdf(invoice: InvoicePdfData, company: CompanySettings): Promise<Buffer> {
  return renderToBuffer((doc) => {
    header(doc, company, 'Invoice', invoice.invoiceNumber || 'Draft');
    let y = 144;
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0E1B2C').text('BILL TO', 50, y);
    doc.font('Helvetica').fontSize(10).fillColor('#0E1B2C');
    const billLines = [invoice.billingName, invoice.billingCompany, invoice.billingEmail, invoice.billingAddress].filter(Boolean) as string[];
    if (billLines.length) {
      doc.text(billLines.join('\n'), 50, y + 14, { width: 240 });
    } else {
      doc.fillColor('#5A6675').text('Customer details on file', 50, y + 14, { width: 240 });
    }

    const metaX = 330;
    let metaY = y;
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0E1B2C').text('INVOICE DETAILS', metaX, metaY);
    metaY += 16;
    const metaRows: [string, string][] = [
      ['Status', invoice.status.replace(/_/g, ' ')],
      ['Tracking reference', invoice.trackingReference],
      ['Shipment', `${invoice.origin} → ${invoice.destination}`],
      ['Issue date', invoice.issueDate || '—'],
      ['Due date', invoice.dueDate || '—'],
    ];
    for (const [label, value] of metaRows) {
      doc.font('Helvetica').fontSize(8.5).fillColor('#5A6675').text(label, metaX, metaY, { width: 120 });
      doc.font('Helvetica').fontSize(8.5).fillColor('#0E1B2C').text(value, metaX + 120, metaY, { width: 95, align: 'right' });
      metaY += 14;
    }

    y = Math.max(doc.y, metaY) + 24;

    // Items table header
    doc.rect(50, y, 495, 22).fill('#F4F6F8');
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0E1B2C');
    doc.text('DESCRIPTION', 58, y + 7, { width: 250 });
    doc.text('QTY', 312, y + 7, { width: 50, align: 'right' });
    doc.text('UNIT PRICE', 368, y + 7, { width: 80, align: 'right' });
    doc.text('LINE TOTAL', 455, y + 7, { width: 82, align: 'right' });
    y += 30;
    doc.font('Helvetica').fontSize(9).fillColor('#0E1B2C');
    for (const item of invoice.items) {
      const startY = y;
      doc.text(item.description, 58, y, { width: 245 });
      const afterDesc = doc.y;
      doc.text(item.quantityDisplay, 312, startY, { width: 50, align: 'right' });
      doc.text(money(invoice.currency, item.unitPriceCents), 368, startY, { width: 80, align: 'right' });
      doc.text(money(invoice.currency, item.lineTotalCents), 455, startY, { width: 82, align: 'right' });
      y = Math.max(afterDesc, startY + 14) + 8;
      doc.moveTo(50, y - 4).lineTo(545, y - 4).strokeColor('#EDF0F3').lineWidth(0.5).stroke();
      if (y > 680) {
        doc.addPage();
        y = 60;
      }
    }

    y += 12;
    const totalsX = 330;
    const totalsWidth = 215;
    const totalRow = (label: string, value: string, bold = false) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 11 : 9).fillColor(bold ? '#0E1B2C' : '#5A6675');
      doc.text(label, totalsX, y, { width: 110 });
      doc.fillColor('#0E1B2C').text(value, totalsX + 110, y, { width: totalsWidth - 110, align: 'right' });
      y += bold ? 20 : 16;
    };
    totalRow('Subtotal', money(invoice.currency, invoice.subtotalCents));
    if (invoice.discountAmountCents) totalRow(invoice.discountLabel || 'Discount', `-${money(invoice.currency, invoice.discountAmountCents)}`);
    if (invoice.taxAmountCents) totalRow(invoice.taxLabel || 'Tax', money(invoice.currency, invoice.taxAmountCents));
    doc.moveTo(totalsX, y).lineTo(545, y).strokeColor('#D9DEE4').lineWidth(1).stroke();
    y += 8;
    totalRow('Total', money(invoice.currency, invoice.totalCents), true);
    totalRow('Paid', money(invoice.currency, invoice.amountPaidCents));
    totalRow('Balance due', money(invoice.currency, invoice.balanceCents), true);

    let notesY = Math.max(y + 10, 560);
    if (notesY > 700) {
      doc.addPage();
      notesY = 60;
    }
    if (invoice.terms) {
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#0E1B2C').text('TERMS', 50, notesY);
      doc.font('Helvetica').fontSize(8.5).fillColor('#5A6675').text(invoice.terms, 50, notesY + 12, { width: 495 });
      notesY = doc.y + 10;
    }
    if (invoice.notes) {
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#0E1B2C').text('NOTES', 50, notesY);
      doc.font('Helvetica').fontSize(8.5).fillColor('#5A6675').text(invoice.notes, 50, notesY + 12, { width: 495 });
      notesY = doc.y + 10;
    }
    doc.font('Helvetica').fontSize(7.5).fillColor('#9AA6B2').text('Generated by the GTN platform. Amounts shown in the invoice currency.', 50, 780, {
      width: 495,
      align: 'center',
    });
  });
}

export function buildReceiptPdf(receipt: ReceiptPdfData, company: CompanySettings): Promise<Buffer> {
  return renderToBuffer((doc) => {
    header(doc, company, 'Receipt', receipt.receiptNumber || '');
    let y = 150;
    doc.font('Helvetica-Bold').fontSize(20).fillColor('#0E1B2C').text('Payment received', 50, y);
    y += 30;
    doc.font('Helvetica').fontSize(11).fillColor('#0E1B2C').text('Amount received', 50, y);
    doc.font('Helvetica-Bold').fontSize(22).fillColor('#12B5A6').text(money(receipt.currency, receipt.amountCents), 50, y + 16);
    y += 58;
    doc.moveTo(50, y).lineTo(545, y).strokeColor('#D9DEE4').lineWidth(1).stroke();
    y += 20;

    const col = (label: string, value: string, x: number, yy: number, width: number) => {
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#5A6675').text(label.toUpperCase(), x, yy, { width });
      doc.font('Helvetica').fontSize(10).fillColor('#0E1B2C').text(value || '—', x, yy + 12, { width });
    };
    col('Receipt number', receipt.receiptNumber, 50, y, 240);
    col('Payment date', receipt.paymentDate, 310, y, 240);
    y += 44;
    col('Invoice', receipt.invoiceNumber, 50, y, 240);
    col('Tracking reference', receipt.trackingReference, 310, y, 240);
    y += 44;
    col('Customer', [receipt.customerName, receipt.customerCompany].filter(Boolean).join(' — '), 50, y, 495);
    y += 44;
    if (receipt.customerEmail) {
      col('Customer email', receipt.customerEmail, 50, y, 240);
      y += 44;
    }

    doc.moveTo(50, y).lineTo(545, y).strokeColor('#D9DEE4').lineWidth(1).stroke();
    y += 16;
    const rows: [string, string][] = [
      ['Invoice total', money(receipt.currency, receipt.invoiceTotalCents)],
      ['Total paid after this payment', money(receipt.currency, receipt.totalPaidAfterCents)],
      ['Remaining balance', money(receipt.currency, receipt.remainingAfterCents)],
    ];
    for (const [label, value] of rows) {
      doc.font('Helvetica').fontSize(10).fillColor('#5A6675').text(label, 50, y, { width: 300 });
      doc.fillColor('#0E1B2C').text(value, 350, y, { width: 195, align: 'right' });
      y += 20;
    }
    y += 10;
    if (receipt.payerName) labelValue(doc, 'Payer', receipt.payerName, 50, y, 240);
    if (receipt.paymentReference) labelValue(doc, 'Payment reference', receipt.paymentReference, 310, y, 240);

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0E1B2C').text('VERIFICATION', 50, 720);
    doc.font('Helvetica').fontSize(9).fillColor('#5A6675').text(`Verification reference: ${receipt.verificationRef}`, 50, 732);
    doc.fontSize(7.5).fillColor('#9AA6B2').text('This receipt confirms a payment recorded by GTN. It is not a payment instruction.', 50, 748, { width: 495 });
  });
}
