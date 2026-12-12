import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { config } from '../config';
import { execute, queryOne, query, type Row } from '../db/pool';
import { randomToken, sha256 } from './ids';

export const SESSION_COOKIE = 'gtn_session';
export const CSRF_COOKIE = 'gtn_csrf';

export type RoleKey = 'super_admin' | 'admin';

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  role: RoleKey;
  roleName: string;
  isActive: boolean;
  mustChangePassword: boolean;
  permissions: string[];
}

export interface ActiveSession {
  id: number;
  userId: number;
  csrfToken: string;
  tokenHash: string;
}

const BCRYPT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function loadUser(userId: number): Promise<SessionUser | null> {
  const row = await queryOne<Row>(
    `SELECT u.id, u.email, u.name, u.is_active, u.must_change_password, r.\`key\` AS role_key, r.name AS role_name
     FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? LIMIT 1`,
    [userId],
  );
  if (!row) return null;
  const perms = await query<{ key: string }>(
    `SELECT p.\`key\` AS \`key\` FROM role_permissions rp
     JOIN permissions p ON p.id = rp.permission_id
     JOIN roles r ON r.id = rp.role_id
     WHERE r.\`key\` = ?`,
    [String(row.role_key)],
  );
  return {
    id: Number(row.id),
    email: String(row.email),
    name: String(row.name),
    role: String(row.role_key) as RoleKey,
    roleName: String(row.role_name),
    isActive: Boolean(Number(row.is_active)),
    mustChangePassword: Boolean(Number(row.must_change_password)),
    permissions: perms.map((p) => p.key),
  };
}

function cookieOptions(maxAgeMs: number, httpOnly: boolean): {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax' | 'strict' | 'none';
  domain?: string;
  path: string;
  maxAge: number;
} {
  return {
    httpOnly,
    secure: config.session.cookieSecure,
    sameSite: config.session.cookieSameSite,
    domain: config.session.cookieDomain,
    path: '/',
    maxAge: maxAgeMs,
  };
}

export async function createSession(userId: number, req: Request, res: Response): Promise<{ token: string; csrfToken: string }> {
  const token = randomToken(32);
  const csrfToken = randomToken(24);
  const tokenHash = sha256(token);
  const ttlMs = config.session.ttlHours * 60 * 60 * 1000;
  const ip = clientIp(req);
  const ua = String(req.headers['user-agent'] || '').slice(0, 255);
  await execute(
    `INSERT INTO sessions (user_id, token_hash, csrf_token, ip, user_agent, expires_at, created_at, last_used_at)
     VALUES (?, ?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL ? SECOND), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [userId, tokenHash, csrfToken, ip, ua, Math.floor(ttlMs / 1000)],
  );
  setSessionCookie(res, token, ttlMs);
  setCsrfCookie(res, csrfToken, ttlMs);
  return { token, csrfToken };
}

export function setSessionCookie(res: Response, token: string, ttlMs: number): void {
  res.cookie(SESSION_COOKIE, token, cookieOptions(ttlMs, true));
}

export function setCsrfCookie(res: Response, csrfToken: string, ttlMs: number): void {
  res.cookie(CSRF_COOKIE, csrfToken, cookieOptions(ttlMs, false));
}

export function clearAuthCookies(res: Response): void {
  const base = cookieOptions(0, true);
  res.clearCookie(SESSION_COOKIE, base);
  res.clearCookie(CSRF_COOKIE, { ...base, httpOnly: false });
}

export function clientIp(req: Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.ip || 'unknown';
}

export async function findSession(rawToken: string): Promise<(ActiveSession & { user: SessionUser }) | null> {
  if (!rawToken) return null;
  const tokenHash = sha256(rawToken);
  const row = await queryOne<Row>(
    `SELECT id, user_id, csrf_token FROM sessions
     WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3) LIMIT 1`,
    [tokenHash],
  );
  if (!row) return null;
  const user = await loadUser(Number(row.user_id));
  if (!user || !user.isActive) return null;
  // Best-effort last-used tracking (not on every request to limit writes).
  execute('UPDATE sessions SET last_used_at = UTC_TIMESTAMP(3) WHERE id = ? AND (last_used_at IS NULL OR last_used_at < DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 MINUTE))', [
    Number(row.id),
  ]).catch(() => undefined);
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    csrfToken: String(row.csrf_token),
    tokenHash,
    user,
  };
}

export async function revokeSessionById(sessionId: number): Promise<void> {
  await execute('UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3) WHERE id = ? AND revoked_at IS NULL', [sessionId]);
}

export async function revokeAllUserSessions(userId: number, exceptSessionId?: number): Promise<void> {
  if (exceptSessionId) {
    await execute('UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3) WHERE user_id = ? AND revoked_at IS NULL AND id <> ?', [userId, exceptSessionId]);
  } else {
    await execute('UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3) WHERE user_id = ? AND revoked_at IS NULL', [userId]);
  }
}

export async function purgeExpiredSessions(): Promise<void> {
  await execute('DELETE FROM sessions WHERE expires_at < DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 7 DAY)');
}

export function hasPermission(user: SessionUser, permission: string): boolean {
  if (user.role === 'super_admin') return true;
  return user.permissions.includes(permission);
}
