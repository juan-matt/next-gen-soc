import { proxyAPI } from '@/utils/proxy/proxy-api';
import { proxyPage } from '@/utils/proxy/proxy-page';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  // MCP server and OAuth endpoints for AI clients: rewritten to /api/mcp-public
  // (next.config.ts), which checks the bearer token / PKCE itself.
  if (pathname === '/mcp' || pathname.startsWith('/oauth/') || pathname.startsWith('/.well-known/')) {
    return NextResponse.next();
  }
  return pathname.startsWith('/api/') ? proxyAPI(request) : proxyPage(request);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|aisoc.svg|demc.png|microsoft.png|particles/).*)'
  ]
};
