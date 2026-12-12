import { config } from '../config';
import { query } from '../db/pool';

export interface CompanySettings {
  name: string;
  legalName: string;
  address: string;
  email: string;
  phone: string;
  website: string;
  taxId: string;
  defaultCurrency: string;
  invoiceTerms: string;
  defaultTaxRate: string;
}

export interface MapSettings {
  tileUrl: string;
  attribution: string;
  defaultLat: number | null;
  defaultLng: number | null;
  defaultZoom: number;
}

export const SETTING_KEYS = [
  'company_name',
  'company_legal_name',
  'company_address',
  'company_email',
  'company_phone',
  'company_website',
  'company_tax_id',
  'default_currency',
  'invoice_terms',
  'default_tax_rate',
  'map_tile_url',
  'map_tile_attribution',
  'map_default_lat',
  'map_default_lng',
  'map_default_zoom',
] as const;

export type SettingKey = (typeof SETTING_KEYS)[number];

export async function getSettingsMap(): Promise<Record<string, string>> {
  const rows = await query<{ key: string; value: string | null }>('SELECT `key`, value FROM system_settings');
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value ?? '';
  return map;
}

export async function getCompanySettings(): Promise<CompanySettings> {
  const s = await getSettingsMap();
  const pick = (key: string, fallback: string) => (s[key] !== undefined && s[key] !== '' ? s[key] : fallback);
  return {
    name: pick('company_name', config.company.name),
    legalName: pick('company_legal_name', config.company.legalName),
    address: pick('company_address', config.company.address),
    email: pick('company_email', config.company.email),
    phone: pick('company_phone', config.company.phone),
    website: pick('company_website', config.company.website),
    taxId: pick('company_tax_id', config.company.taxId),
    defaultCurrency: pick('default_currency', config.company.defaultCurrency).toUpperCase().slice(0, 3),
    invoiceTerms: pick('invoice_terms', config.company.invoiceTerms),
    defaultTaxRate: pick('default_tax_rate', '0'),
  };
}

export async function getMapSettings(): Promise<MapSettings> {
  const s = await getSettingsMap();
  const lat = s.map_default_lat !== undefined && s.map_default_lat !== '' ? Number(s.map_default_lat) : config.map.defaultLat;
  const lng = s.map_default_lng !== undefined && s.map_default_lng !== '' ? Number(s.map_default_lng) : config.map.defaultLng;
  const zoom = s.map_default_zoom !== undefined && s.map_default_zoom !== '' ? Number(s.map_default_zoom) : config.map.defaultZoom;
  return {
    tileUrl: s.map_tile_url || config.map.tileUrl,
    attribution: s.map_tile_attribution || config.map.attribution,
    defaultLat: Number.isFinite(lat as number) ? (lat as number) : null,
    defaultLng: Number.isFinite(lng as number) ? (lng as number) : null,
    defaultZoom: Number.isFinite(zoom) ? zoom : 2,
  };
}
