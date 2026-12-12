import crypto from 'node:crypto';

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomRef(length = 8): string {
  let out = '';
  for (let i = 0; i < length; i += 1) out += REF_ALPHABET[crypto.randomInt(0, REF_ALPHABET.length)];
  return out;
}

export function trackingReference(): string {
  return `GTN-${randomRef(8)}`;
}

export function quoteReference(): string {
  return `QTE-${randomRef(8)}`;
}

export function enquiryReference(): string {
  return `ENQ-${randomRef(8)}`;
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function verificationReference(): string {
  return `VR-${randomRef(12)}`;
}

export function invoiceNumber(id: number, date = new Date()): string {
  return `INV-${date.getUTCFullYear()}-${String(id).padStart(6, '0')}`;
}

export function receiptNumber(id: number, date = new Date()): string {
  return `RCT-${date.getUTCFullYear()}-${String(id).padStart(6, '0')}`;
}
