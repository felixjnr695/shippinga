import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { config } from '../config';
import { execute, queryOne } from '../db/pool';
import {
  CSRF_COOKIE,
  clearAuthCookies,
  createSession,
  hashPassword,
  loadUser,
  revokeAllUserSessions,
  revokeSessionById,
  verifyPassword,
  type SessionUser,
} from '../lib/auth';
import { ApiError, asyncHandler } from '../lib/errors';
import { parseBody } from '../lib/http';
import { writeAudit } from '../lib/audit';
import { clientIp } from '../lib/auth';
import { randomToken } from '../lib/ids';
import { verifyLoginCsrf, type AuthedRequest } from '../middleware/auth';
import { requestMeta } from '../middleware/auth';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Too many login attempts. Please wait a few minutes and try again.' } },
  skipSuccessfulRequests: true,
});

const csrfCookieOptions = {
  httpOnly: false,
  secure: config.session.cookieSecure,
  sameSite: config.session.cookieSameSite,
  domain: config.session.cookieDomain,
  path: '/',
};

function publicUser(user: SessionUser) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    roleName: user.roleName,
    permissions: user.permissions,
    mustChangePassword: user.mustChangePassword,
  };
}

router.get('/csrf', (req, res) => {
  const user = (req as AuthedRequest).user;
  const session = (req as AuthedRequest).activeSession;
  const token = session?.csrfToken || randomToken(24);
  res.cookie(CSRF_COOKIE, token, csrfCookieOptions);
  res.json({ ok: true, csrfToken: token, authenticated: Boolean(user) });
});

router.get(
  '/me',
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const session = (req as AuthedRequest).activeSession;
    if (!user || !session) {
      // Ensure an anonymous double-submit token exists for the login form.
      res.cookie(CSRF_COOKIE, randomToken(24), csrfCookieOptions);
      return res.status(401).json({ error: { code: 'unauthorized', message: 'Not signed in' } });
    }
    res.cookie(CSRF_COOKIE, session.csrfToken, csrfCookieOptions);
    res.json({ user: publicUser(user), csrfToken: session.csrfToken });
  }),
);

router.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    verifyLoginCsrf(req);
    const body = parseBody(
      z.object({
        email: z.string().trim().toLowerCase().email('Enter a valid email address').max(255),
        password: z.string().min(1, 'Password is required').max(200),
      }),
      req.body,
    );

    const row = await queryOne<{
      id: number;
      email: string;
      name: string;
      password_hash: string;
      is_active: number;
      failed_login_attempts: number;
      locked_until: string | null;
    }>(
      `SELECT u.id, u.email, u.name, u.password_hash, u.is_active, u.failed_login_attempts, u.locked_until
       FROM users u WHERE u.email = ? LIMIT 1`,
      [body.email],
    );

    const meta = requestMeta(req);
    const genericError = new ApiError(401, 'invalid_credentials', 'Email or password is incorrect');

    if (!row) {
      await writeAudit({ action: 'login_failed', entityType: 'auth', actorEmail: body.email, context: { reason: 'unknown_email' }, ip: meta.ip });
      throw genericError;
    }
    if (row.locked_until && new Date(row.locked_until.replace(' ', 'T') + 'Z').getTime() > Date.now()) {
      throw new ApiError(429, 'account_locked', 'This account is temporarily locked. Please try again later.');
    }
    if (!Number(row.is_active)) {
      await writeAudit({ action: 'login_failed', entityType: 'auth', actorId: row.id, actorEmail: row.email, context: { reason: 'inactive' }, ip: meta.ip });
      throw new ApiError(403, 'account_disabled', 'This account has been disabled. Contact a Super Admin.');
    }

    const ok = await verifyPassword(body.password, row.password_hash);
    if (!ok) {
      const attempts = Number(row.failed_login_attempts) + 1;
      if (attempts >= 5) {
        await execute('UPDATE users SET failed_login_attempts = ?, locked_until = DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 15 MINUTE) WHERE id = ?', [attempts, row.id]);
      } else {
        await execute('UPDATE users SET failed_login_attempts = ? WHERE id = ?', [attempts, row.id]);
      }
      await writeAudit({ action: 'login_failed', entityType: 'auth', actorId: row.id, actorEmail: row.email, context: { reason: 'bad_password', attempts }, ip: meta.ip });
      throw genericError;
    }

    await execute('UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = UTC_TIMESTAMP(3) WHERE id = ?', [row.id]);
    await createSession(row.id, req, res);
    const user = await loadUser(row.id);
    if (!user) throw new ApiError(500, 'internal_error', 'Could not load account');
    await writeAudit({ action: 'login_success', entityType: 'auth', actorId: user.id, actorEmail: user.email, ip: meta.ip, context: { userAgent: meta.userAgent } });
    res.json({ user: publicUser(user) });
  }),
);

router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const session = (req as AuthedRequest).activeSession;
    const user = (req as AuthedRequest).user;
    if (session) {
      if (req.method !== 'GET') {
        // CSRF is validated by the global admin guard for authenticated sessions.
      }
      await revokeSessionById(session.id);
      if (user) await writeAudit({ action: 'logout', entityType: 'auth', actorId: user.id, actorEmail: user.email, ip: clientIp(req) });
    }
    clearAuthCookies(res);
    res.json({ ok: true });
  }),
);

router.post(
  '/change-password',
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    if (!user) throw ApiError.unauthorized();
    const body = parseBody(
      z.object({
        currentPassword: z.string().min(1, 'Current password is required').max(200),
        newPassword: z.string().min(12, 'New password must be at least 12 characters').max(200),
      }),
      req.body,
    );
    if (body.currentPassword === body.newPassword) throw ApiError.unprocessable('Choose a different password from your current one');
    const row = await queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [user.id]);
    if (!row) throw ApiError.unauthorized();
    const ok = await verifyPassword(body.currentPassword, row.password_hash);
    if (!ok) throw ApiError.unprocessable('Your current password is incorrect', { currentPassword: 'Incorrect password' });
    const hash = await hashPassword(body.newPassword);
    await execute('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', [hash, user.id]);
    const session = (req as AuthedRequest).activeSession;
    await revokeAllUserSessions(user.id, session?.id);
    await writeAudit({ action: 'password_changed', entityType: 'user', entityId: user.id, actorId: user.id, actorEmail: user.email, ip: clientIp(req) });
    res.json({ ok: true });
  }),
);

export default router;
