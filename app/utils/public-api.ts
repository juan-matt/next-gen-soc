import { ApiScope } from '@/utils/api-scopes';
import { ApiError } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { createHash, randomBytes } from 'node:crypto';
import type { NextApiRequest, NextApiResponse } from 'next';
import 'server-only';

// AgenticSOC API: requests carry an API key (Authorization: Bearer demc_... or
// X-API-Key). Keys are stored as SHA-256 hashes; scopes and an optional
// client limit what each key can do.

export interface IApiKeyContext {
  id: string;
  name: string;
  scopes: ApiScope[];
  customerId: string | null;
}

type Method = 'GET' | 'POST' | 'DELETE';
type PublicHandler = (req: NextApiRequest, res: NextApiResponse, key: IApiKeyContext) => Promise<void>;

const RATE_LIMIT = 120; // requests per minute per key
const hits = new Map<string, { minute: number; count: number }>();

export const hashKey = (key: string): string => createHash('sha256').update(key).digest('hex');

export const newApiKey = (): { key: string; prefix: string; hash: string } => {
  const key = `demc_${randomBytes(30).toString('base64url')}`;
  return { key, prefix: key.slice(0, 12), hash: hashKey(key) };
};

const ipOf = (req: NextApiRequest): string | null => {
  const header = req.headers['cf-connecting-ip'] ?? req.headers['x-forwarded-for'] ?? req.headers['x-real-ip'];
  const value = Array.isArray(header) ? header[0] : header;
  return value ? value.split(',')[0].trim().slice(0, 100) : req.socket?.remoteAddress ?? null;
};

const readKey = (req: NextApiRequest): string | null => {
  const header = req.headers['x-api-key'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  const auth = req.headers.authorization;
  return auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null;
};

const parseScopes = (value: string): ApiScope[] => {
  try {
    const list = JSON.parse(value);
    return Array.isArray(list) ? (list as ApiScope[]) : [];
  } catch {
    return [];
  }
};

export const publicApi =
  (handlers: Partial<Record<Method, { scope: ApiScope | null; handler: PublicHandler }>>) =>
  async (req: NextApiRequest, res: NextApiResponse): Promise<void> => {
    const started = Date.now();
    const path = (req.url ?? '').split('?')[0].slice(0, 300);
    let keyId: string | null = null;
    let message: string | null = null;
    const fail = (status: number, text: string): void => {
      message = text;
      res.status(status).json({ isSuccess: false, message: text });
    };

    try {
      res.setHeader('Cache-Control', 'no-store');
      const route = handlers[req.method as Method];
      if (!route) return fail(405, `Method ${req.method} is not allowed here.`);

      const raw = readKey(req);
      if (!raw || !/^demc_[A-Za-z0-9_-]{20,80}$/.test(raw)) {
        return fail(401, 'Send an AgenticSOC API key in the Authorization header (Bearer demc_...) or X-API-Key.');
      }
      const row = await prisma.apiKeys.findFirst({ where: { keyHash: hashKey(raw), deletedAt: null } });
      if (!row || !row.isActive) return fail(401, 'This API key is not valid or has been revoked.');
      keyId = row.id;
      if (row.expiresAt && row.expiresAt < new Date()) return fail(401, 'This API key has expired.');

      const key: IApiKeyContext = { id: row.id, name: row.name, scopes: parseScopes(row.scopes), customerId: row.customerId };
      if (route.scope && !key.scopes.includes(route.scope)) {
        return fail(403, `This API key does not have the "${route.scope}" scope.`);
      }

      const minute = Math.floor(Date.now() / 60_000);
      const counter = hits.get(row.id);
      const count = counter?.minute === minute ? counter.count + 1 : 1;
      hits.set(row.id, { minute, count });
      res.setHeader('X-RateLimit-Limit', RATE_LIMIT);
      res.setHeader('X-RateLimit-Remaining', Math.max(RATE_LIMIT - count, 0));
      if (count > RATE_LIMIT) {
        res.setHeader('Retry-After', 60 - (Math.floor(Date.now() / 1000) % 60));
        return fail(429, `Too many requests: at most ${RATE_LIMIT} a minute per key.`);
      }

      await route.handler(req, res, key);
    } catch (error) {
      if (error instanceof ApiError) return fail(error.status, error.message);
      console.error('[API v1]', path, error);
      fail(500, 'The request failed on the server.');
    } finally {
      const ip = ipOf(req);
      void prisma.apiRequestLogs
        .create({
          data: {
            apiKeyId: keyId,
            method: (req.method ?? '').slice(0, 10),
            path,
            statusCode: res.statusCode,
            ms: Date.now() - started,
            ipAddress: ip,
            message: message ? String(message).slice(0, 300) : null
          }
        })
        .catch(() => undefined);
      if (keyId) {
        void prisma.apiKeys
          .update({ where: { id: keyId }, data: { lastUsedAt: new Date(), lastUsedIp: ip, useCount: { increment: 1 } } })
          .catch(() => undefined);
      }
      // Keep 30 days of request logs.
      if (Math.random() < 0.02) {
        void prisma.apiRequestLogs
          .deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 30 * 86_400_000) } } })
          .catch(() => undefined);
      }
    }
  };

export const ok = (res: NextApiResponse, data: unknown, message = 'OK'): void =>
  res.status(200).json({ isSuccess: true, message, data });

// A key tied to a client may only ask for that client.
export const clientScope = (req: NextApiRequest, key: IApiKeyContext): string | null => {
  const asked = typeof req.query.customerId === 'string' && req.query.customerId ? req.query.customerId : null;
  if (key.customerId && asked && asked !== key.customerId) {
    throw new ApiError(403, 'This API key can only read its own client.');
  }
  return key.customerId ?? asked;
};

export const intParam = (value: unknown, fallback: number, min: number, max: number): number => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(Math.max(Math.floor(number), min), max) : fallback;
};

// https://host of the request, for links in API answers (not for internal hosts).
export const originOf = (req: NextApiRequest): string | null => {
  const host = req.headers['x-forwarded-host'] ?? req.headers.host;
  const value = Array.isArray(host) ? host[0] : host;
  if (!value || /^(web|localhost|127\.)/.test(value)) return null;
  return `https://${value.split(',')[0].trim()}`;
};
