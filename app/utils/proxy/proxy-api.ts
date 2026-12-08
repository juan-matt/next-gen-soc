import { ETemplateError } from '@/enums/template-error-enum';
import { ISession } from '@/interfaces/core';
import { jwtVerify } from '@/utils/auth';
import { DEMO_COOKIE, hasDemoAccess, isDemoMode } from '@/utils/demo';
import { MFA_ALLOWED_API, mfaRequirement } from '@/utils/mfa-policy';
import prisma from '@/utils/prisma';
import { getIpAddress, handleAuditLog } from '@/utils/proxy/audit-log';
import {
  PERMISSION_LIST_API,
  PUBLIC_LIST_API
} from '@/utils/proxy/permission-list-api';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

export async function proxyAPI(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  if (
    PUBLIC_LIST_API.some((path: string): boolean => pathname.startsWith(path))
  ) {
    handleAuditLog({
      method: request.method,
      path: pathname,
      statusCode: 200,
      ipAddress: getIpAddress(request),
      userAgent: request.headers.get('user-agent')
    });
    return NextResponse.next();
  }

  const authorization = request.headers.get('authorization');
  let userSession: ISession | null = null;
  if (!authorization) {
    handleAuditLog({
      method: request.method,
      path: pathname,
      statusCode: 401,
      ipAddress: getIpAddress(request),
      userAgent: request.headers.get('user-agent')
    });
    return NextResponse.json(
      { isSuccess: false, message: ETemplateError.err401 },
      { status: 401 }
    );
  }
  try {
    userSession = jwtVerify(authorization);
  } catch {
    handleAuditLog({
      method: request.method,
      path: pathname,
      statusCode: 401,
      ipAddress: getIpAddress(request),
      userAgent: request.headers.get('user-agent')
    });
    return NextResponse.json(
      { isSuccess: false, message: ETemplateError.err401 },
      { status: 401 }
    );
  }

  // Demo container: only users with demo.view in the main AgenticSOC.
  if (isDemoMode() && !(await hasDemoAccess(userSession.id))) {
    const response = NextResponse.json({ isSuccess: false, message: ETemplateError.err403 }, { status: 403 });
    response.cookies.delete(DEMO_COOKIE);
    return response;
  }

  // 2FA required by policy and the grace period is over: only the setup is allowed.
  if (
    !MFA_ALLOWED_API.some((path) => pathname === path || pathname.startsWith(path + '/')) &&
    (await mfaRequirement(userSession.id!)).overdue
  ) {
    return NextResponse.json(
      { isSuccess: false, message: 'Your organisation requires two-factor authentication. Set it up in Account > Security first.' },
      { status: 403 }
    );
  }

  const requiredPermission = PERMISSION_LIST_API.find((permission): boolean => {
    if (permission.method !== request.method) return false;
    if (pathname === permission.pathPrefix) return true;
    return pathname.startsWith(permission.pathPrefix + '/');
  });
  if (requiredPermission) {
    const user = await prisma.users.findUnique({
      select: {
        userPermissions: {
          select: {
            permission: {
              select: {
                name: true
              }
            }
          },
          where: {
            permission: { name: requiredPermission.permission },
            deletedAt: null
          }
        }
      },
      where: {
        id: userSession.id,
        deletedAt: null
      }
    });
    if ((user?.userPermissions ?? []).length !== 1) {
      handleAuditLog({
        session: userSession,
        method: request.method,
        path: pathname,
        statusCode: 403,
        ipAddress: getIpAddress(request),
        userAgent: request.headers.get('user-agent')
      });
      return NextResponse.json(
        { isSuccess: false, message: ETemplateError.err403 },
        { status: 403 }
      );
    }
  }

  handleAuditLog({
    session: userSession,
    method: request.method,
    path: pathname,
    statusCode: 200,
    ipAddress: getIpAddress(request),
    userAgent: request.headers.get('user-agent')
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-user-id', userSession.id);
  requestHeaders.set('x-user-name', userSession.name);
  requestHeaders.set('x-user-email', userSession.email);
  return NextResponse.next({ request: { headers: requestHeaders } });
}
