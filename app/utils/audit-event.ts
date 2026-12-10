import prisma from '@/utils/prisma';
import type { NextApiRequest } from 'next';
import 'server-only';

// Security audit events (Admin > Audit Log, action column). Detail is JSON of
// what happened: never put tokens, keys or passwords in it.
export interface IAuditMeta {
  ip?: string | null;
  userAgent?: string | null;
}

export const metaOf = (req: NextApiRequest): IAuditMeta => {
  const header = req.headers['cf-connecting-ip'] ?? req.headers['x-forwarded-for'] ?? req.headers['x-real-ip'];
  const value = Array.isArray(header) ? header[0] : header;
  const ua = req.headers['user-agent'];
  return {
    ip: (value ? value.split(',')[0].trim() : req.socket?.remoteAddress ?? null)?.slice(0, 45) ?? null,
    userAgent: (Array.isArray(ua) ? ua[0] : ua) ?? null
  };
};

export const auditEvent = (event: {
  action: string;
  userId?: string | null;
  detail?: Record<string, unknown>;
  meta?: IAuditMeta;
  path?: string;
  method?: string;
  statusCode?: number | null;
}): Promise<void> =>
  prisma.auditLogs
    .create({
      data: {
        action: event.action.slice(0, 60),
        userId: event.userId ?? null,
        method: (event.method ?? 'EVENT').slice(0, 10),
        path: (event.path ?? event.action).slice(0, 500),
        statusCode: event.statusCode ?? null,
        ipAddress: event.meta?.ip ?? null,
        userAgent: event.meta?.userAgent ?? null,
        detail: event.detail ? JSON.stringify(event.detail).slice(0, 4000) : null
      }
    })
    .then(() => undefined)
    .catch((error: Error) => {
      console.error('[AUDIT EVENT]', event.action, error.message);
    });

// Tool arguments for the log: strings cut to 200 characters, at most 1,000 in all.
export const shortArgs = (args: Record<string, unknown>): string | null => {
  const keys = Object.keys(args);
  if (!keys.length) return null;
  const cut = (v: unknown): unknown =>
    typeof v === 'string' ? (v.length > 200 ? `${v.slice(0, 200)}…` : v) : Array.isArray(v) ? v.slice(0, 20).map(cut) : v && typeof v === 'object' ? '{…}' : v;
  const text = JSON.stringify(Object.fromEntries(keys.slice(0, 30).map((k) => [k, cut(args[k])])));
  return text.length > 1000 ? `${text.slice(0, 1000)}…` : text;
};
