import { readJsonRpc } from '@/utils/ai';
import { decrypt, encrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import { createHash, randomBytes } from 'node:crypto';
import 'server-only';

// detections.ai (Admin > Integrations): its MCP server uses OAuth 2.1 with
// dynamic client registration and PKCE. An admin connects once; AgenticSOC keeps
// the tokens encrypted and refreshes them. Used read-only: search detections
// and read their rule text (rule drafts use one as the baseline).

const BASE = 'https://mcp.detections.ai';
const MCP_URL = `${BASE}/mcp`;
const SCOPE = 'openid profile email offline_access';
const SETTINGS_ID = 'detections-ai';
const TIMEOUT_MS = 30_000;

export class DetectionsAiError extends Error {}

interface IStored {
  clientId?: string;
  redirectUri?: string;
  accessToken?: string; // encrypted
  refreshToken?: string; // encrypted
  expiresAt?: number;
  connectedAt?: string;
  connectedBy?: string;
  lastError?: string | null;
  pending?: { state: string; verifier: string; at: number; userName: string }; // verifier encrypted
}

const read = async (): Promise<IStored> => {
  const row = await prisma.integrationSettings.findUnique({ where: { id: SETTINGS_ID } });
  try {
    return row ? (JSON.parse(row.config) as IStored) : {};
  } catch {
    return {};
  }
};
const write = async (config: IStored, userId: string | null = null): Promise<void> => {
  const data = { config: JSON.stringify(config), ...(userId ? { updatedById: userId } : {}) };
  await prisma.integrationSettings.upsert({ where: { id: SETTINGS_ID }, create: { id: SETTINGS_ID, ...data }, update: data });
};
const dec = (value?: string): string => {
  if (!value) return '';
  try {
    return decrypt(value);
  } catch {
    return '';
  }
};

const redirectUri = (): string => `${(process.env.MAIN_URL ?? '').replace(/\/+$/, '')}/api/integration/detections-ai/callback`;
const b64url = (buffer: Buffer): string => buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const postForm = async (path: string, form: Record<string, string>): Promise<Record<string, unknown>> => {
  const response = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(form).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store'
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new DetectionsAiError(`detections.ai ${path} failed (${response.status}): ${String(body.error_description ?? body.error ?? 'no details')}`);
  }
  return body;
};

// ===== Connect (OAuth) =====

// Registers AgenticSOC as an OAuth client (once per redirect URL) and returns the
// detections.ai sign-in URL for the admin's browser.
export const startConnect = async (userName: string): Promise<string> => {
  if (!process.env.MAIN_URL) throw new DetectionsAiError('MAIN_URL is not set on the server.');
  const stored = await read();
  let clientId = stored.clientId;
  if (!clientId || stored.redirectUri !== redirectUri()) {
    const response = await fetch(`${BASE}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        client_name: 'AgenticSOC',
        redirect_uris: [redirectUri()],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
        scope: SCOPE
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    const body = (await response.json().catch(() => ({}))) as { client_id?: string; error_description?: string };
    if (!response.ok || !body.client_id) throw new DetectionsAiError(`detections.ai client registration failed (${response.status}): ${body.error_description ?? 'no details'}`);
    clientId = body.client_id;
  }
  const verifier = b64url(randomBytes(48));
  const state = b64url(randomBytes(24));
  await write({ ...stored, clientId, redirectUri: redirectUri(), pending: { state, verifier: encrypt(verifier), at: Date.now(), userName } });
  const url = new URL(`${BASE}/authorize`);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri(),
    scope: SCOPE,
    state,
    code_challenge: b64url(createHash('sha256').update(verifier).digest()),
    code_challenge_method: 'S256',
    resource: MCP_URL
  }).toString();
  return url.toString();
};

const saveTokens = async (stored: IStored, body: Record<string, unknown>, extra: Partial<IStored> = {}): Promise<string> => {
  const access = String(body.access_token ?? '');
  if (!access) throw new DetectionsAiError('detections.ai returned no access token.');
  const refresh = typeof body.refresh_token === 'string' ? body.refresh_token : dec(stored.refreshToken);
  const expiresIn = Number(body.expires_in) > 0 ? Number(body.expires_in) : 3600;
  await write({ ...stored, ...extra, accessToken: encrypt(access), refreshToken: refresh ? encrypt(refresh) : undefined, expiresAt: Date.now() + expiresIn * 1000, lastError: null });
  return access;
};

// The browser comes back here from detections.ai with the code.
export const finishConnect = async (code: string, state: string): Promise<void> => {
  const stored = await read();
  const pending = stored.pending;
  if (!pending || pending.state !== state || Date.now() - pending.at > 15 * 60_000 || !stored.clientId) {
    throw new DetectionsAiError('The sign-in link expired or did not start here. Press Connect again.');
  }
  const body = await postForm('/token', {
    grant_type: 'authorization_code',
    code,
    redirect_uri: stored.redirectUri ?? redirectUri(),
    client_id: stored.clientId,
    code_verifier: dec(pending.verifier),
    resource: MCP_URL
  });
  await saveTokens({ ...stored, pending: undefined }, body, { connectedAt: new Date().toISOString(), connectedBy: pending.userName });
};

export const disconnect = async (userId: string | null): Promise<void> => {
  const stored = await read();
  const token = dec(stored.refreshToken) || dec(stored.accessToken);
  if (token && stored.clientId) await postForm('/revoke', { token, client_id: stored.clientId }).catch(() => undefined);
  await write({ clientId: stored.clientId, redirectUri: stored.redirectUri }, userId);
};

let refreshing: Promise<string> | null = null;
const accessToken = async (force = false): Promise<string> => {
  const stored = await read();
  const access = dec(stored.accessToken);
  if (!access && !stored.refreshToken) throw new DetectionsAiError('detections.ai is not connected (Admin > Integrations).');
  if (!force && access && (stored.expiresAt ?? 0) - 60_000 > Date.now()) return access;
  if (!refreshing) {
    refreshing = (async () => {
      const refresh = dec(stored.refreshToken);
      if (!refresh || !stored.clientId) throw new DetectionsAiError('The detections.ai session expired. Connect again in Admin > Integrations.');
      try {
        return await saveTokens(stored, await postForm('/token', { grant_type: 'refresh_token', refresh_token: refresh, client_id: stored.clientId, resource: MCP_URL }));
      } catch (error) {
        await write({ ...stored, lastError: error instanceof Error ? error.message : 'refresh failed' });
        throw new DetectionsAiError('The detections.ai session expired. Connect again in Admin > Integrations.');
      }
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
};

export const detectionsAiStatus = async () => {
  const stored = await read();
  return {
    connected: !!(stored.accessToken || stored.refreshToken),
    connectedAt: stored.connectedAt ?? null,
    connectedBy: stored.connectedBy ?? null,
    lastError: stored.lastError ?? null
  };
};
export const detectionsAiConnected = async (): Promise<boolean> => (await detectionsAiStatus()).connected;

// ===== MCP calls (read-only tools only) =====

const READ_TOOLS = ['search_detections', 'get_detections', 'list_workspaces', 'find_related_detections'] as const;
type ReadTool = (typeof READ_TOOLS)[number];

// "<untrusted_data>x</untrusted_data>" -> "x", in every string of the result.
const unwrap = (value: unknown): unknown =>
  typeof value === 'string'
    ? value.replace(/<\/?untrusted_data>/g, '')
    : Array.isArray(value)
      ? value.map(unwrap)
      : value && typeof value === 'object'
        ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, unwrap(v)]))
        : value;

const callOnce = async (token: string, tool: ReadTool, args: Record<string, unknown>): Promise<{ status: number; result?: unknown }> => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${token}` };
  const post = (body: unknown, extra: Record<string, string> = {}) =>
    fetch(MCP_URL, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
  const init = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'demc', version: '1.0.0' } } });
  if (init.status === 401) return { status: 401 };
  if (!init.ok) throw new DetectionsAiError(`detections.ai MCP initialize failed (${init.status}).`);
  const initMessage = await readJsonRpc(init, 1);
  const session: Record<string, string> = { 'MCP-Protocol-Version': (initMessage.result as { protocolVersion?: string })?.protocolVersion ?? '2025-06-18' };
  const sessionId = init.headers.get('mcp-session-id');
  if (sessionId) session['Mcp-Session-Id'] = sessionId;
  await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, session).catch(() => undefined);
  const response = await post({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: tool, arguments: args } }, session);
  if (response.status === 401) return { status: 401 };
  if (!response.ok) throw new DetectionsAiError(`detections.ai ${tool} failed (${response.status}).`);
  const message = await readJsonRpc(response, 2);
  if (sessionId) fetch(MCP_URL, { method: 'DELETE', headers: { Authorization: `Bearer ${token}`, ...session }, signal: AbortSignal.timeout(5_000) }).catch(() => undefined);
  if (message.error) throw new DetectionsAiError(`detections.ai ${tool}: ${message.error.message ?? 'error'}`);
  const result = message.result as { content?: { type: string; text?: string }[]; structuredContent?: unknown; isError?: boolean };
  const text = result?.content?.find((c) => c.type === 'text')?.text ?? '';
  if (result?.isError) throw new DetectionsAiError(`detections.ai ${tool}: ${text.slice(0, 300) || 'error'}`);
  let data: unknown = result?.structuredContent;
  if (data === undefined) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { status: 200, result: unwrap(data) };
};

export const callDetectionsAi = async <T = unknown>(tool: ReadTool, args: Record<string, unknown>): Promise<T> => {
  if (!READ_TOOLS.includes(tool)) throw new DetectionsAiError(`Tool ${tool} is not allowed.`);
  let response = await callOnce(await accessToken(), tool, args);
  if (response.status === 401) response = await callOnce(await accessToken(true), tool, args);
  if (response.status === 401) throw new DetectionsAiError('detections.ai refused the token. Connect again in Admin > Integrations.');
  return response.result as T;
};

export const testDetectionsAi = async (): Promise<string> => {
  const data = await callDetectionsAi<{ workspaces?: { name: string }[] }>('list_workspaces', { intent: 'AgenticSOC connection test', limit: 25 });
  const names = (data.workspaces ?? []).map((w) => w.name);
  return `Connected: ${names.length} workspace(s)${names.length ? ` (${names.slice(0, 5).join(', ')})` : ''}.`;
};

// ===== Baseline for rule drafts =====

export interface IDetectionsAiBaseline {
  id: string;
  title: string;
  url: string;
  author: string | null;
  language: string;
  workspace: string | null;
  mitreIds: string[];
  content: string;
  translated: boolean; // written in another language than the draft's platform
}

interface ISearchHit {
  id: string;
  title: string;
  language: string;
  url: string;
  workspace?: { name?: string } | null;
}

const STOP = new Set(['detect', 'detection', 'detects', 'rule', 'suspicious', 'possible', 'potential', 'the', 'of', 'a', 'an', 'via', 'by', 'from', 'to', 'and', 'or', 'with', 'on', 'in', 'for', 'new', 'unusual', 'activity', 'use', 'using']);
export const searchWords = (name: string): string =>
  name
    .replace(/[()[\],.:;"'/\\]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w.toLowerCase()))
    .slice(0, 4)
    .join(' ');

// The best published detection for the draft: same language first (used as
// is, then adapted), else a Sigma rule (translated by the AI). Only the rule
// name and MITRE ids are sent to detections.ai.
export const findBaseline = async (input: { name: string; techniques: string[]; language: 'yara-l' | 'kql' }): Promise<IDetectionsAiBaseline | null> => {
  if (!(await detectionsAiConnected())) return null;
  const keywords = searchWords(input.name);
  const mitre = input.techniques.join(',');
  const attempts: Record<string, unknown>[] = [
    ...(mitre ? [{ keywords, mitre_ids: mitre, language: input.language }] : []),
    { keywords, language: input.language },
    ...(mitre ? [{ keywords, mitre_ids: mitre, language: 'sigma' }] : [{ keywords, language: 'sigma' }])
  ];
  for (const attempt of attempts) {
    if (!attempt.keywords) continue;
    const found = await callDetectionsAi<{ detections?: ISearchHit[] }>('search_detections', {
      ...attempt,
      limit: 5,
      sort: 'relevance',
      intent: 'AgenticSOC rule draft: find a published detection to use as the baseline'
    });
    const hit = found.detections?.[0];
    if (!hit) continue;
    const full = await callDetectionsAi<{ detections?: { id: string; title: string; url: string; author: string | null; language: string; content: string; mitre_ids?: string[]; workspace?: { name?: string } | null }[] }>(
      'get_detections',
      { detection_ids: [hit.id], intent: 'AgenticSOC rule draft: read the baseline rule text' }
    );
    const d = full.detections?.[0];
    if (!d?.content) continue;
    return {
      id: d.id,
      title: d.title,
      url: d.url,
      author: d.author ?? null,
      language: d.language,
      workspace: d.workspace?.name ?? null,
      mitreIds: (d.mitre_ids ?? []).filter((m) => /^T\d{4}/.test(m)),
      content: d.content.slice(0, 12_000),
      translated: d.language !== input.language
    };
  }
  return null;
};
