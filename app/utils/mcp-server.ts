import { CHAT_TOOLS, IChatTool, ToolError, toolsForUser } from '@/utils/ai-chat-tools';
import { ApiError } from '@/utils/api-handler';
import { auditEvent, IAuditMeta, metaOf, shortArgs } from '@/utils/audit-event';
import { isDemoMode } from '@/utils/demo';
import { decrypt, encrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextApiRequest, NextApiResponse } from 'next';
import 'server-only';

// AgenticSOC as a remote MCP server (Streamable HTTP, JSON responses) for Claude,
// ChatGPT and other AI clients. Read-only: it serves the same tools as the
// AgenticSOC AI Chat, limited by the signed-in user's permissions. Clients connect
// with OAuth 2.1 (dynamic client registration + PKCE); the user approves the
// connection on an AgenticSOC page while logged in (with 2FA, if on).
//
// Public URLs (rewritten in next.config.ts to /api/mcp-public/...):
//   /mcp                                     MCP endpoint
//   /.well-known/oauth-protected-resource    RFC 9728
//   /.well-known/oauth-authorization-server  RFC 8414
//   /oauth/register | authorize | token | revoke

export const MCP_USE_PERMISSION = 'mcp-server.view';
export const MCP_MANAGE_PERMISSION = 'mcp-server.manage';
export const MCP_SCOPE = 'demc.read';
const SETTINGS_ID = 'mcp-server';
const ACCESS_SECONDS = 60 * 60;
const REFRESH_DAYS = 30;
const CODE_SECONDS = 5 * 60;
const REQUEST_MINUTES = 10;
const MAX_RESULT_CHARS = 60_000;
const TOOL_TIMEOUT_MS = 80_000; // under Cloudflare's 100 s limit
export const SUPPORTED_PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

export class OAuthError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string
  ) {
    super(message);
  }
}

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
const token = (prefix: string): string => `${prefix}${randomBytes(32).toString('base64url')}`;
const sameHash = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// ===== URLs =====

export const origin = (): string => new URL(process.env.MAIN_URL ?? 'http://localhost:3000').origin;
export const mcpUrl = (): string => `${origin()}/mcp`;
export const resourceMetadataUrl = (): string => `${origin()}/.well-known/oauth-protected-resource/mcp`;

export const protectedResourceMetadata = () => ({
  resource: mcpUrl(),
  authorization_servers: [origin()],
  scopes_supported: [MCP_SCOPE],
  bearer_methods_supported: ['header'],
  resource_name: 'AgenticSOC',
  resource_documentation: `${origin()}/demc/admin/mcp-server`
});

export const authorizationServerMetadata = () => ({
  issuer: origin(),
  authorization_endpoint: `${origin()}/oauth/authorize`,
  token_endpoint: `${origin()}/oauth/token`,
  registration_endpoint: `${origin()}/oauth/register`,
  revocation_endpoint: `${origin()}/oauth/revoke`,
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
  revocation_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
  scopes_supported: [MCP_SCOPE]
});

// ===== Settings =====

export interface IMcpSettings {
  enabled: boolean;
  disabledTools: string[];
}

let settingsCache: { at: number; value: IMcpSettings } | null = null;

export const getMcpSettings = async (): Promise<IMcpSettings> => {
  if (settingsCache && Date.now() - settingsCache.at < 15_000) return settingsCache.value;
  const row = await prisma.integrationSettings.findUnique({ where: { id: SETTINGS_ID } });
  let stored: Partial<IMcpSettings> = {};
  try {
    stored = row ? (JSON.parse(row.config) as Partial<IMcpSettings>) : {};
  } catch {
    stored = {};
  }
  const value: IMcpSettings = {
    enabled: stored.enabled === true && !isDemoMode(),
    disabledTools: Array.isArray(stored.disabledTools) ? stored.disabledTools.filter((t) => typeof t === 'string') : []
  };
  settingsCache = { at: Date.now(), value };
  return value;
};

export const saveMcpSettings = async (input: Partial<IMcpSettings>, userId: string): Promise<IMcpSettings> => {
  if (isDemoMode()) throw new ApiError(400, 'The MCP server is not available in the demo environment.');
  const current = await getMcpSettings();
  const known = new Set(CHAT_TOOLS.map((t) => t.name));
  const next: IMcpSettings = {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : current.enabled,
    disabledTools: Array.isArray(input.disabledTools)
      ? [...new Set(input.disabledTools.filter((t) => typeof t === 'string' && known.has(t)))]
      : current.disabledTools
  };
  const data = { config: JSON.stringify(next), updatedById: userId };
  await prisma.integrationSettings.upsert({ where: { id: SETTINGS_ID }, create: { id: SETTINGS_ID, ...data }, update: data });
  settingsCache = null;
  return next;
};

// ===== Users =====

export const userPermissions = async (userId: string): Promise<string[] | null> => {
  const user = await prisma.users.findFirst({
    select: { isActive: true, userPermissions: { select: { permission: { select: { name: true } } }, where: { deletedAt: null } } },
    where: { id: userId, deletedAt: null }
  });
  if (!user?.isActive) return null;
  return user.userPermissions.map((p) => p.permission.name);
};

const canUse = async (userId: string): Promise<string[] | null> => {
  const permissions = await userPermissions(userId);
  return permissions?.includes(MCP_USE_PERMISSION) ? permissions : null;
};

export const mcpToolsFor = async (permissions: string[]): Promise<IChatTool[]> => {
  const { disabledTools } = await getMcpSettings();
  return (await toolsForUser(permissions)).filter((t) => !disabledTools.includes(t.name));
};

// ===== OAuth: clients =====

const registrations = new Map<string, { hour: number; count: number }>();
const LOOPBACK = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i;

const checkRedirectUri = (uri: unknown): string => {
  if (typeof uri !== 'string' || uri.length > 2000) throw new OAuthError(400, 'invalid_redirect_uri', 'redirect_uri is not valid.');
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    throw new OAuthError(400, 'invalid_redirect_uri', `redirect_uri is not a URL: ${uri.slice(0, 100)}`);
  }
  if (url.hash) throw new OAuthError(400, 'invalid_redirect_uri', 'redirect_uri must not have a fragment.');
  const ok = url.protocol === 'https:' || LOOPBACK.test(uri) || /^[a-z][a-z0-9+.-]*$/.test(url.protocol.slice(0, -1)) && !['http', 'javascript', 'data', 'file', 'vbscript'].includes(url.protocol.slice(0, -1));
  if (!ok) throw new OAuthError(400, 'invalid_redirect_uri', 'redirect_uri must use https (or http on localhost).');
  return uri;
};

export const registerClient = async (body: Record<string, unknown>, ip: string | null) => {
  const hour = Math.floor(Date.now() / 3_600_000);
  const key = ip ?? 'unknown';
  const hit = registrations.get(key);
  const count = hit && hit.hour === hour ? hit.count + 1 : 1;
  registrations.set(key, { hour, count });
  if (count > 30) throw new OAuthError(429, 'too_many_requests', 'Too many client registrations. Try again later.');
  if (!(await getMcpSettings()).enabled) throw new OAuthError(403, 'access_denied', 'The AgenticSOC MCP server is turned off.');

  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
  if (!uris.length || uris.length > 10) throw new OAuthError(400, 'invalid_redirect_uri', 'Give 1-10 redirect_uris.');
  const redirectUris = uris.map(checkRedirectUri);
  const method = typeof body.token_endpoint_auth_method === 'string' ? body.token_endpoint_auth_method : 'none';
  if (!['none', 'client_secret_post', 'client_secret_basic'].includes(method)) {
    throw new OAuthError(400, 'invalid_client_metadata', `token_endpoint_auth_method ${method} is not supported.`);
  }
  const name = (typeof body.client_name === 'string' && body.client_name.trim() ? body.client_name.trim() : 'MCP client').slice(0, 200);
  const clientId = `demc-mcp-${randomBytes(12).toString('hex')}`;
  const secret = method === 'none' ? null : token('demc_mcp_cs_');

  // Housekeeping: clients that never got a token in 7 days.
  const used = await prisma.mcpOauthTokens.findMany({ select: { clientId: true }, distinct: ['clientId'] });
  await prisma.mcpOauthClients.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - 7 * 86_400_000) }, id: { notIn: used.map((u) => u.clientId) } }
  });

  await prisma.mcpOauthClients.create({
    data: { id: clientId, name, redirectUris: JSON.stringify(redirectUris), secretHash: secret ? sha256(secret) : null }
  });
  await auditEvent({
    action: 'mcp.client.registered',
    path: '/oauth/register',
    method: 'POST',
    statusCode: 201,
    meta: { ip },
    detail: { clientId, client: name, redirectHosts: [...new Set(redirectUris.map((u) => new URL(u).host))], authMethod: method }
  });
  return {
    client_id: clientId,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: name,
    redirect_uris: redirectUris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: method,
    ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {})
  };
};

const getClient = async (clientId: unknown) => {
  if (typeof clientId !== 'string' || !clientId) return null;
  const row = await prisma.mcpOauthClients.findUnique({ where: { id: clientId } });
  if (!row) return null;
  let redirectUris: string[] = [];
  try {
    redirectUris = JSON.parse(row.redirectUris) as string[];
  } catch {
    redirectUris = [];
  }
  return { ...row, redirectUris };
};

// Loopback redirects may use any port (RFC 8252 7.3).
const redirectAllowed = (registered: string[], uri: string): boolean =>
  registered.some((r) => {
    if (r === uri) return true;
    if (!LOOPBACK.test(r) || !LOOPBACK.test(uri)) return false;
    const a = new URL(r);
    const b = new URL(uri);
    return a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
  });

// ===== OAuth: authorize (request -> consent page -> code) =====

interface IAuthRequest {
  clientId: string;
  redirectUri: string;
  challenge: string;
  state: string | null;
  scope: string;
  at: number;
}

export const withParams = (uri: string, params: Record<string, string | null | undefined>): string => {
  const url = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  return url.toString();
};

// Returns where to send the browser: the consent page, or back to the client with an error.
export const startAuthorize = async (query: Record<string, string | string[] | undefined>): Promise<string> => {
  const q = (k: string): string | null => (typeof query[k] === 'string' ? (query[k] as string) : null);
  const client = await getClient(q('client_id'));
  if (!client) throw new OAuthError(400, 'invalid_client', 'Unknown client_id. Remove the connector in your AI app and add it again.');
  const redirectUri = q('redirect_uri') ?? (client.redirectUris.length === 1 ? client.redirectUris[0] : null);
  if (!redirectUri || !redirectAllowed(client.redirectUris, redirectUri)) {
    throw new OAuthError(400, 'invalid_request', 'redirect_uri does not match the registered client.');
  }
  const state = q('state');
  const fail = (error: string, description: string): string =>
    withParams(redirectUri, { error, error_description: description, state, iss: origin() });
  if (q('response_type') !== 'code') return fail('unsupported_response_type', 'Only response_type=code is supported.');
  const challenge = q('code_challenge');
  if (!challenge || q('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) {
    return fail('invalid_request', 'PKCE with code_challenge_method=S256 is required.');
  }
  const resource = q('resource');
  if (resource && resource.replace(/\/$/, '') !== mcpUrl() && resource.replace(/\/$/, '') !== origin()) {
    return fail('invalid_target', `Unknown resource ${resource}.`);
  }
  if (!(await getMcpSettings()).enabled) return fail('access_denied', 'The AgenticSOC MCP server is turned off.');
  const request: IAuthRequest = { clientId: client.id, redirectUri, challenge, state, scope: MCP_SCOPE, at: Date.now() };
  return `${origin()}/demc/mcp-authorize?request=${encodeURIComponent(encrypt(JSON.stringify(request)))}`;
};

const readRequest = (raw: unknown): IAuthRequest => {
  try {
    const request = JSON.parse(decrypt(String(raw))) as IAuthRequest;
    if (!request.clientId || Date.now() - request.at > REQUEST_MINUTES * 60_000) throw new Error('expired');
    return request;
  } catch {
    throw new ApiError(400, 'This connection request expired. Start the connection again in your AI app.');
  }
};

export const describeRequest = async (raw: unknown, userId: string) => {
  const request = readRequest(raw);
  const client = await getClient(request.clientId);
  if (!client) throw new ApiError(400, 'The AI app that asked is no longer registered. Start again in the app.');
  const permissions = (await userPermissions(userId)) ?? [];
  const tools = await mcpToolsFor(permissions);
  return {
    clientName: client.name,
    redirectHost: new URL(request.redirectUri).host,
    enabled: (await getMcpSettings()).enabled,
    allowed: permissions.includes(MCP_USE_PERMISSION),
    tools: tools.map((t) => ({ name: t.name, label: t.label }))
  };
};

export const decideRequest = async (raw: unknown, userId: string, approve: boolean, meta?: IAuditMeta): Promise<string> => {
  const request = readRequest(raw);
  if (!approve) {
    const declined = await getClient(request.clientId);
    await auditEvent({
      action: 'mcp.access.declined',
      userId,
      meta,
      path: '/api/mcp-admin/approve',
      method: 'POST',
      detail: { clientId: request.clientId, client: declined?.name ?? null, redirectHost: hostOf(request.redirectUri) }
    });
  }
  if (!approve) return withParams(request.redirectUri, { error: 'access_denied', error_description: 'The user declined.', state: request.state, iss: origin() });
  if (!(await getMcpSettings()).enabled) throw new ApiError(400, 'The AgenticSOC MCP server is turned off.');
  if (!(await canUse(userId))) throw new ApiError(403, `You need the ${MCP_USE_PERMISSION} permission to connect an AI app.`);
  const client = await getClient(request.clientId);
  if (!client || !redirectAllowed(client.redirectUris, request.redirectUri)) throw new ApiError(400, 'The AI app is no longer registered.');
  const code = token('demc_mcp_code_');
  await prisma.mcpOauthCodes.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.mcpOauthCodes.create({
    data: {
      codeHash: sha256(code),
      clientId: client.id,
      userId,
      redirectUri: request.redirectUri,
      challenge: request.challenge,
      scope: request.scope,
      expiresAt: new Date(Date.now() + CODE_SECONDS * 1000)
    }
  });
  await auditEvent({
    action: 'mcp.access.approved',
    userId,
    meta,
    path: '/api/mcp-admin/approve',
    method: 'POST',
    statusCode: 200,
    detail: { clientId: client.id, client: client.name, scope: request.scope, redirectHost: hostOf(request.redirectUri) }
  });
  return withParams(request.redirectUri, { code, state: request.state, iss: origin() });
};

// ===== OAuth: token, revoke =====

const hostOf = (uri: string): string | null => {
  try {
    return new URL(uri).host;
  } catch {
    return null;
  }
};

const clientCredentials = (req: NextApiRequest, body: Record<string, unknown>): { id: string | null; secret: string | null } => {
  const auth = req.headers.authorization;
  if (auth?.startsWith('Basic ')) {
    const [id, secret] = Buffer.from(auth.slice(6), 'base64').toString('utf8').split(':');
    return { id: decodeURIComponent(id ?? ''), secret: decodeURIComponent(secret ?? '') };
  }
  return {
    id: typeof body.client_id === 'string' ? body.client_id : null,
    secret: typeof body.client_secret === 'string' ? body.client_secret : null
  };
};

const authenticateClient = async (req: NextApiRequest, body: Record<string, unknown>) => {
  const creds = clientCredentials(req, body);
  const client = await getClient(creds.id);
  if (!client) throw new OAuthError(401, 'invalid_client', 'Unknown client.');
  if (client.secretHash && (!creds.secret || !sameHash(sha256(creds.secret), client.secretHash))) {
    throw new OAuthError(401, 'invalid_client', 'Client authentication failed.');
  }
  return client;
};

const issueTokens = async (clientId: string, userId: string, scope: string, grantId?: string, meta?: IAuditMeta, clientName?: string) => {
  const access = token('demc_mcp_at_');
  const refresh = token('demc_mcp_rt_');
  const row = await prisma.mcpOauthTokens.create({
    data: {
      grantId: grantId ?? 'pending',
      clientId,
      userId,
      scope,
      accessHash: sha256(access),
      accessExpiresAt: new Date(Date.now() + ACCESS_SECONDS * 1000),
      refreshHash: sha256(refresh),
      refreshExpiresAt: new Date(Date.now() + REFRESH_DAYS * 86_400_000)
    }
  });
  if (!grantId) await prisma.mcpOauthTokens.update({ where: { id: row.id }, data: { grantId: row.id } });
  await auditEvent({
    action: grantId ? 'mcp.token.refreshed' : 'mcp.token.issued',
    userId,
    meta,
    path: '/oauth/token',
    method: 'POST',
    statusCode: 200,
    detail: { clientId, client: clientName ?? null, grantId: grantId ?? row.id, scope }
  });
  await prisma.mcpOauthClients.update({ where: { id: clientId }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_SECONDS, refresh_token: refresh, scope };
};

export const exchangeToken = async (req: NextApiRequest) => {
  const meta = metaOf(req);
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  try {
    return await exchangeTokenInner(req, body, meta);
  } catch (error) {
    if (error instanceof OAuthError) {
      await auditEvent({
        action: 'mcp.token.refused',
        meta,
        path: '/oauth/token',
        method: 'POST',
        statusCode: error.status,
        detail: { grantType: typeof body.grant_type === 'string' ? body.grant_type.slice(0, 40) : null, clientId: clientCredentials(req, body).id?.slice(0, 64) ?? null, error: error.code, reason: error.message }
      });
    }
    throw error;
  }
};

const exchangeTokenInner = async (req: NextApiRequest, body: Record<string, unknown>, meta: IAuditMeta) => {
  const client = await authenticateClient(req, body);
  if (!(await getMcpSettings()).enabled) throw new OAuthError(400, 'access_denied', 'The AgenticSOC MCP server is turned off.');

  if (body.grant_type === 'authorization_code') {
    const code = typeof body.code === 'string' ? body.code : '';
    const row = code ? await prisma.mcpOauthCodes.findUnique({ where: { codeHash: sha256(code) } }) : null;
    if (row) await prisma.mcpOauthCodes.delete({ where: { codeHash: row.codeHash } }).catch(() => undefined); // one use
    if (!row || row.expiresAt < new Date() || row.clientId !== client.id) {
      throw new OAuthError(400, 'invalid_grant', 'The authorization code is not valid or expired.');
    }
    if (typeof body.redirect_uri === 'string' && body.redirect_uri !== row.redirectUri) {
      throw new OAuthError(400, 'invalid_grant', 'redirect_uri does not match.');
    }
    const verifier = typeof body.code_verifier === 'string' ? body.code_verifier : '';
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    if (!verifier || !sameHash(challenge, row.challenge)) throw new OAuthError(400, 'invalid_grant', 'PKCE verification failed.');
    if (!(await canUse(row.userId))) throw new OAuthError(400, 'invalid_grant', 'The user can no longer use the MCP server.');
    return issueTokens(client.id, row.userId, row.scope, undefined, meta, client.name);
  }

  if (body.grant_type === 'refresh_token') {
    const refresh = typeof body.refresh_token === 'string' ? body.refresh_token : '';
    const row = refresh ? await prisma.mcpOauthTokens.findUnique({ where: { refreshHash: sha256(refresh) } }) : null;
    if (!row || row.clientId !== client.id) throw new OAuthError(400, 'invalid_grant', 'The refresh token is not valid.');
    if (row.revokedAt) {
      // A used (rotated) refresh token came back: treat the connection as stolen.
      await prisma.mcpOauthTokens.updateMany({ where: { grantId: row.grantId, revokedAt: null }, data: { revokedAt: new Date() } });
      await auditEvent({
        action: 'mcp.token.reuse_detected',
        userId: row.userId,
        meta,
        path: '/oauth/token',
        method: 'POST',
        statusCode: 400,
        detail: { clientId: client.id, client: client.name, grantId: row.grantId, result: 'connection revoked (possible stolen refresh token)' }
      });
      throw new OAuthError(400, 'invalid_grant', 'The refresh token was already used. Connect again.');
    }
    if (!row.refreshExpiresAt || row.refreshExpiresAt < new Date()) throw new OAuthError(400, 'invalid_grant', 'The refresh token expired. Connect again.');
    if (!(await canUse(row.userId))) throw new OAuthError(400, 'invalid_grant', 'The user can no longer use the MCP server.');
    await prisma.mcpOauthTokens.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    return issueTokens(client.id, row.userId, row.scope, row.grantId, meta, client.name);
  }

  throw new OAuthError(400, 'unsupported_grant_type', 'Use authorization_code or refresh_token.');
};

export const revokeToken = async (req: NextApiRequest): Promise<void> => {
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const value = typeof body.token === 'string' ? body.token : '';
  if (!value) return;
  const hash = sha256(value);
  const row = await prisma.mcpOauthTokens.findFirst({ where: { OR: [{ accessHash: hash }, { refreshHash: hash }] } });
  if (row) {
    await prisma.mcpOauthTokens.updateMany({ where: { grantId: row.grantId, revokedAt: null }, data: { revokedAt: new Date() } });
    await auditEvent({
      action: 'mcp.token.revoked',
      userId: row.userId,
      meta: metaOf(req),
      path: '/oauth/revoke',
      method: 'POST',
      statusCode: 200,
      detail: { clientId: row.clientId, grantId: row.grantId, by: 'AI app' }
    });
  }
};

export const revokeGrant = async (grantId: string, userId: string, isManager: boolean, meta?: IAuditMeta): Promise<void> => {
  const row = await prisma.mcpOauthTokens.findFirst({ where: { grantId } });
  if (!row) throw new ApiError(404, 'Connection not found.');
  if (row.userId !== userId && !isManager) throw new ApiError(403, 'You can only disconnect your own connections.');
  await prisma.mcpOauthTokens.updateMany({ where: { grantId, revokedAt: null }, data: { revokedAt: new Date() } });
  await auditEvent({
    action: 'mcp.connection.revoked',
    userId,
    meta,
    path: `/api/mcp-admin/connection/${grantId}`,
    method: 'DELETE',
    statusCode: 200,
    detail: { grantId, clientId: row.clientId, ownerUserId: row.userId, byAdmin: row.userId !== userId }
  });
};

// ===== Bearer check for /mcp =====

export interface IMcpCaller {
  userId: string;
  grantId: string;
  clientName: string;
  permissions: string[];
  meta: IAuditMeta;
}

export const authenticateBearer = async (req: NextApiRequest): Promise<IMcpCaller | null> => {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) return null;
  const value = auth.slice(7).trim();
  if (!value.startsWith('demc_mcp_at_')) return null;
  const row = await prisma.mcpOauthTokens.findUnique({ where: { accessHash: sha256(value) } });
  if (!row || row.revokedAt || row.accessExpiresAt < new Date()) return null;
  const permissions = await canUse(row.userId);
  if (!permissions) return null;
  const client = await prisma.mcpOauthClients.findUnique({ select: { name: true }, where: { id: row.clientId } });
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
    await prisma.mcpOauthTokens.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
  }
  return { userId: row.userId, grantId: row.grantId, clientName: client?.name ?? 'MCP client', permissions, meta: metaOf(req) };
};

export const sendUnauthorized = (res: NextApiResponse, description = 'Connect AgenticSOC with OAuth first.'): void => {
  res.setHeader(
    'WWW-Authenticate',
    `Bearer resource_metadata="${resourceMetadataUrl()}", scope="${MCP_SCOPE}", error="invalid_token", error_description="${description}"`
  );
  res.status(401).json({ error: 'invalid_token', error_description: description });
};

// ===== JSON-RPC (MCP) =====

interface IRpc {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const SERVER_INSTRUCTIONS = [
  'AgenticSOC is the SOC Engineering platform of the SOC team: clients, log sources and ingestion SLA, detection use cases and rules, MITRE ATT&CK coverage, threat intel articles, threat hunts, threat feeds, security news, Google SecOps cases/alerts and Jira tickets.',
  'Every tool is read-only. The data is confidential client data: do not repeat it outside the conversation with this user.',
  'Indicator lookups never query AbuseIPDB (API quota) or MISP; tell the analyst to check AbuseIPDB by hand in AgenticSOC (Other > IOC Check) when needed.',
  'Use list_clients first when you need a client name or code. Cite AgenticSOC record ids and links when you use them.'
].join(' ');

const toolSchema = (tool: IChatTool) => ({
  name: tool.name,
  title: tool.label,
  description: tool.description,
  inputSchema: {
    type: 'object',
    properties: Object.fromEntries(Object.entries(tool.params).map(([k, p]) => [k, { type: p.type, description: p.description }])),
    required: Object.entries(tool.params)
      .filter(([, p]) => p.required)
      .map(([k]) => k),
    additionalProperties: false
  },
  annotations: { title: tool.label, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
});

const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
  Promise.race([promise, new Promise<T>((_, reject) => setTimeout(() => reject(new ToolError(`The tool took longer than ${ms / 1000} s.`)), ms))]);

const callTool = async (caller: IMcpCaller, params: Record<string, unknown>) => {
  const name = typeof params.name === 'string' ? params.name : '';
  const args = params.arguments && typeof params.arguments === 'object' ? (params.arguments as Record<string, unknown>) : {};
  const tool = (await mcpToolsFor(caller.permissions)).find((t) => t.name === name);
  if (!tool) return { rpcError: { code: -32602, message: `Unknown or not allowed tool: ${name}` } };
  const started = Date.now();
  let ok = true;
  let error: string | null = null;
  let text: string;
  try {
    const result = await withTimeout(tool.run(args), TOOL_TIMEOUT_MS);
    text = JSON.stringify(result, null, 1);
    if (text.length > MAX_RESULT_CHARS) text = `${text.slice(0, MAX_RESULT_CHARS)}\n... (cut: the result was longer than ${MAX_RESULT_CHARS} characters; narrow the search)`;
  } catch (e) {
    ok = false;
    error = e instanceof Error ? e.message : 'Tool failed.';
    text = e instanceof ToolError ? error : `The tool failed: ${error}`;
  }
  await prisma.mcpToolCalls
    .create({
      data: {
        grantId: caller.grantId,
        userId: caller.userId,
        clientName: caller.clientName.slice(0, 200),
        tool: name,
        ok,
        ms: Date.now() - started,
        error: error?.slice(0, 2000) ?? null,
        ipAddress: caller.meta.ip?.slice(0, 64) ?? null,
        args: shortArgs(args)
      }
    })
    .catch(() => undefined);
  return { result: { content: [{ type: 'text', text }], isError: !ok } };
};

const handleOne = async (caller: IMcpCaller, msg: IRpc): Promise<object | null> => {
  const isRequest = msg.id !== undefined && msg.id !== null;
  const reply = (result: unknown) => ({ jsonrpc: '2.0', id: msg.id, result });
  const error = (code: number, message: string) => ({ jsonrpc: '2.0', id: msg.id ?? null, error: { code, message } });
  if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return isRequest ? error(-32600, 'Invalid request.') : null;
  if (!isRequest) return null; // notifications (initialized, cancelled...): nothing to answer
  const params = msg.params ?? {};
  switch (msg.method) {
    case 'initialize': {
      const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
      return reply({
        protocolVersion: SUPPORTED_PROTOCOLS.includes(asked) ? asked : SUPPORTED_PROTOCOLS[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'demc', title: 'AgenticSOC', version: '1.0.0' },
        instructions: SERVER_INSTRUCTIONS
      });
    }
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: (await mcpToolsFor(caller.permissions)).map(toolSchema) });
    case 'tools/call': {
      const out = await callTool(caller, params);
      return 'rpcError' in out ? error(out.rpcError!.code, out.rpcError!.message) : reply(out.result);
    }
    case 'resources/list':
      return reply({ resources: [] });
    case 'resources/templates/list':
      return reply({ resourceTemplates: [] });
    case 'prompts/list':
      return reply({ prompts: [] });
    default:
      return error(-32601, `Method not found: ${msg.method}`);
  }
};

// One audit event per POST /mcp: which JSON-RPC methods and tools were asked.
export const auditRpc = async (caller: IMcpCaller, body: unknown, status: number): Promise<void> => {
  const msgs = (Array.isArray(body) ? body : [body]).filter((m): m is IRpc => !!m && typeof m === 'object').slice(0, 20);
  const methods = msgs.map((m) => (typeof m.method === 'string' ? m.method.slice(0, 60) : '?'));
  if (methods.every((m) => m.startsWith('notifications/'))) return; // no-op messages
  const tools = msgs
    .filter((m) => m.method === 'tools/call' && typeof m.params?.name === 'string')
    .map((m) => String(m.params!.name).slice(0, 100));
  await auditEvent({
    action: 'mcp.request',
    userId: caller.userId,
    meta: caller.meta,
    path: '/mcp',
    method: 'POST',
    statusCode: status,
    detail: { client: caller.clientName, grantId: caller.grantId, methods, ...(tools.length ? { tools } : {}) }
  });
};

export const handleRpc = async (caller: IMcpCaller, body: unknown): Promise<{ status: number; payload: unknown }> => {
  if (Array.isArray(body)) {
    const replies = (await Promise.all(body.map((m) => handleOne(caller, (m ?? {}) as IRpc)))).filter(Boolean);
    return replies.length ? { status: 200, payload: replies } : { status: 202, payload: null };
  }
  if (!body || typeof body !== 'object') {
    return { status: 400, payload: { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error.' } } };
  }
  const reply = await handleOne(caller, body as IRpc);
  return reply ? { status: 200, payload: reply } : { status: 202, payload: null };
};

// ===== Admin view =====

export const mcpOverview = async (userId: string, isManager: boolean) => {
  const settings = await getMcpSettings();
  const permissions = (await userPermissions(userId)) ?? [];
  const mine = new Set((await toolsForUser(permissions)).map((t) => t.name));
  const live = await prisma.mcpOauthTokens.findMany({
    where: { revokedAt: null, refreshExpiresAt: { gt: new Date() }, ...(isManager ? {} : { userId }) },
    orderBy: { createdAt: 'desc' },
    take: 500
  });
  const grants = new Map<string, (typeof live)[number]>();
  for (const row of live) if (!grants.has(row.grantId)) grants.set(row.grantId, row);
  const firstSeen = await prisma.mcpOauthTokens.groupBy({
    by: ['grantId'],
    _min: { createdAt: true },
    _max: { lastUsedAt: true },
    where: { grantId: { in: [...grants.keys()] } }
  });
  const clients = await prisma.mcpOauthClients.findMany({ select: { id: true, name: true }, where: { id: { in: [...new Set(live.map((r) => r.clientId))] } } });
  const users = await prisma.users.findMany({ select: { id: true, name: true, email: true }, where: { id: { in: [...new Set(live.map((r) => r.userId))] } } });
  const calls = await prisma.mcpToolCalls.findMany({
    where: { ...(isManager ? {} : { userId }), createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } },
    orderBy: { createdAt: 'desc' },
    take: 100
  });
  // Audit trail of the MCP server (managers: everyone's; others: their own).
  const events = await prisma.auditLogs.findMany({
    select: { id: true, action: true, userId: true, ipAddress: true, userAgent: true, statusCode: true, detail: true, createdAt: true },
    where: { action: { startsWith: 'mcp.' }, ...(isManager ? {} : { userId }), createdAt: { gte: new Date(Date.now() - 90 * 86_400_000) } },
    orderBy: { createdAt: 'desc' },
    take: 300
  });
  const callUsers = await prisma.users.findMany({
    select: { id: true, name: true, email: true },
    where: { id: { in: [...new Set([...calls.map((c) => c.userId), ...events.map((e) => e.userId).filter((x): x is string => !!x)])] } }
  });
  const nameOf = (id: string, list: { id: string; name: string | null; email: string }[]): string => {
    const u = list.find((x) => x.id === id);
    return u ? u.name ?? u.email : id;
  };
  await prisma.mcpToolCalls.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 90 * 86_400_000) } } }).catch(() => undefined);
  return {
    enabled: settings.enabled,
    demo: isDemoMode(),
    url: mcpUrl(),
    canManage: isManager,
    canUse: permissions.includes(MCP_USE_PERMISSION),
    tools: CHAT_TOOLS.map((t) => ({
      name: t.name,
      label: t.label,
      description: t.description,
      permissions: t.permissions,
      disabled: settings.disabledTools.includes(t.name),
      youCanUse: mine.has(t.name)
    })),
    connections: [...grants.values()].map((row) => {
      const stats = firstSeen.find((f) => f.grantId === row.grantId);
      return {
        grantId: row.grantId,
        client: clients.find((c) => c.id === row.clientId)?.name ?? 'MCP client',
        user: nameOf(row.userId, users),
        mine: row.userId === userId,
        connectedAt: stats?._min.createdAt ?? row.createdAt,
        lastUsedAt: stats?._max.lastUsedAt ?? row.lastUsedAt
      };
    }),
    calls: calls.map((c) => ({
      id: c.id,
      at: c.createdAt,
      user: nameOf(c.userId, callUsers),
      client: c.clientName,
      tool: c.tool,
      ok: c.ok,
      ms: c.ms,
      error: c.error,
      ip: c.ipAddress,
      args: c.args
    })),
    events: events.map((e) => {
      let detail: Record<string, unknown> | null = null;
      try {
        detail = e.detail ? (JSON.parse(e.detail) as Record<string, unknown>) : null;
      } catch {
        detail = null;
      }
      return {
        id: e.id,
        at: e.createdAt,
        action: e.action,
        user: e.userId ? nameOf(e.userId, callUsers) : null,
        ip: e.ipAddress,
        userAgent: e.userAgent,
        status: e.statusCode,
        detail
      };
    })
  };
};
