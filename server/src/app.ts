import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config';
import { ApiError } from './lib/errors';
import { hasPermission } from './lib/auth';
import { attachSession, requireAuth, requirePasswordCurrent, requireRole, csrfProtection, type AuthedRequest } from './middleware/auth';

import publicRouter from './routes/public';
import authRouter from './routes/auth';
import shipmentsRouter from './routes/shipments';
import trackingRouter from './routes/tracking';
import invoicesRouter from './routes/invoices';
import paymentsRouter from './routes/payments';
import receiptsRouter from './routes/receipts';
import quotesRouter from './routes/quotes';
import enquiriesRouter from './routes/enquiries';
import customersRouter from './routes/customers';
import dashboardRouter from './routes/dashboard';
import emailsRouter from './routes/emails';
import usersRouter from './routes/users';
import auditRouter from './routes/audit';
import settingsRouter from './routes/settings';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function permissionGuard(readPermission: string, writePermission = readPermission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const user = (req as AuthedRequest).user;
    if (!user) return next(ApiError.unauthorized());
    const needed = SAFE_METHODS.has(req.method) ? readPermission : writePermission;
    if (!hasPermission(user, needed)) return next(ApiError.forbidden());
    next();
  };
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || config.allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new ApiError(403, 'cors_forbidden', 'This origin is not allowed to access the API'));
      },
      credentials: true,
      methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Requested-With'],
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(attachSession);

  // Public site (tracking, quote/contact intake, health, map config). Rate limited per-route.
  app.use('/api/public', publicRouter);

  // Authentication. Login validates its own anonymous CSRF; other mutations use the session CSRF.
  app.use('/api/auth', csrfProtection, authRouter);

  const guarded = [requireAuth, requirePasswordCurrent, csrfProtection];

  app.use('/api/dashboard', guarded, permissionGuard('shipments.read'), dashboardRouter);
  app.use('/api/shipments', guarded, permissionGuard('shipments.read', 'shipments.write'), shipmentsRouter);
  app.use('/api/tracking-events', guarded, permissionGuard('shipments.read', 'shipments.write'), trackingRouter);
  app.use('/api/invoices', guarded, permissionGuard('invoices.read', 'invoices.write'), invoicesRouter);
  app.use('/api/payments', guarded, permissionGuard('payments.read', 'payments.write'), paymentsRouter);
  app.use('/api/receipts', guarded, permissionGuard('receipts.read', 'receipts.write'), receiptsRouter);
  app.use('/api/quotes', guarded, permissionGuard('quotes.read', 'quotes.write'), quotesRouter);
  app.use('/api/enquiries', guarded, permissionGuard('enquiries.read', 'enquiries.write'), enquiriesRouter);
  app.use('/api/customers', guarded, permissionGuard('customers.read', 'customers.write'), customersRouter);
  app.use('/api/emails', guarded, permissionGuard('emails.read', 'emails.send'), emailsRouter);

  app.use('/api/users', guarded, requireRole('super_admin'), usersRouter);
  app.use('/api/audit-logs', guarded, requireRole('super_admin'), auditRouter);
  app.use('/api/settings', guarded, requireRole('super_admin'), settingsRouter);

  app.use('/api', (_req, _res, next) => next(ApiError.notFound('API route not found')));

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ApiError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    }
    const maybe = err as { type?: string; status?: number; code?: string; message?: string };
    if (maybe?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'bad_request', message: 'Malformed JSON body' } });
    }
    if (maybe?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: { code: 'conflict', message: 'That record already exists' } });
    }
    if (maybe?.code === 'ER_NO_REFERENCED_ROW_2' || maybe?.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({ error: { code: 'conflict', message: 'That change conflicts with existing records' } });
    }
    // eslint-disable-next-line no-console
    console.error('[api] unhandled error:', err);
    return res.status(500).json({ error: { code: 'internal_error', message: 'Something went wrong. Please try again.' } });
  });

  return app;
}
