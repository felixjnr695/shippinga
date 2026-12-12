import { Router } from 'express';
import { z } from 'zod';
import { execute, query } from '../db/pool';
import { ApiError, asyncHandler } from '../lib/errors';
import { parseBody } from '../lib/http';
import { SETTING_KEYS, getCompanySettings, getMapSettings, getSettingsMap, type SettingKey } from '../services/settings';
import { isValidEmail } from '../services/email';
import { writeAudit } from '../lib/audit';
import { clientIp } from '../lib/auth';
import type { AuthedRequest } from '../middleware/auth';

const router = Router();

const KEY_SET = new Set<string>(SETTING_KEYS);

const MAX_LEN: Partial<Record<SettingKey, number>> = {
  company_name: 160,
  company_legal_name: 200,
  company_address: 255,
  company_email: 255,
  company_phone: 60,
  company_website: 255,
  company_tax_id: 80,
  invoice_terms: 2000,
  map_tile_url: 500,
  map_tile_attribution: 300,
};

function validateValue(key: SettingKey, raw: string): string {
  const value = raw.trim();
  const max = MAX_LEN[key];
  if (max && value.length > max) throw ApiError.unprocessable(`Value for ${key} must be at most ${max} characters`);
  switch (key) {
    case 'company_email':
      if (value && !isValidEmail(value)) throw ApiError.unprocessable('Company email must be a valid email address');
      return value;
    case 'default_currency':
      if (!/^[A-Za-z]{3}$/.test(value)) throw ApiError.unprocessable('Default currency must be a 3-letter ISO code');
      return value.toUpperCase();
    case 'default_tax_rate': {
      const n = Number(value);
      if (value === '' || !Number.isFinite(n) || n < 0 || n > 100) throw ApiError.unprocessable('Default tax rate must be between 0 and 100');
      return value;
    }
    case 'map_tile_url':
      if (value && !/^https?:\/\//i.test(value)) throw ApiError.unprocessable('Map tile URL must start with http:// or https://');
      return value;
    case 'map_default_lat': {
      if (value === '') return value;
      const n = Number(value);
      if (!Number.isFinite(n) || n < -90 || n > 90) throw ApiError.unprocessable('Default latitude must be between -90 and 90');
      return value;
    }
    case 'map_default_lng': {
      if (value === '') return value;
      const n = Number(value);
      if (!Number.isFinite(n) || n < -180 || n > 180) throw ApiError.unprocessable('Default longitude must be between -180 and 180');
      return value;
    }
    case 'map_default_zoom': {
      if (value === '') return value;
      const n = Number(value);
      if (!Number.isInteger(n) || n < 1 || n > 19) throw ApiError.unprocessable('Default zoom must be a whole number between 1 and 19');
      return value;
    }
    default:
      return value;
  }
}

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const settings = await getSettingsMap();
    const company = await getCompanySettings();
    const map = await getMapSettings();
    const protectedRows = await query<{ key: string }>('SELECT `key` FROM system_settings WHERE is_protected = 1');
    res.json({
      settings,
      company,
      map,
      editableKeys: [...SETTING_KEYS],
      protectedKeys: protectedRows.map((r) => r.key),
    });
  }),
);

router.patch(
  '/',
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ settings: z.record(z.string(), z.union([z.string(), z.number(), z.null()])) }), req.body);
    const entries = Object.entries(body.settings);
    if (!entries.length) throw ApiError.badRequest('No settings supplied');
    const updates: Array<{ key: SettingKey; value: string }> = [];
    for (const [key, raw] of entries) {
      if (!KEY_SET.has(key)) throw ApiError.badRequest(`Unknown setting: ${key}`);
      const stringValue = raw === null || raw === undefined ? '' : String(raw);
      updates.push({ key: key as SettingKey, value: validateValue(key as SettingKey, stringValue) });
    }
    const user = (req as AuthedRequest).user;
    for (const u of updates) {
      await execute(
        'INSERT INTO system_settings (`key`, value, updated_by, updated_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by), updated_at = UTC_TIMESTAMP(3)',
        [u.key, u.value, user.id],
      );
    }
    await writeAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: 'settings_updated',
      entityType: 'settings',
      entityId: null,
      context: { keys: updates.map((u) => u.key) },
      ip: clientIp(req),
    });
    const settings = await getSettingsMap();
    const company = await getCompanySettings();
    const map = await getMapSettings();
    res.json({ settings, company, map, updated: updates.map((u) => u.key) });
  }),
);

export default router;
