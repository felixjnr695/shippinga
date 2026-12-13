import crypto from 'node:crypto';

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomRef(length = 10): string {
  let out = '';
  for (let i = 0; i < length; i += 1) out += REF_ALPHABET[crypto.randomInt(0, REF_ALPHABET.length)];
  return out;
}

async function uniqueWithPrefix(
  prefix: string,
  exists: (candidate: string) => Promise<boolean>,
  length = 10,
  attempts = 8,
): Promise<string> {
  for (let i = 0; i < attempts; i += 1) {
    const candidate = `${prefix}${randomRef(length)}`;
    if (!(await exists(candidate))) return candidate;
  }
  throw new Error(`Could not generate a unique reference for prefix ${prefix}`);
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
  return `VRF-${randomRef(12)}`;
}

export function invoiceReference(): string {
  return `GTN-INV-${randomRef(10)}`;
}

export function receiptReference(): string {
  return `GTN-RCP-${randomRef(10)}`;
}

export function paymentReference(): string {
  return `GTN-PAY-${randomRef(10)}`;
}

export function creditNoteReference(): string {
  return `GTN-CRN-${randomRef(10)}`;
}

/** @deprecated Use invoiceReference(). Kept only for backward compile safety during migration. */
export function invoiceNumber(_id: number, _date = new Date()): string {
  return invoiceReference();
}

/** @deprecated Use receiptReference(). */
export function receiptNumber(_id: number, _date = new Date()): string {
  return receiptReference();
}

export { uniqueWithPrefix };
