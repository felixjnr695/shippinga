import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import { ApiError } from '../lib/errors';
import {
  CSRF_COOKIE,
  SESSION_COOKIE,
  clientIp,
  hasPermission,
  findSession,
  type ActiveSession,
  type SessionUser,
} from '../lib/auth';

export interface AuthedRequest extends Request {
  user: SessionUser;
  activeSession: ActiveSession;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export async function attachSession(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const raw = req.cookies?.[SESSION_COOKIE];
  if (raw) {
    try {
      const session = await findSession(String(raw));
      if (session) {
        (req as AuthedRequest).user = session.user;
        (req as AuthedRequest).activeSession = { id: session.id, userId: session.userId, csrfToken: session.csrfToken, tokenHash: session.tokenHash };
      }
    } catch (err) {
      return next(err);
    }
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!(req as AuthedRequest).user) return next(ApiError.unauthorized());
  next();
}

export function requirePermission(permission: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const user = (req as AuthedRequest).user;
    if (!user) return next(ApiError.unauthorized());
    if (!hasPermission(user, permission)) return next(ApiError.forbidden());
    next();
  };
}

/** Blocks operational APIs until a user replaces a temporary/forced password. */
export function requirePasswordCurrent(req: Request, _res: Response, next: NextFunction): void {
  const user = (req as AuthedRequest).user;
  if (!user) return next(ApiError.unauthorized());
  if (user.mustChangePassword) {
    return next(new ApiError(403, 'password_change_required', 'You must change your password before continuing'));
  }
  next();
}

export function requireRole(role: 'super_admin') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const user = (req as AuthedRequest).user;
    if (!user) return next(ApiError.unauthorized());
    if (user.role !== role) return next(ApiError.forbidden());
    next();
  };
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Double-submit CSRF check for authenticated state-changing requests. */
export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) return next();
  const session = (req as AuthedRequest).activeSession;
  if (!session) return next(); // unauthenticated routes handle their own CSRF (login)
  const header = String(req.headers['x-csrf-token'] || '');
  if (!header || !safeEqual(header, session.csrfToken)) {
    return next(new ApiError(403, 'csrf_failed', 'Invalid or missing CSRF token'));
  }
  next();
}

/** Double-submit CSRF check used by the login endpoint (no session yet). */
export function verifyLoginCsrf(req: Request): void {
  const header = String(req.headers['x-csrf-token'] || '');
  const cookie = String(req.cookies?.[CSRF_COOKIE] || '');
  if (!header || !cookie || !safeEqual(header, cookie)) {
    throw new ApiError(403, 'csrf_failed', 'Invalid or missing CSRF token');
  }
}

export function requestMeta(req: Request): { ip: string; userAgent: string } {
  return { ip: clientIp(req), userAgent: String(req.headers['user-agent'] || '').slice(0, 255) };
}
