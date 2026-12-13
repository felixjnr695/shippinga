import fs from 'node:fs';
import path from 'node:path';
import type { CompanySettings } from './settings';

export type DocKind = 'invoice' | 'receipt' | 'tracking' | 'document';

export interface BrandPalette {
  navy: string;
  deep: string;
  teal: string;
  paper: string;
  steel: string;
  coral: string;
  white: string;
  ink: string;
  muted: string;
  line: string;
}

export const PALETTE: BrandPalette = {
  navy: '#0B1B2B',
  deep: '#12314A',
  teal: '#2E7C8C',
  paper: '#F3EEE4',
  steel: '#9AA7B0',
  coral: '#E4573D',
  white: '#FBFAF7',
  ink: '#162534',
  muted: '#5B6B78',
  line: '#D7DFE6',
};

const LOGO_CANDIDATES = [
  path.resolve(process.cwd(), 'public/brand/gtn-logo.png'), // optional raster
  path.resolve(process.cwd(), 'public/brand/gtn-icon-512.png'),
  path.resolve(__dirname, '../../../public/public/brand/gtn-icon-512.png'),
  path.resolve(__dirname, '../../public/brand/gtn-icon-512.png'),
];

let logoBuffer: Buffer | null | undefined;
export function getLogoBuffer(): Buffer | null {
  if (logoBuffer !== undefined) return logoBuffer;
  for (const p of LOGO_CANDIDATES) {
    try {
      if (fs.existsSync(p)) {
        logoBuffer = fs.readFileSync(p);
        return logoBuffer;
      }
    } catch {
      // try next
    }
  }
  logoBuffer = null;
  return logoBuffer;
}

export function displayCompanyName(company: CompanySettings): string {
  return company.name || 'Global Transport Network';
}

export function displayCompanyLegal(company: CompanySettings): string | null {
  const legal = (company.legalName || '').trim();
  const name = (company.name || '').trim();
  if (!legal || legal.toLowerCase() === name.toLowerCase()) return null;
  return legal;
}

export function companyContactLines(company: CompanySettings): string[] {
  const lines: string[] = [];
  const legal = displayCompanyLegal(company);
  if (legal) lines.push(legal);
  if (company.address?.trim()) lines.push(company.address.trim());
  const contact = [company.email?.trim(), company.phone?.trim()].filter(Boolean).join('  •  ');
  if (contact) lines.push(contact);
  if (company.website?.trim()) lines.push(company.website.trim());
  if (company.taxId?.trim()) lines.push(`Tax ID: ${company.taxId.trim()}`);
  return lines;
}

export function docTitle(kind: DocKind): string {
  switch (kind) {
    case 'invoice': return 'INVOICE';
    case 'receipt': return 'PAYMENT RECEIPT';
    case 'tracking': return 'SHIPMENT TRACKING DOCUMENT';
    default: return 'DOCUMENT';
  }
}

export function safeFilenamePart(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'document';
}
