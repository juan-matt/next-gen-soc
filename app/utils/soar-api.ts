import { decrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import { callSecops, findList, getSecopsTargetVia, pick, SecopsViaChoice } from '@/utils/secops-mcp';
import axios, { AxiosInstance } from 'axios';
import 'server-only';

// Google SecOps SOAR (Siemplify) external API, read-only.
//
// - One SOAR instance can serve many clients; a client's cases are the ones in
//   its SOAR Environment(s) (soar_clients.environments).
// - AgenticSOC only sends GET requests. Any other method, and any path outside
//   the read APIs, is refused before it is sent: a write needs approval first.
// - The AppKey is stored encrypted and never returned to the browser.
//
// Endpoints (relative to the instance URL, header AppKey):
//   GET /v1alpha/projects/unknown/locations/unknown/instances/unknown/cases
//   GET …/cases/{id}, …/cases/{id}/caseAlerts, …/cases/{id}/caseComments
//   GET /api/external/v1/cases/GetCaseFullDetails/{id}  (alerts with entities and events, older API)
// Which of these an instance answers is recorded by the connection test.

export class SoarError extends Error {}

type AnyRecord = Record<string, unknown>;

const V1 = '/v1alpha/projects/unknown/locations/unknown/instances/unknown';
const READ_PREFIXES = ['/v1alpha/', '/api/external/v1/'];
const MAX_PAGES = 5;

export const READ_ONLY_MESSAGE = 'Google SecOps SOAR is read-only in AgenticSOC: only GET requests are sent. A write (POST, PUT, PATCH, DELETE) needs approval first.';

// "acme" -> https://acme.siemplify-soar.com; a full https URL keeps its origin.
export const soarBaseUrl = (value: string): string => {
  const raw = value.trim().replace(/\/+$/, '');
  if (!raw) throw new SoarError('The SOAR URL is empty.');
  if (/^https?:\/\//i.test(raw)) {
    const url = new URL(raw);
    if (url.protocol !== 'https:') throw new SoarError('The SOAR URL must use https.');
    return url.origin;
  }
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/i.test(raw)) throw new SoarError('Enter the SOAR URL (https://…) or the instance name before .siemplify-soar.com.');
  return `https://${raw.toLowerCase()}.siemplify-soar.com`;
};

export const soarClient = (baseURL: string, appKey: string): AxiosInstance => {
  const client = axios.create({ baseURL, timeout: 60_000, maxRedirects: 0, headers: { AppKey: appKey, Accept: 'application/json' } });
  client.interceptors.request.use((config) => {
    const method = (config.method ?? 'get').toLowerCase();
    const path = (config.url ?? '').split('?')[0];
    if (method !== 'get') throw new SoarError(`${READ_ONLY_MESSAGE} Blocked: ${method.toUpperCase()} ${path}.`);
    if (!READ_PREFIXES.some((prefix) => path.startsWith(prefix))) throw new SoarError(`Blocked SOAR path ${path}: only the read APIs are used.`);
    return config;
  });
  return client;
};

const soarError = (error: unknown, what: string): SoarError => {
  if (error instanceof SoarError) return error;
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 401 || status === 403) return new SoarError(`SOAR refused the AppKey while reading ${what} (${status}). Check the key and its permissions.`);
    if (status === 404) return new SoarError(`SOAR has no ${what} at this address (404).`);
    const body = JSON.stringify(error.response?.data ?? error.message).slice(0, 250);
    return new SoarError(`SOAR answered ${status ?? 'no response'} while reading ${what}: ${body}`);
  }
  return new SoarError(error instanceof Error ? error.message : `SOAR: could not read ${what}.`);
};

const get = async (client: AxiosInstance, path: string, what: string, params?: Record<string, unknown>): Promise<unknown> => {
  try {
    return (await client.get(path, { params })).data;
  } catch (error) {
    throw soarError(error, what);
  }
};

// ===== Instances and clients =====

export interface ISoarInstance {
  id: string;
  name: string;
  baseUrl: string;
  appKey: string;
}

export interface ISoarTarget extends ISoarInstance {
  customerId: string;
  customerName: string;
  environments: string[];
}

const parseList = (text: string | null | undefined): string[] => {
  try {
    const value = JSON.parse(text ?? '[]') as unknown;
    return Array.isArray(value) ? value.map(String).map((v) => v.trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
};

export const loadSoarInstance = async (id: string): Promise<ISoarInstance> => {
  const row = await prisma.soarInstances.findUnique({ where: { id } });
  if (!row) throw new SoarError('SOAR instance not found.');
  let appKey = '';
  try {
    appKey = decrypt(row.appKey);
  } catch {
    appKey = '';
  }
  if (!appKey) throw new SoarError(`The AppKey stored for ${row.name} could not be read. Enter it again.`);
  return { id: row.id, name: row.name, baseUrl: soarBaseUrl(row.url), appKey };
};

// The client's SOAR access, or null when it has none (or it is switched off).
export const getSoarTarget = async (customerId: string): Promise<ISoarTarget | null> => {
  const mapping = await prisma.soarClients.findUnique({ where: { customerId }, include: { instance: true } });
  if (!mapping?.isActive || !mapping.instance.isActive) return null;
  const environments = parseList(mapping.environments);
  if (!environments.length) return null;
  const customer = await prisma.customers.findFirst({ select: { name: true }, where: { id: customerId, deletedAt: null } });
  if (!customer) return null;
  const instance = await loadSoarInstance(mapping.instanceId);
  return { ...instance, customerId, customerName: customer.name, environments };
};

// Clients that read their cases through SOAR.
export const soarClientIds = async (): Promise<string[]> =>
  (
    await prisma.soarClients.findMany({
      select: { customerId: true, environments: true },
      where: { isActive: true, instance: { isActive: true } }
    })
  )
    .filter((row) => parseList(row.environments).length)
    .map((row) => row.customerId);

// ===== Reads =====

const caseIdOf = (c: AnyRecord): string | null => pick(c, ['id', 'caseId', 'name'])?.split('/').pop() ?? null;
export const caseEnvironment = (c: unknown): string | null => pick(c, ['environment', 'environmentName', 'Environment']);
const inEnvironments = (c: unknown, environments: string[]): boolean => {
  const env = caseEnvironment(c)?.toLowerCase();
  return !!env && environments.some((e) => e.toLowerCase() === env);
};

// One page of cases of the whole instance, newest first.
export const soarCasePage = async (instance: ISoarInstance, pageSize: number, pageToken?: string): Promise<{ cases: AnyRecord[]; nextPageToken: string | null }> => {
  const client = soarClient(instance.baseUrl, instance.appKey);
  const data = await get(client, `${V1}/cases`, 'the case list', { pageSize, orderBy: 'CreateTime desc', ...(pageToken && { pageToken }) });
  return { cases: findList(data, ['cases', 'items']), nextPageToken: pick(data, ['nextPageToken']) };
};

// The client's cases: pages of the instance filtered to its Environment(s).
export const soarListCases = async (target: ISoarTarget, want: number): Promise<AnyRecord[]> => {
  const out: AnyRecord[] = [];
  let token: string | undefined;
  for (let page = 0; page < MAX_PAGES && out.length < want; page++) {
    const { cases, nextPageToken } = await soarCasePage(target, 200, token);
    out.push(...cases.filter((c) => inEnvironments(c, target.environments)));
    if (!nextPageToken || !cases.length) break;
    token = nextPageToken;
  }
  return out.slice(0, want);
};

export interface ISoarCase {
  detail: AnyRecord;
  alerts: AnyRecord[];
  comments: AnyRecord[];
  fullAlerts: AnyRecord[]; // alerts with entities and events (older API), when the instance answers it
  notes: string[];
}

// One case of the client, with its alerts, comments and events. A case of
// another Environment is refused, so one client never sees another's case.
export const soarGetCase = async (target: ISoarTarget, caseId: string): Promise<ISoarCase> => {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(caseId)) throw new SoarError('Invalid case ID.');
  const client = soarClient(target.baseUrl, target.appKey);
  const detail = (await get(client, `${V1}/cases/${caseId}`, `case ${caseId}`, { expand: 'tasks,tags' })) as AnyRecord;
  if (!inEnvironments(detail, target.environments)) {
    throw new SoarError(`Case ${caseId} is not in the SOAR Environment of ${target.customerName} (${target.environments.join(', ')}).`);
  }
  const notes: string[] = [];
  const [alerts, comments, full] = await Promise.all([
    get(client, `${V1}/cases/${caseId}/caseAlerts`, `the alerts of case ${caseId}`, { pageSize: 100 }).catch((e: Error) => {
      notes.push(e.message);
      return {};
    }),
    get(client, `${V1}/cases/${caseId}/caseComments`, `the comments of case ${caseId}`, { pageSize: 100 }).catch(() => ({})),
    get(client, `/api/external/v1/cases/GetCaseFullDetails/${caseId}`, `the events of case ${caseId}`, { getEntitiesData: true }).catch(() => null)
  ]);
  return {
    detail,
    alerts: findList(alerts, ['caseAlerts', 'alerts']),
    comments: findList(comments, ['caseComments', 'comments']),
    fullAlerts: full ? findList(full, ['alerts', 'cyberAlerts', 'alertCards']) : [],
    notes
  };
};

// Connection test: reads one page of cases and, if there is one, the older
// full-details endpoint, and lists the Environments seen.
export const testSoarInstance = async (id: string) => {
  const instance = await loadSoarInstance(id);
  try {
    const { cases } = await soarCasePage(instance, 50);
    const environments = [...new Set(cases.map(caseEnvironment).filter((e): e is string => !!e))].sort();
    let fullDetails: boolean | null = null;
    const first = cases[0] ? caseIdOf(cases[0]) : null;
    if (first) {
      fullDetails = await get(soarClient(instance.baseUrl, instance.appKey), `/api/external/v1/cases/GetCaseFullDetails/${first}`, 'case details', {
        getEntitiesData: true
      })
        .then(() => true)
        .catch(() => false);
    }
    const capabilities = { cases: true, fullDetails, environments, testedCases: cases.length };
    const message = `Connected. ${cases.length} recent case(s) read; Environments seen: ${environments.join(', ') || 'none'}; events endpoint ${
      fullDetails === null ? 'not tested (no case)' : fullDetails ? 'available' : 'not available'
    }.`;
    await prisma.soarInstances.update({
      where: { id },
      data: { lastTestedAt: new Date(), lastTestSuccess: true, lastTestMessage: message, capabilities: JSON.stringify(capabilities) }
    });
    return { message, ...capabilities };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Connection failed.';
    await prisma.soarInstances.update({ where: { id }, data: { lastTestedAt: new Date(), lastTestSuccess: false, lastTestMessage: message } });
    throw new SoarError(message);
  }
};

// ===== One entry point for case reads: SOAR first, else the SecOps MCP connection =====

export type CaseVia = 'soar' | 'mcp';

export const listClientCases = async (
  customerId: string,
  pageSize: number,
  filter?: string,
  choice: SecopsViaChoice = 'mcp'
): Promise<{ via: CaseVia; cases: AnyRecord[] }> => {
  const soar = await getSoarTarget(customerId);
  if (soar) return { via: 'soar', cases: await soarListCases(soar, pageSize) };
  const target = await getSecopsTargetVia(customerId, choice);
  const result = await callSecops(target, 'listCases', { pageSize, orderBy: 'CreateTime desc', ...(filter && { filter }) });
  return { via: 'mcp', cases: findList(result, ['cases', 'caseList', 'items']) };
};

export const getClientCase = async (
  customerId: string,
  caseId: string,
  choice: SecopsViaChoice = 'mcp'
): Promise<ISoarCase & { via: CaseVia }> => {
  const soar = await getSoarTarget(customerId);
  if (soar) return { via: 'soar', ...(await soarGetCase(soar, caseId)) };
  const target = await getSecopsTargetVia(customerId, choice);
  const notes: string[] = [];
  const [detail, alerts, comments] = await Promise.all([
    callSecops(target, 'getCase', { caseId, expand: 'tasks,tags' }),
    callSecops(target, 'listCaseAlerts', { caseId }).catch((error: Error) => {
      notes.push(error.message);
      return [];
    }),
    callSecops(target, 'listCaseComments', { caseId }).catch(() => [])
  ]);
  return {
    via: 'mcp',
    detail: (detail && typeof detail === 'object' ? detail : {}) as AnyRecord,
    alerts: Array.isArray(alerts) ? (alerts as AnyRecord[]) : findList(alerts, ['caseAlerts', 'alerts']),
    comments: findList(comments, ['caseComments', 'comments']),
    fullAlerts: [],
    notes
  };
};
