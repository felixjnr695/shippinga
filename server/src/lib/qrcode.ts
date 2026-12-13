/**
 * QR Code helper for printable documents.
 * Uses the battle-tested `qrcode` encoder (byte mode, level M) so the code is
 * standards-compliant and scannable, then renders the module matrix as vectors
 * in PDFKit for crisp print output.
 */
import QRCode from 'qrcode';

type Matrix = boolean[][];

export function makeQrMatrix(text: string): Matrix {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const data = qr.modules.data;
  const matrix: Matrix = [];
  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) row.push(Boolean(data[r * size + c]));
    matrix.push(row);
  }
  return matrix;
}

export function renderQrToPdf(doc: PDFKit.PDFDocument, text: string, x: number, y: number, size: number): void {
  const matrix = makeQrMatrix(text);
  const count = matrix.length;
  const cell = size / count;
  doc.save();
  doc.rect(x, y, size, size).fill('#FFFFFF');
  doc.fillColor('#0B1B2B');
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (matrix[r][c]) {
        doc.rect(x + c * cell, y + r * cell, cell + 0.2, cell + 0.2).fill();
      }
    }
  }
  doc.restore();
}
