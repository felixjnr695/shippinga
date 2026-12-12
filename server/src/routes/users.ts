import { Router } from 'express';
import { z } from 'zod';
import crypto from 'node:crypto';
import { execute, query, queryOne } from '../db/pool';
import { ApiError, asyncHandler } from '../lib/errors';
import { parseBody, parsePagination } from '../lib/http';
import { hashPassword, revokeAllUserSessions } from '../lib/auth';
import { writeAudit } from '../lib/audit';
import { clientIp } from '../lib/auth';
import type { AuthedRequest } from '../middleware/auth';

const router = Router();

function mapUser(row: Record<string, any>) {
  return {
    id: Number(row.id),
    email: row.email,
    name: row.name,
    role: row.role_key,
    roleName: row.role_name,
    isActive: Boolean(Number(row.is_active)),
    mustChangePassword: Boolean(Number(row.must_change_password)),
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function generatePassword(): string {
  // Ambiguous-character-free, comfortably above policy length.
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 20; i += 1) out += alphabet[crypto.randomInt(0, alphabet.length)];
  return out;
}

async function roleId(key: string): Promise<number> {
  const row = await queryOne<{ id: number }>('SELECT id FROM roles WHERE `key` = ?', [key]);
  if (!row) throw ApiError.unprocessable('Unknown role');
  return Number(row.id);
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset } = parsePagination(req);
    const rows = await query<Record<string, any>>(
      `SELECT u.*, r.\`key\` AS role_key, r.name AS role_name FROM users u JOIN roles r ON r.id = u.role_id
       ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?`,
      [pageSize, offset],
    );
    const count = await queryOne<{ total: number }>('SELECT COUNT(*) AS total FROM users');
    res.json({ items: rows.map(mapUser), page, pageSize, total: Number(count?.total ?? 0) });
  }),
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = parseBody(
      z.object({
        email: z.string().trim().toLowerCase().email('Enter a valid email address').max(255),
        name: z.string().trim().min(1, 'Name is required').max(120),
        role: z.enum(['super_admin', 'admin']),
        password: z.string().min(12, 'Password must be at least 12 characters').max(200).optional(),
      }),
      req.body,
    );
    const actor = (req as AuthedRequest).user;
    const rid = await roleId(data.role);
    const password = data.password ?? generatePassword();
    const hash = await hashPassword(password);
    let id = 0;
    try {
      const result = await execute(
        'INSERT INTO users (email, name, password_hash, role_id, is_active, must_change_password, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 1, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))',
        [data.email, data.name, hash, rid, actor.id],
      );
      id = result.insertId;
    } catch (err) {
      if ((err as { code?: string }).code === 'ER_DUP_ENTRY') throw ApiError.conflict('An account with that email already exists');
      throw err;
    }
    await writeAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'user_created',
      entityType: 'user',
      entityId: id,
      context: { email: data.email, role: data.role },
      ip: clientIp(req),
    });
    const row = await queryOne<Record<string, any>>(
      'SELECT u.*, r.`key` AS role_key, r.name AS role_name FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?',
      [id],
    );
    res.status(201).json({ user: mapUser(row!), temporaryPassword: data.password ? undefined : password, passwordWasGenerated: !data.password });
  }),
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne<Record<string, any>>('SELECT u.*, r.`key` AS role_key FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?', [id]);
    if (!existing) throw ApiError.notFound('User not found');
    const data = parseBody(
      z.object({
        name: z.string().trim().min(1).max(120).optional(),
        role: z.enum(['super_admin', 'admin']).optional(),
        isActive: z.boolean().optional(),
      }),
      req.body,
    );
    const actor = (req as AuthedRequest).user;
    if (id === actor.id && (data.role !== undefined || data.isActive !== undefined)) {
      throw ApiError.forbidden('You cannot change your own role or active status');
    }
    if (existing.role_key === 'super_admin' && (data.role === 'admin' || data.isActive === false)) {
      const activeSupers = await queryOne<{ n: number }>(
        "SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id WHERE r.`key` = 'super_admin' AND u.is_active = 1",
      );
      if (Number(activeSupers?.n ?? 0) <= 1) throw ApiError.conflict('At least one active Super Admin must remain');
    }
    const sets: string[] = [];
    const params: unknown[] = [];
    if (data.name !== undefined) {
      sets.push('name = ?');
      params.push(data.name);
    }
    if (data.role !== undefined) {
      sets.push('role_id = ?');
      params.push(await roleId(data.role));
    }
    if (data.isActive !== undefined) {
      sets.push('is_active = ?');
      params.push(data.isActive ? 1 : 0);
    }
    if (!sets.length) throw ApiError.badRequest('No changes supplied');
    await execute(`UPDATE users SET ${sets.join(', ')}, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`, [...params, id]);
    if (data.isActive === false) await revokeAllUserSessions(id);
    await writeAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'user_updated',
      entityType: 'user',
      entityId: id,
      context: { changes: data, email: existing.email },
      ip: clientIp(req),
    });
    const row = await queryOne<Record<string, any>>(
      'SELECT u.*, r.`key` AS role_key, r.name AS role_name FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?',
      [id],
    );
    res.json({ user: mapUser(row!) });
  }),
);

router.post(
  '/:id/reset-password',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne<Record<string, any>>('SELECT id, email FROM users WHERE id = ?', [id]);
    if (!existing) throw ApiError.notFound('User not found');
    const data = parseBody(z.object({ password: z.string().min(12, 'Password must be at least 12 characters').max(200).optional() }), req.body ?? {});
    const password = data.password ?? generatePassword();
    const hash = await hashPassword(password);
    await execute('UPDATE users SET password_hash = ?, must_change_password = 1, failed_login_attempts = 0, locked_until = NULL, updated_at = UTC_TIMESTAMP(3) WHERE id = ?', [hash, id]);
    await revokeAllUserSessions(id);
    const actor = (req as AuthedRequest).user;
    await writeAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'user_password_reset',
      entityType: 'user',
      entityId: id,
      context: { email: existing.email },
      ip: clientIp(req),
    });
    res.json({ ok: true, temporaryPassword: data.password ? undefined : password, passwordWasGenerated: !data.password });
  }),
);

router.post(
  '/:id/revoke-sessions',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT id FROM users WHERE id = ?', [id]);
    if (!existing) throw ApiError.notFound('User not found');
    await revokeAllUserSessions(id);
    const actor = (req as AuthedRequest).user;
    await writeAudit({ actorId: actor.id, actorEmail: actor.email, action: 'user_sessions_revoked', entityType: 'user', entityId: id, ip: clientIp(req) });
    res.json({ ok: true });
  }),
);

export default router;
