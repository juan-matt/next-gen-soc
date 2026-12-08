import { ISession } from '@/interfaces/core';
import prisma from '@/utils/prisma';
import type { NextRequest } from 'next/server';

const isExcludeAuditLog = (path: string): boolean =>
  [
    '/api/menu',
    '/api/server-time',
    '/api/auth/verify',
    '/api/auth/check-permission'
  ].some(
    (excludedPath: string): boolean =>
      path === excludedPath || path.startsWith(excludedPath + '/')
  );

export const handleAuditLog = (params: {
  session?: ISession | null;
  method: string;
  path: string;
  statusCode?: number | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}): void => {
  if (isExcludeAuditLog(params.path)) return;

  prisma.auditLogs
    .create({
      data: {
        userId: params.session?.id ?? null,
        method: params.method,
        path: params.path,
        statusCode: params.statusCode ?? null,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null
      }
    })
    .catch((error: Error): void => {
      console.error('[AUDIT LOG]', error.message);
    });
};

export const getIpAddress = (request: NextRequest): string | null => {
  const forwardedFor: string | null = request.headers.get('x-forwarded-for');
  if (forwardedFor) return forwardedFor.split(',')[0].trim();
  return request.headers.get('x-real-ip');
};
