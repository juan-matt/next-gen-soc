import { ISession } from '@/interfaces/core';
import { ICheckPermissionAPI } from '@/interfaces/core/api';
import { SESSION_STORAGE_KEY, jwtVerify } from '@/utils/auth';
import { DEMO_COOKIE, hasDemoAccess, isDemoMode } from '@/utils/demo';
import { MFA_SETUP_PAGE, mfaRequirement } from '@/utils/mfa-policy';
import { decrypt } from '@/utils/encryption';
import { getIpAddress, handleAuditLog } from '@/utils/proxy/audit-log';
import { PERMISSION_LIST_PAGE } from '@/utils/proxy/permission-list-page';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

export async function proxyPage(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const session = request.cookies.get(SESSION_STORAGE_KEY);

  let userSession: ISession | null = null;
  if (session) {
    try {
      userSession = jwtVerify(decrypt(session.value));
    } catch {
      userSession = null;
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

  // Demo container: signed-out users go back to the main AgenticSOC to log in, and
  // users without demo.view (in the main AgenticSOC) are sent back there too.
  if (isDemoMode() && (!userSession || !(await hasDemoAccess(userSession.id)))) {
    const response = NextResponse.redirect(new URL(userSession ? '/demc' : pathname + search, request.url));
    response.cookies.delete(DEMO_COOKIE);
    return response;
  }

  if (!userSession && pathname === '/auth') {
    return NextResponse.next();
  } else if (!userSession) {
    const continuePath = pathname + search;
    const authUrl = new URL('/auth', request.url);
    if (
      continuePath.startsWith('/') &&
      !continuePath.startsWith('//') &&
      !continuePath.startsWith('/auth') &&
      !continuePath.startsWith('/api')
    ) {
      authUrl.searchParams.set('continue', continuePath);
    }
    const response = NextResponse.redirect(authUrl);
    if (session) response.cookies.delete(SESSION_STORAGE_KEY);
    return response;
  } else if (userSession && pathname === '/auth') {
    return NextResponse.redirect(new URL('/demc', request.url));
  }

  // 2FA required by policy and the grace period is over: only the setup page.
  if (pathname !== MFA_SETUP_PAGE && userSession && (await mfaRequirement(userSession.id!)).overdue) {
    return NextResponse.redirect(new URL(MFA_SETUP_PAGE, request.url));
  }

  const requiredPermission = PERMISSION_LIST_PAGE.find(
    (permission): boolean => {
      const fullPath = '/demc/' + permission.path;
      return pathname === fullPath ? true : pathname.startsWith(fullPath + '/');
    }
  );
  if (requiredPermission) {
    try {
      const checkPermissionResponse: Response = await fetch(
        `${process.env.MAIN_API_URL}/api/auth/check-permission?name=${requiredPermission.permission}`,
        { headers: { Cookie: `${SESSION_STORAGE_KEY}=${session!.value}` } }
      );
      const { isSuccess }: ICheckPermissionAPI =
        await checkPermissionResponse.json();

      if (!isSuccess) {
        return NextResponse.redirect(
          new URL('/demc?error=authorization_forbidden', request.url)
        );
      }
    } catch {
      return NextResponse.redirect(new URL('/auth', request.url));
    }
  }

  return NextResponse.next();
}
