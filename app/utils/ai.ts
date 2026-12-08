import Anthropic from '@anthropic-ai/sdk';
import 'server-only';

// ===== LLM providers =====

export const AI_PROVIDER_TYPES = [
  'anthropic',
  'openai',
  'gemini',
  'azure-openai',
  'openai-compatible',
  'ollama'
] as const;
export type AiProviderType = (typeof AI_PROVIDER_TYPES)[number];

// Provider types that cannot work without an API key.
export const AI_PROVIDER_KEY_REQUIRED: AiProviderType[] = [
  'anthropic',
  'openai',
  'gemini',
  'azure-openai'
];
// Provider types that cannot work without a base URL.
export const AI_PROVIDER_URL_REQUIRED: AiProviderType[] = [
  'azure-openai',
  'openai-compatible',
  'ollama'
];

export interface IConnectionTestResult {
  isSuccess: boolean;
  message: string;
  models?: string[];
  tools?: string[];
}

const TIMEOUT_MS = 15_000;

export const keyHint = (secret: string): string =>
  secret.length <= 8 ? '••••' : `••••${secret.slice(-4)}`;

export const isHttpUrl = (raw: string): boolean => {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
};

const trimSlash = (url: string): string => url.replace(/\/+$/, '');

const describeHttpError = async (response: Response): Promise<string> => {
  let detail = '';
  try {
    const body = await response.text();
    try {
      const json = JSON.parse(body);
      detail =
        json?.error?.message ?? json?.message ?? json?.error ?? body.slice(0, 200);
    } catch {
      detail = body.slice(0, 200);
    }
  } catch {}
  return `HTTP ${response.status}${detail ? `: ${String(detail)}` : ''}`;
};

const fetchJson = async (
  url: string,
  headers: Record<string, string>
): Promise<unknown> => {
  const response = await fetch(url, {
    headers: { Accept: 'application/json', ...headers },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store'
  });
  if (!response.ok) throw new Error(await describeHttpError(response));
  return response.json();
};

const listModels = async (config: {
  provider: AiProviderType;
  baseUrl: string | null;
  apiKey: string | null;
}): Promise<string[]> => {
  const { provider, apiKey } = config;
  const baseUrl = config.baseUrl ? trimSlash(config.baseUrl) : null;

  switch (provider) {
    case 'anthropic': {
      const client = new Anthropic({
        apiKey: apiKey ?? undefined,
        ...(baseUrl && { baseURL: baseUrl }),
        timeout: TIMEOUT_MS,
        maxRetries: 0
      });
      const ids: string[] = [];
      for await (const model of client.models.list({ limit: 100 })) {
        ids.push(model.id);
      }
      return ids;
    }
    case 'openai':
    case 'openai-compatible': {
      const data = (await fetchJson(
        `${baseUrl ?? 'https://api.openai.com/v1'}/models`,
        apiKey ? { Authorization: `Bearer ${apiKey}` } : {}
      )) as { data?: { id: string }[] };
      return (data.data ?? []).map((model) => model.id);
    }
    case 'gemini': {
      const data = (await fetchJson(
        `${baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta'}/models?pageSize=200`,
        { 'x-goog-api-key': apiKey ?? '' }
      )) as { models?: { name: string }[] };
      return (data.models ?? []).map((model) =>
        model.name.replace(/^models\//, '')
      );
    }
    case 'azure-openai': {
      const data = (await fetchJson(
        `${baseUrl}/openai/models?api-version=2024-10-21`,
        { 'api-key': apiKey ?? '' }
      )) as { data?: { id: string }[] };
      return (data.data ?? []).map((model) => model.id);
    }
    case 'ollama': {
      const data = (await fetchJson(`${baseUrl}/api/tags`, {})) as {
        models?: { name: string }[];
      };
      return (data.models ?? []).map((model) => model.name);
    }
  }
};

export const testAiProvider = async (config: {
  provider: AiProviderType;
  baseUrl: string | null;
  apiKey: string | null;
  model: string;
}): Promise<IConnectionTestResult> => {
  try {
    const models = await listModels(config);
    const hasModel =
      models.length === 0 ||
      models.some(
        (id) => id === config.model || id.startsWith(`${config.model}:`)
      );
    return {
      isSuccess: true,
      message: hasModel
        ? `Connected. ${models.length} model(s) available.`
        : `Connected, but model "${config.model}" was not in the provider's model list (${models.length} available). Check the model name.`,
      models: models.slice(0, 100)
    };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return { isSuccess: false, message: 'Invalid API key.' };
    }
    if (error instanceof Anthropic.PermissionDeniedError) {
      return {
        isSuccess: false,
        message: 'API key does not have permission to list models.'
      };
    }
    if (error instanceof Anthropic.APIConnectionError) {
      return { isSuccess: false, message: 'Could not reach the provider.' };
    }
    if (error instanceof Anthropic.APIError) {
      return {
        isSuccess: false,
        message: `HTTP ${error.status ?? ''}: ${error.message}`.trim()
      };
    }
    return {
      isSuccess: false,
      message:
        error instanceof Error
          ? error.name === 'TimeoutError'
            ? 'Request timed out.'
            : error.message
          : 'Connection failed.'
    };
  }
};

// ===== MCP connectors =====

export const MCP_TRANSPORTS = ['streamable-http', 'sse'] as const;
export type McpTransport = (typeof MCP_TRANSPORTS)[number];
export const MCP_AUTH_TYPES = ['none', 'bearer', 'header'] as const;
export type McpAuthType = (typeof MCP_AUTH_TYPES)[number];

const MCP_PROTOCOL_VERSION = '2025-06-18';

const mcpAuthHeaders = (config: {
  authType: McpAuthType;
  authHeaderName: string | null;
  authToken: string | null;
}): Record<string, string> => {
  if (!config.authToken || config.authType === 'none') return {};
  if (config.authType === 'bearer') {
    return { Authorization: `Bearer ${config.authToken}` };
  }
  return { [config.authHeaderName || 'X-API-Key']: config.authToken };
};

// A Streamable HTTP response is either plain JSON or an SSE stream whose
// `data:` lines carry JSON-RPC messages. Return the message with this id.
export const readJsonRpc = async (
  response: Response,
  id: number
): Promise<{ result?: unknown; error?: { message?: string } }> => {
  const contentType = response.headers.get('content-type') ?? '';
  const text = await response.text();
  const candidates = contentType.includes('text/event-stream')
    ? text
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
    : [text];
  for (const candidate of candidates) {
    try {
      const message = JSON.parse(candidate);
      if (message?.id === id) return message;
    } catch {}
  }
  throw new Error('No valid JSON-RPC response from server.');
};

const testStreamableHttp = async (
  url: string,
  auth: Record<string, string>
): Promise<IConnectionTestResult> => {
  const baseHeaders = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    ...auth
  };
  const post = (body: unknown, extra: Record<string, string> = {}) =>
    fetch(url, {
      method: 'POST',
      headers: { ...baseHeaders, ...extra },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store'
    });

  const initResponse = await post({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'demc', version: '1.0.0' }
    }
  });
  if (!initResponse.ok) throw new Error(await describeHttpError(initResponse));
  const init = await readJsonRpc(initResponse, 1);
  if (init.error) throw new Error(init.error.message ?? 'initialize failed');

  const initResult = init.result as {
    protocolVersion?: string;
    serverInfo?: { name?: string; version?: string };
  };
  const sessionHeaders: Record<string, string> = {
    'MCP-Protocol-Version': initResult?.protocolVersion ?? MCP_PROTOCOL_VERSION
  };
  const sessionId = initResponse.headers.get('mcp-session-id');
  if (sessionId) sessionHeaders['Mcp-Session-Id'] = sessionId;

  await post(
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    sessionHeaders
  ).catch(() => undefined);

  const toolsResponse = await post(
    { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
    sessionHeaders
  );
  if (!toolsResponse.ok) {
    throw new Error(`tools/list ${await describeHttpError(toolsResponse)}`);
  }
  const toolsMessage = await readJsonRpc(toolsResponse, 2);
  if (toolsMessage.error) {
    throw new Error(toolsMessage.error.message ?? 'tools/list failed');
  }
  const tools = (
    (toolsMessage.result as { tools?: { name: string }[] })?.tools ?? []
  ).map((tool) => tool.name);

  if (sessionId) {
    // Best-effort session cleanup.
    fetch(url, {
      method: 'DELETE',
      headers: { ...auth, ...sessionHeaders },
      signal: AbortSignal.timeout(5_000)
    }).catch(() => undefined);
  }

  const server = initResult?.serverInfo?.name
    ? `${initResult.serverInfo.name}${initResult.serverInfo.version ? ` ${initResult.serverInfo.version}` : ''}`
    : 'MCP server';
  return {
    isSuccess: true,
    message: `Connected to ${server}. ${tools.length} tool(s) available.`,
    tools: tools
  };
};

// Legacy HTTP+SSE transport: confirm the server opens an event stream and
// announces its message endpoint. (Tool listing needs a long-lived stream.)
const testSse = async (
  url: string,
  auth: Record<string, string>
): Promise<IConnectionTestResult> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'text/event-stream', ...auth },
      signal: controller.signal,
      cache: 'no-store'
    });
    if (!response.ok) throw new Error(await describeHttpError(response));
    if (!response.body) throw new Error('Empty response body.');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (buffer.length < 64_000) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      if (/event:\s*endpoint/.test(buffer)) {
        return {
          isSuccess: true,
          message: 'SSE stream opened and message endpoint announced.'
        };
      }
    }
    throw new Error('Server did not announce an SSE message endpoint.');
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
};

export const testMcpConnector = async (config: {
  url: string;
  transport: McpTransport;
  authType: McpAuthType;
  authHeaderName: string | null;
  authToken: string | null;
}): Promise<IConnectionTestResult> => {
  try {
    const auth = mcpAuthHeaders(config);
    return config.transport === 'sse'
      ? await testSse(config.url, auth)
      : await testStreamableHttp(config.url, auth);
  } catch (error) {
    return {
      isSuccess: false,
      message:
        error instanceof Error
          ? error.name === 'TimeoutError' || error.name === 'AbortError'
            ? 'Request timed out.'
            : error.message
          : 'Connection failed.'
    };
  }
};
