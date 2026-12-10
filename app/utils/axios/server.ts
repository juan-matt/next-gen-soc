import { IChronicle } from '@/interfaces/core';
import { decrypt } from '@/utils/encryption';
import axios, { AxiosInstance } from 'axios';
import { AnyAuthClient, GoogleAuth } from 'google-auth-library';
import * as process from 'node:process';
import 'server-only';

// A clear message when the saved key is not the JSON key file (for example
// only the "-----BEGIN PRIVATE KEY-----" part was pasted).
export const SERVICE_ACCOUNT_ERROR =
  'The Google SecOps service account of this client is not a valid JSON key file. In Manage > Customer, paste the whole JSON key downloaded from Google Cloud (it starts with { and contains client_email and private_key), not only the private key.';
const parseServiceAccount = (raw: string): Record<string, unknown> => {
  try {
    const key = JSON.parse(raw) as Record<string, unknown>;
    if (typeof key.client_email === 'string' && typeof key.private_key === 'string') return key;
  } catch {
    // fall through
  }
  throw new Error(SERVICE_ACCOUNT_ERROR);
};

// The one allowed write: PATCH .../rules/<id>/deployment that only changes
// "enabled" and/or "alerting" (not archived, not runFrequency).
export const isLiveAlertingChange = (method: string, url: string, params: unknown, data: unknown): boolean => {
  if (method !== 'patch') return false;
  if (!/^\/v1alpha\/projects\/[^/]+\/locations\/[^/]+\/instances\/[^/]+\/rules\/[^/]+\/deployment$/.test(url.split('?')[0])) return false;
  const allowed = ['enabled', 'alerting'];
  const mask = String((params as Record<string, unknown> | undefined)?.updateMask ?? '')
    .split(',')
    .map((field) => field.trim())
    .filter(Boolean);
  let body: Record<string, unknown>;
  try {
    body = (typeof data === 'string' ? JSON.parse(data) : (data ?? {})) as Record<string, unknown>;
  } catch {
    return false;
  }
  const keys = Object.keys(body);
  return (
    mask.length > 0 &&
    keys.length > 0 &&
    mask.every((field) => allowed.includes(field)) &&
    keys.every((key) => allowed.includes(key) && typeof body[key] === 'boolean') &&
    !url.includes('?')
  );
};

// Google SecOps is read-only for AgenticSOC except one write: turning a rule's
// live (enabled) / alerting on or off. The clients run production
// monitoring there. Only reads (GET), rule syntax checks (:verifyRuleText),
// rule tests over past logs (legacyTestRuleStreaming) and dashboard queries
// (dashboardQueries:execute, a read of ingestion metrics) leave this server;
// none of them change anything. CHRONICLE_ALLOW_WRITES=true lifts the lock.
const READ_ONLY_POSTS = /(:verifyRuleText|\/legacy:legacyTestRuleStreaming|\/dashboardQueries:execute)$/;

const readOnlyGuard = (instance: AxiosInstance, name: string): AxiosInstance => {
  instance.interceptors.request.use((config) => {
    const method = (config.method ?? 'get').toLowerCase();
    const url = config.url ?? '';
    if (method === 'get' || READ_ONLY_POSTS.test(url.split('?')[0]) || process.env.CHRONICLE_ALLOW_WRITES === 'true') {
      return config;
    }
    if (isLiveAlertingChange(method, url, config.params, config.data)) return config;
    throw new Error(`Google SecOps is read-only for AgenticSOC: blocked ${method.toUpperCase()} ${url.split('?')[0]} for ${name}.`);
  });
  return instance;
};

export const createAxiosChronicle = async (
  chronicle: IChronicle
): Promise<AxiosInstance> => {
  const googleAuth: GoogleAuth = new GoogleAuth({
    credentials: chronicle.serviceAccount
      ? parseServiceAccount(decrypt(chronicle.serviceAccount))
      : undefined,
    scopes: [process.env.CHRONICLE_API_SCOPE!]
  });

  const client: AnyAuthClient = await googleAuth.getClient();
  const accessToken = await client.getAccessToken();
  if (!accessToken.token) {
    throw new Error(`Failed to obtain access token for ${chronicle.name}.`);
  }

  const instance = axios.create({
    baseURL: `https://${chronicle.region}-chronicle.googleapis.com`,
    headers: { Authorization: `Bearer ${accessToken.token}` }
  });
  return readOnlyGuard(instance, chronicle.name ?? 'this client');
};

// Same read-only client from a service account key held elsewhere (the
// client's SecOps MCP connection), for the Chronicle REST reads MCP has no tool for.
export const createAxiosChronicleKey = async (
  credentials: Record<string, unknown>,
  region: string,
  name: string
): Promise<AxiosInstance> => {
  const googleAuth = new GoogleAuth({ credentials, scopes: [process.env.CHRONICLE_API_SCOPE || 'https://www.googleapis.com/auth/cloud-platform'] });
  const accessToken = await (await googleAuth.getClient()).getAccessToken();
  if (!accessToken.token) throw new Error(`Failed to obtain access token for ${name}.`);
  const instance = axios.create({
    baseURL: `https://${region}-chronicle.googleapis.com`,
    headers: { Authorization: `Bearer ${accessToken.token}` }
  });
  return readOnlyGuard(instance, name);
};
