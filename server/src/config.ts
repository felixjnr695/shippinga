import path from 'node:path';
import dotenv from 'dotenv';

// Load server/.env regardless of whether we run from src (tsx) or dist (node).
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

function str(name: string, fallback = ''): string {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}

function num(name: string, fallback: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && process.env[name] !== '' && process.env[name] !== undefined ? v : fallback;
}

function bool(name: string, fallback: boolean): boolean {
  const v = process.env[name];
  if (v === undefined || v === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}

const nodeEnv = str('NODE_ENV', 'development');

export const config = {
  nodeEnv,
  isProduction: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: num('PORT', 4000),
  host: str('HOST', '0.0.0.0'),
  publicSiteUrl: str('PUBLIC_SITE_URL', 'http://localhost:4321').replace(/\/+$/, ''),
  trustProxy: bool('TRUST_PROXY', false),
  db: {
    url: str('DATABASE_URL'),
    host: str('DB_HOST', '127.0.0.1'),
    port: num('DB_PORT', 3306),
    user: str('DB_USER', 'gtn'),
    password: str('DB_PASSWORD', ''),
    database: str('DB_NAME', 'gtn'),
    connectionLimit: num('DB_CONNECTION_LIMIT', 10),
  },
  session: {
    secret: str('SESSION_SECRET', ''),
    ttlHours: num('SESSION_TTL_HOURS', 12),
    cookieSecure: bool('COOKIE_SECURE', nodeEnv === 'production'),
    cookieSameSite: str('COOKIE_SAME_SITE', 'lax') as 'lax' | 'strict' | 'none',
    cookieDomain: str('COOKIE_DOMAIN') || undefined,
  },
  allowedOrigins: str('ALLOWED_ORIGINS', 'http://localhost:4321,http://127.0.0.1:4321,http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  email: {
    provider: str('EMAIL_PROVIDER', 'console').toLowerCase(),
    from: str('EMAIL_FROM', 'Global Transport Network <no-reply@globaltransportnetwork.org>'),
    testRecipient: str('EMAIL_TEST_RECIPIENT'),
    smtp: {
      host: str('SMTP_HOST'),
      port: num('SMTP_PORT', 587),
      secure: bool('SMTP_SECURE', false),
      user: str('SMTP_USER'),
      password: str('SMTP_PASSWORD'),
    },
  },
  map: {
    tileUrl: str('MAP_TILE_URL', 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'),
    attribution: str('MAP_TILE_ATTRIBUTION', '&copy; OpenStreetMap contributors'),
    defaultLat: process.env.MAP_DEFAULT_LAT ? num('MAP_DEFAULT_LAT', 0) : null,
    defaultLng: process.env.MAP_DEFAULT_LNG ? num('MAP_DEFAULT_LNG', 0) : null,
    defaultZoom: num('MAP_DEFAULT_ZOOM', 2),
  },
  company: {
    name: str('COMPANY_NAME', 'Global Transport Network'),
    legalName: str('COMPANY_LEGAL_NAME'),
    address: str('COMPANY_ADDRESS'),
    email: str('COMPANY_EMAIL'),
    phone: str('COMPANY_PHONE'),
    website: str('COMPANY_WEBSITE', 'https://globaltransportnetwork.org'),
    taxId: str('COMPANY_TAX_ID'),
    defaultCurrency: str('DEFAULT_CURRENCY', 'USD').toUpperCase().slice(0, 3),
    invoiceTerms: str('DEFAULT_INVOICE_TERMS', 'Payment due within 14 days of the invoice date.'),
  },
} as const;

export function assertConfig(): void {
  const problems: string[] = [];
  if (!config.db.url && !config.db.database) problems.push('DB_NAME/DATABASE_URL is not configured');
  if (!config.isTest && config.session.secret.length < 32) {
    problems.push('SESSION_SECRET must be set to at least 32 characters');
  }
  if (config.session.cookieSameSite === 'none' && !config.session.cookieSecure) {
    problems.push('COOKIE_SAME_SITE=none requires COOKIE_SECURE=true');
  }
  if (problems.length && config.isProduction) {
    throw new Error(`Invalid configuration:\n - ${problems.join('\n - ')}`);
  }
  if (problems.length) {
    // eslint-disable-next-line no-console
    console.warn(`[config] warnings:\n - ${problems.join('\n - ')}`);
  }
}
