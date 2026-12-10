import { insecureUrlReason } from '@/utils/secure-url';
import {
  AI_PROVIDER_KEY_REQUIRED,
  AI_PROVIDER_TYPES,
  AI_PROVIDER_URL_REQUIRED,
  AiProviderType,
  isHttpUrl,
  MCP_AUTH_TYPES,
  MCP_TRANSPORTS,
  McpAuthType,
  McpTransport
} from '@/utils/ai';
import 'server-only';

const str = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

export interface IAiProviderInput {
  name: string;
  provider: AiProviderType;
  baseUrl: string | null;
  model: string;
  apiKey: string | null; // null = keep existing (on update)
  clearApiKey: boolean;
  isDefault: boolean;
  isActive: boolean;
}

// Returns the cleaned input, or an error message.
export const parseAiProvider = (
  body: Record<string, unknown>,
  hasExistingKey: boolean
): IAiProviderInput | string => {
  const name = str(body.name);
  const provider = str(body.provider) as AiProviderType;
  const baseUrl = str(body.baseUrl) || null;
  const model = str(body.model);
  const apiKey = str(body.apiKey) || null;
  const clearApiKey = body.clearApiKey === true;

  if (!name || name.length > 100) return 'Name is required (max 100 characters).';
  if (!AI_PROVIDER_TYPES.includes(provider)) return 'Provider is not valid.';
  if (!model || model.length > 150) return 'Model is required (max 150 characters).';
  if (baseUrl && (!isHttpUrl(baseUrl) || baseUrl.length > 500)) {
    return 'Base URL must be a valid http(s) URL.';
  }
  if (baseUrl) {
    const insecure = insecureUrlReason(baseUrl, 'Base URL');
    if (insecure) return insecure;
  }
  if (AI_PROVIDER_URL_REQUIRED.includes(provider) && !baseUrl) {
    return 'Base URL is required for this provider.';
  }
  const willHaveKey = apiKey !== null || (hasExistingKey && !clearApiKey);
  if (AI_PROVIDER_KEY_REQUIRED.includes(provider) && !willHaveKey) {
    return 'API key is required for this provider.';
  }
  if (apiKey && apiKey.length > 4000) return 'API key is too long.';

  return {
    name,
    provider,
    baseUrl,
    model,
    apiKey,
    clearApiKey,
    isDefault: body.isDefault === true,
    isActive: body.isActive !== false
  };
};

export interface IMcpConnectorInput {
  name: string;
  description: string | null;
  url: string;
  transport: McpTransport;
  authType: McpAuthType;
  authHeaderName: string | null;
  authToken: string | null; // null = keep existing (on update)
  clearAuthToken: boolean;
  isActive: boolean;
}

export const parseMcpConnector = (
  body: Record<string, unknown>,
  hasExistingToken: boolean
): IMcpConnectorInput | string => {
  const name = str(body.name);
  const description = str(body.description) || null;
  const url = str(body.url);
  const transport = (str(body.transport) || 'streamable-http') as McpTransport;
  const authType = (str(body.authType) || 'none') as McpAuthType;
  const authHeaderName = str(body.authHeaderName) || null;
  const authToken = str(body.authToken) || null;
  const clearAuthToken = body.clearAuthToken === true;

  if (!name || name.length > 100) return 'Name is required (max 100 characters).';
  if (!isHttpUrl(url) || url.length > 500) return 'URL must be a valid http(s) URL.';
  if (authType !== 'none') {
    const insecure = insecureUrlReason(url, 'URL');
    if (insecure) return insecure;
  }
  if (!MCP_TRANSPORTS.includes(transport)) return 'Transport is not valid.';
  if (!MCP_AUTH_TYPES.includes(authType)) return 'Auth type is not valid.';
  if (authType === 'header') {
    if (!authHeaderName || !/^[A-Za-z0-9-]{1,100}$/.test(authHeaderName)) {
      return 'Header name is required (letters, numbers and dashes).';
    }
  }
  if (
    authType !== 'none' &&
    authToken === null &&
    (!hasExistingToken || clearAuthToken)
  ) {
    return 'Token is required for this auth type.';
  }
  if (authToken && authToken.length > 8000) return 'Token is too long.';

  return {
    name,
    description,
    url,
    transport,
    authType,
    authHeaderName: authType === 'header' ? authHeaderName : null,
    authToken,
    clearAuthToken: clearAuthToken || authType === 'none',
    isActive: body.isActive !== false
  };
};
