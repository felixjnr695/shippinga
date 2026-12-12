/**
 * Money is handled as integer minor units (cents) for every calculation.
 * Values are only converted to decimal strings at the database/PDF boundary.
 * No floating-point arithmetic is used for any financial total.
 */

export function parseCents(input: unknown): number {
  if (input === null || input === undefined || input === '') return 0;
  let s = String(input).trim();
  if (!s) return 0;
  let neg = false;
  if (s.startsWith('-')) {
    neg = true;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  s = s.replace(/,/g, '');
  if (!/^\d*(\.\d*)?$/.test(s)) throw new Error(`Invalid monetary amount: ${input}`);
  const [ipRaw, fpRaw = ''] = s.split('.');
  const ip = ipRaw || '0';
  const frac = (fpRaw + '000').slice(0, 3);
  let cents = BigInt(ip) * 100n + BigInt(frac.slice(0, 2) || '0');
  if (frac[2] && frac[2] >= '5') cents += 1n;
  if (cents > 9007199254740991n) throw new Error('Monetary amount too large');
  return Number(neg ? -cents : cents);
}

/** Parse a quantity to thousandths (3 decimal places) as an integer. */
export function parseQuantityMilli(input: unknown): number {
  if (input === null || input === undefined || input === '') return 0;
  let s = String(input).trim();
  if (!s) return 0;
  let neg = false;
  if (s.startsWith('-')) {
    neg = true;
    s = s.slice(1);
  }
  if (!/^\d*(\.\d*)?$/.test(s)) throw new Error(`Invalid quantity: ${input}`);
  const [ipRaw, fpRaw = ''] = s.split('.');
  const frac = (fpRaw + '000').slice(0, 4);
  let milli = BigInt(ipRaw || '0') * 1000n + BigInt(frac.slice(0, 3));
  if (frac[3] && frac[3] >= '5') milli += 1n;
  return Number(neg ? -milli : milli);
}

/** Parse a percentage rate to 1/10000 of a percent, e.g. 13.5 -> 135000. */
export function parseRate(input: unknown): number {
  if (input === null || input === undefined || input === '') return 0;
  const m = Math.round(Number(String(input).trim()) * 10000);
  if (!Number.isFinite(m)) throw new Error(`Invalid rate: ${input}`);
  return m;
}

/** line total = quantity * unit price, rounded half-up to the cent. */
export function lineTotalCents(quantityMilli: number, unitPriceCents: number): number {
  const product = BigInt(quantityMilli) * BigInt(unitPriceCents);
  const rounded = (product + 500n) / 1000n;
  return Number(rounded);
}

/** amount = cents * (ratePercent * 10000) / (100 * 10000), rounded half-up. */
export function percentOfCents(cents: number, rateScaled: number): number {
  const num = BigInt(cents) * BigInt(rateScaled);
  const den = 1000000n;
  return Number((num + den / 2n) / den);
}

export function formatCents(cents: number): string {
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}${whole}.${frac}`;
}

export function formatQuantityMilli(milli: number): string {
  const neg = milli < 0;
  const abs = Math.abs(milli);
  const whole = Math.floor(abs / 1000);
  const frac = String(abs % 1000).padStart(3, '0').replace(/0+$/, '');
  return frac ? `${neg ? '-' : ''}${whole}.${frac}` : `${neg ? '-' : ''}${whole}`;
}

export function formatRate(rateScaled: number): string {
  const whole = Math.floor(Math.abs(rateScaled) / 10000);
  const frac = String(Math.abs(rateScaled) % 10000).padStart(4, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}

export function money(cents: number): { cents: number; amount: string } {
  return { cents, amount: formatCents(cents) };
}
