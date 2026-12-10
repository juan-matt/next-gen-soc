import { createAxiosChronicleKey } from '@/utils/axios/server';
import { ISecopsTarget, SECOPS_OPS, SecopsError, SecopsOp } from '@/utils/secops-mcp';
import axios, { AxiosInstance } from 'axios';
import 'server-only';

// Google SecOps through the Chronicle REST API (v1alpha) instead of the MCP
// server. READ ONLY: this module sends GET requests only. Every request goes
// through two locks: the GET-only check below, then the read-only guard of
// createAxiosChronicleKey. Nothing here creates, edits, comments on or closes
// anything in SecOps, whatever role the service account has.

type AnyRecord = Record<string, unknown>;

const TOKEN_TTL_MS = 40 * 60 * 1000; // Google access tokens last 60 minutes
const clients = new Map<string, { client: AxiosInstance; expires: number }>();

const getOnly = (instance: AxiosInstance, name: string): AxiosInstance => {
  instance.interceptors.request.use((config) => {
    const method = (config.method ?? 'get').toLowerCase();
    if (method !== 'get') {
      throw new SecopsError(`Blocked: the Chronicle API is read-only here (GET only); ${method.toUpperCase()} was not sent for ${name}.`);
    }
    return config;
  });
  return instance;
};

const apiClient = async (target: ISecopsTarget): Promise<AxiosInstance> => {
  const key = `${target.customerId}|${target.cacheKey}`;
  const cached = clients.get(key);
  if (cached && cached.expires > Date.now()) return cached.client;
  let client: AxiosInstance;
  try {
    client = getOnly(await createAxiosChronicleKey(target.credentials, target.region, target.name), target.name);
  } catch (error) {
    throw new SecopsError(
      `Could not sign in to Google with the service account of ${target.name}: ${error instanceof Error ? error.message : 'unknown error'}`
    );
  }
  clients.set(key, { client, expires: Date.now() + TOKEN_TTL_MS });
  return client;
};

// Forget cached clients after a key changes.
export const forgetSecopsApi = (customerId: string): void => {
  for (const key of [...clients.keys()]) if (key.startsWith(`${customerId}|`)) clients.delete(key);
};

const instancePath = (target: ISecopsTarget): string =>
  `/v1alpha/projects/${target.projectId}/locations/${target.region}/instances/${target.instanceId}`;

const apiGet = async (target: ISecopsTarget, path: string, params: AnyRecord, timeout = 180_000, text = false): Promise<unknown> => {
  const client = await apiClient(target);
  try {
    const { data } = await client.get(`${instancePath(target)}${path}`, {
      params,
      timeout,
      ...(text && { responseType: 'text', transformResponse: (value: unknown) => value })
    });
    return data;
  } catch (error) {
    if (error instanceof SecopsError) throw error;
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      const raw = error.response?.data;
      const body = (typeof raw === 'string' ? raw : JSON.stringify(raw ?? error.message)).slice(0, 300);
      if (status === 401 || status === 403) {
        clients.delete(`${target.customerId}|${target.cacheKey}`);
        throw new SecopsError(`Chronicle API: permission denied for the service account of ${target.name} (${status}): ${body}`);
      }
      if (status === 404) throw new SecopsError(`Chronicle API: not found (404). Check the project number, customer ID and region of ${target.name}. ${body}`);
      throw new SecopsError(`Chronicle API answered ${status ?? 'no response'} for ${target.name}: ${body}`);
    }
    throw error;
  }
};

const str = (value: unknown): string | undefined =>
  value === undefined || value === null || value === '' ? undefined : String(value);

const timeRange = (values: AnyRecord): { start: string; end: string } => {
  const end = str(values.endTime) ?? new Date().toISOString();
  const hours = Number(values.hoursBack) || 24;
  const start = str(values.startTime) ?? new Date(new Date(end).getTime() - hours * 3_600_000).toISOString();
  return { start, end };
};

// legacyFetchAlertsView streams a JSON array of partial answers; alerts are in alerts.alerts.
const parseAlertStream = (body: unknown): AnyRecord[] => {
  let chunks: unknown[] = [];
  if (typeof body === 'string') {
    const text = body.trim();
    try {
      const parsed = JSON.parse(text) as unknown;
      chunks = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      // Objects written one after another without an array around them.
      try {
        chunks = JSON.parse(`[${text.replace(/}\s*{/g, '},{')}]`) as unknown[];
      } catch {
        throw new SecopsError(`Chronicle API: the alert list could not be read (${text.slice(0, 200)}).`);
      }
    }
  } else chunks = Array.isArray(body) ? body : [body];
  const byId = new Map<string, AnyRecord>();
  const errors: string[] = [];
  for (const chunk of chunks as AnyRecord[]) {
    if (!chunk || typeof chunk !== 'object') continue;
    const list = (chunk.alerts as AnyRecord | undefined)?.alerts;
    if (Array.isArray(list)) {
      for (const alert of list as AnyRecord[]) byId.set(String(alert.id ?? byId.size), alert);
    }
    for (const key of ['queryValidationErrors', 'runtimeErrors']) {
      const value = chunk[key];
      if (Array.isArray(value) && value.length) errors.push(JSON.stringify(value).slice(0, 300));
    }
  }
  if (!byId.size && errors.length) throw new SecopsError(`Chronicle API rejected the alert query: ${errors[0]}`);
  return [...byId.values()];
};

const UNSUPPORTED: Partial<Record<SecopsOp, string>> = {
  translateUdm:
    'Translate to UDM through SecOps needs the MCP connection (the Chronicle API method for it is a POST, which AgenticSOC does not send); the AI provider translates instead.',
  listCases: 'Cases come from the SOAR API (Manage > SOAR Connections) or the SecOps MCP connection, not the Chronicle API.',
  getCase: 'Cases come from the SOAR API (Manage > SOAR Connections) or the SecOps MCP connection, not the Chronicle API.',
  listCaseAlerts: 'Case alerts come from the SOAR API or the SecOps MCP connection, not the Chronicle API.',
  listCaseComments: 'Case comments come from the SOAR API or the SecOps MCP connection, not the Chronicle API.'
};

// The REST method (all GET) behind each operation, for the connection test.
export const API_OPS: Record<SecopsOp, string | null> = {
  udmSearch: 'GET :udmSearch',
  translateUdm: null,
  listAlerts: 'GET legacy:legacyFetchAlertsView',
  getAlert: 'GET legacy:legacyGetAlert',
  listCases: null,
  getCase: null,
  listCaseAlerts: null,
  listCaseComments: null
};

// Same operations as callSecops on the MCP server, with answers shaped like the MCP tools'.
export const callSecopsApi = async (target: ISecopsTarget, op: SecopsOp, values: AnyRecord): Promise<unknown> => {
  if (!(op in SECOPS_OPS)) throw new SecopsError(`Unknown SecOps operation "${op}".`);
  const unsupported = UNSUPPORTED[op];
  if (unsupported) throw new SecopsError(unsupported);
  if (op === 'udmSearch') {
    const { start, end } = timeRange(values);
    return apiGet(
      target,
      ':udmSearch',
      {
        query: str(values.query),
        'timeRange.startTime': start,
        'timeRange.endTime': end,
        limit: Math.min(Math.max(Number(values.maxEvents) || 200, 1), 10_000)
      },
      300_000
    );
  }
  if (op === 'getAlert') {
    const alertId = str(values.alertId);
    if (!alertId) throw new SecopsError('Alert ID is required.');
    return apiGet(target, '/legacy:legacyGetAlert', { alertId, includeDetections: values.includeDetections === true });
  }
  // listAlerts
  const { start, end } = timeRange(values);
  const filter = str(values.statusFilter);
  const body = await apiGet(
    target,
    '/legacy:legacyFetchAlertsView',
    {
      'timeRange.startTime': start,
      'timeRange.endTime': end,
      ...(filter && { snapshotQuery: filter }), // feedback (status) filters work only as the snapshot query
      'alertListOptions.maxReturnedAlerts': Math.min(Math.max(Number(values.maxAlerts) || 100, 1), 1000),
      enableCache: 'ALERTS_FEATURE_PREFERENCE_ENABLED'
    },
    180_000,
    true
  );
  return { alerts: parseAlertStream(body) };
};

// A light read to check the key, the IDs and the permissions.
export const testSecopsApi = async (target: ISecopsTarget) => {
  await apiGet(target, '/rules', { pageSize: 1, view: 'BASIC' }, 60_000);
  return {
    endpoint: `https://${target.region}-chronicle.googleapis.com${instancePath(target)}`,
    toolCount: 0,
    tools: [] as string[],
    operations: API_OPS,
    via: 'api' as const
  };
};
