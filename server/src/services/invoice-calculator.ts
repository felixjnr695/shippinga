import {
  formatCents,
  lineTotalCents,
  parseCents,
  parseRate,
  percentOfCents,
} from '../lib/money';
import { ApiError } from '../lib/errors';

export interface RawItem {
  description: string;
  quantity: string | number;
  unitPrice: string | number;
}

export interface ComputedItem {
  description: string;
  quantityMilli: number;
  unitPriceCents: number;
  lineTotalCents: number;
}

export interface InvoiceCalculation {
  items: ComputedItem[];
  subtotalCents: number;
  discountType: 'none' | 'fixed' | 'percent';
  discountValueScaled: string;
  discountAmountCents: number;
  taxRateScaled: number;
  taxAmountCents: number;
  totalCents: number;
}

function toMilli(qty: string | number): number {
  const s = String(qty).trim();
  if (!s) return 0;
  if (!/^\d+(\.\d{1,3})?$/.test(s)) throw ApiError.unprocessable(`Invalid quantity: ${qty}`);
  const [ip, fp = ''] = s.split('.');
  return Number(ip) * 1000 + Number((fp + '000').slice(0, 3));
}

function toRateScaled(rate: string | number): number {
  const s = String(rate).trim();
  if (!s) return 0;
  if (!/^\d+(\.\d{1,4})?$/.test(s)) throw ApiError.unprocessable(`Invalid percentage: ${rate}`);
  return Math.round(Number(s) * 10000);
}

export function calculateInvoice(input: {
  items: RawItem[];
  discountType?: 'none' | 'fixed' | 'percent';
  discountValue?: string | number;
  taxRate?: string | number;
}): InvoiceCalculation {
  if (!input.items || input.items.length === 0) throw ApiError.unprocessable('An invoice needs at least one line item');
  const items: ComputedItem[] = input.items.map((it, idx) => {
    const description = String(it.description || '').trim();
    if (!description) throw ApiError.unprocessable(`Line ${idx + 1} needs a description`);
    const quantityMilli = toMilli(it.quantity);
    if (quantityMilli <= 0) throw ApiError.unprocessable(`Line ${idx + 1} needs a positive quantity`);
    let unitPriceCents: number;
    try {
      unitPriceCents = parseCents(it.unitPrice);
    } catch {
      throw ApiError.unprocessable(`Line ${idx + 1} has an invalid unit price`);
    }
    if (unitPriceCents < 0) throw ApiError.unprocessable(`Line ${idx + 1} has a negative unit price`);
    return {
      description,
      quantityMilli,
      unitPriceCents,
      lineTotalCents: lineTotalCents(quantityMilli, unitPriceCents),
    };
  });

  const subtotalCents = items.reduce((sum, i) => sum + i.lineTotalCents, 0);
  const discountType = input.discountType ?? 'none';
  let discountValueScaled = '0';
  let discountAmountCents = 0;
  if (discountType === 'percent') {
    const scaled = toRateScaled(input.discountValue ?? 0);
    if (scaled < 0 || scaled > 1000000) throw ApiError.unprocessable('Discount percentage must be between 0 and 100');
    discountAmountCents = percentOfCents(subtotalCents, scaled);
    discountValueScaled = (scaled / 10000).toFixed(4);
  } else if (discountType === 'fixed') {
    let fixed: number;
    try {
      fixed = parseCents(input.discountValue ?? 0);
    } catch {
      throw ApiError.unprocessable('Invalid fixed discount amount');
    }
    if (fixed < 0) throw ApiError.unprocessable('Discount cannot be negative');
    if (fixed > subtotalCents) throw ApiError.unprocessable('Discount cannot exceed the subtotal');
    discountAmountCents = fixed;
    discountValueScaled = formatCents(fixed);
  }

  const taxableCents = subtotalCents - discountAmountCents;
  const taxRateScaled = toRateScaled(input.taxRate ?? 0);
  if (taxRateScaled < 0 || taxRateScaled > 1000000) throw ApiError.unprocessable('Tax rate must be between 0 and 100');
  const taxAmountCents = percentOfCents(taxableCents, taxRateScaled);
  const totalCents = taxableCents + taxAmountCents;

  return {
    items,
    subtotalCents,
    discountType,
    discountValueScaled,
    discountAmountCents,
    taxRateScaled,
    taxAmountCents,
    totalCents,
  };
}

export { parseRate };
