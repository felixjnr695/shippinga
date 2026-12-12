import type { Request } from 'express';
import { z, type ZodSchema } from 'zod';
import { ApiError } from './errors';

export function parsePagination(req: Request, defaults = { page: 1, pageSize: 20, maxPageSize: 100 }) {
  const page = Math.max(1, Number.parseInt(String(req.query.page || defaults.page), 10) || defaults.page);
  const pageSizeRaw = Number.parseInt(String(req.query.pageSize || defaults.pageSize), 10) || defaults.pageSize;
  const pageSize = Math.min(defaults.maxPageSize, Math.max(1, pageSizeRaw));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function parseBody<T>(schema: ZodSchema<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    const details: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join('.') || '_';
      if (!details[key]) details[key] = issue.message;
    }
    throw ApiError.unprocessable('Please check the highlighted fields and try again.', details);
  }
  return result.data;
}

export function parseQuery<T>(schema: ZodSchema<T>, query: unknown): T {
  return parseBody(schema, query);
}

export const emailSchema = z.string().trim().email('Enter a valid email address').max(255);
export const optionalEmail = z.union([z.string().trim().email('Enter a valid email address').max(255), z.literal(''), z.null()]).optional();
export const nonEmpty = (max = 255) => z.string().trim().min(1, 'This field is required').max(max);

export function likeTerm(term: string): string {
  return `%${term.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
}
