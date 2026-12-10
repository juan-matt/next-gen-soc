import { ApiError } from '@/utils/api-handler';
import { getCortexTenants, getS1Consoles, ICortexTenant, IS1Console } from '@/utils/integrations';
import prisma from '@/utils/prisma';
import prismaMdr from '@/utils/prisma/mdr';
import { customerMatcher } from '@/utils/soc-metrics';
import axios, { AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import crypto from 'node:crypto';
import 'server-only';

// EDR / MDR sources, read-only: SentinelOne (GET only) and Cortex XDR (only
// its read endpoints, which Cortex serves as POST). Nothing is changed in
// either console: no mitigation, no isolation, no status updates.

type AnyRecord = Record<string, unknown>;
export type MdrSource = 'sentinelone' | 'cortex';
export const MDR_SOURCE_LABEL: Record<MdrSource, string> = { sentinelone: 'SentinelOne', cortex: 'Cortex XDR' };

const get = (value: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((acc, key) => (acc && typeof acc === 'object' ? (acc as AnyRecord)[key] : undefined), value);
const str = (value: unknown, ...paths: string[]): string | null => {
  for (const path of paths) {
    const v = get(value, path);
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) {
      if (v.length) return v.map(String).join(', ');
      continue;
    }
    if (typeof v !== 'object') return String(v);
  }
  return null;
};
const isoOf = (value: unknown): string | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  const d = Number.isFinite(n) && String(value).trim() !== '' ? new Date(n < 1e12 ? n * 1000 : n) : new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const problem = (error: unknown, where: string): string => {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 401 || status === 403) return `${where}: the API token / key was refused (${status}).`;
    if (status) return `${where}: HTTP ${status}.`;
    return `${where}: ${error.code ?? error.message}.`;
  }
  return `${where}: ${error instanceof Error ? error.message : String(error)}`;
};

// ===== Clients with read-only guards =====

const s1Clients = new Map<string, AxiosInstance>();
export const s1Client = (c: IS1Console): AxiosInstance => {
  const cacheKey = `${c.id}|${c.url}|${c.token.slice(-6)}`;
  const hit = s1Clients.get(cacheKey);
  if (hit) return hit;
  const baseURL = /\/web\/api\//.test(c.url) ? `${c.url.replace(/\/+$/, '')}/` : `${c.url}/web/api/v2.1/`;
  const client = axios.create({
    baseURL,
    timeout: 60_000,
    maxRedirects: 0,
    headers: { Accept: 'application/json', Authorization: `${c.id.startsWith('env-') ? 'Bearer' : 'ApiToken'} ${c.token}` }
  });
  client.interceptors.request.use((config: InternalAxiosRequestConfig) => {
    if ((config.method ?? 'get').toLowerCase() !== 'get') throw new Error('SentinelOne is read-only in AgenticSOC (GET only).');
    return config;
  });
  s1Clients.set(cacheKey, client);
  return client;
};

// Cortex XDR read endpoints (POST is how Cortex serves searches).
const CORTEX_READS = ['incidents/get_incidents/', 'alerts/get_alerts_multi_events/', 'endpoints/get_endpoint/'];
export const cortexClient = (t: ICortexTenant): AxiosInstance => {
  const client = axios.create({ baseURL: `${t.url}/public_api/v1/`, timeout: 60_000, maxRedirects: 0 });
  client.interceptors.request.use((config: InternalAxiosRequestConfig) => {
    const method = (config.method ?? 'get').toLowerCase();
    const path = String(config.url ?? '').replace(/^\/+/, '');
    const allowed = (method === 'get' && path === 'healthcheck') || (method === 'post' && CORTEX_READS.includes(path));
    if (!allowed) throw new Error(`Cortex XDR is read-only in AgenticSOC: ${method.toUpperCase()} ${path} is not allowed.`);
    const headers: Record<string, string> = { 'x-xdr-auth-id': t.keyId, 'Content-Type': 'application/json', Accept: 'application/json' };
    if (t.level === 'advanced') {
      const nonce = crypto.randomBytes(48).toString('base64url').slice(0, 64);
      const timestamp = String(Date.now());
      headers['x-xdr-timestamp'] = timestamp;
      headers['x-xdr-nonce'] = nonce;
      headers.Authorization = crypto.createHash('sha256').update(t.key + nonce + timestamp).digest('hex');
    } else {
      headers.Authorization = t.key;
    }
    for (const [k, v] of Object.entries(headers)) config.headers.set(k, v);
    return config;
  });
  return client;
};

// ===== Connection tests =====

export const testS1 = async (c: IS1Console): Promise<string> => {
  try {
    const { data } = await s1Client(c).get('sites', { params: { limit: 1 } });
    const total = Number(get(data, 'pagination.totalItems'));
    return `Connected to ${c.name}${Number.isFinite(total) ? `: ${total} site(s) visible` : ''}.`;
  } catch (error) {
    throw new ApiError(400, problem(error, c.name));
  }
};

export const testCortex = async (t: ICortexTenant): Promise<string> => {
  try {
    const { data } = await cortexClient(t).post('incidents/get_incidents/', { request_data: { search_from: 0, search_to: 1 } });
    const total = Number(get(data, 'reply.total_count'));
    return `Connected to ${t.name}${Number.isFinite(total) ? `: ${total} incident(s)` : ''}.`;
  } catch (error) {
    throw new ApiError(400, problem(error, t.name));
  }
};

// ===== Which console / tenant holds each AgenticSOC client =====

export interface IMdrScope {
  source: MdrSource;
  customerId: string | null;
  clientName: string;
  sourceName: string; // console / tenant name
  s1?: { console: IS1Console; siteIds: string[] };
  cortex?: ICortexTenant;
}

export const mdrScopes = async (customerId?: string | null): Promise<{ scopes: IMdrScope[]; notes: string[] }> => {
  const notes: string[] = [];
  const scopes: IMdrScope[] = [];
  const [consoles, tenants, match, customers] = await Promise.all([
    getS1Consoles(),
    getCortexTenants(),
    customerMatcher(),
    prisma.customers.findMany({ select: { id: true, name: true }, where: { deletedAt: null } })
  ]);
  const nameOf = new Map(customers.map((c) => [c.id, c.name]));

  if (consoles.length) {
    const mdrCustomers = await prismaMdr.customers
      .findMany({ where: { deletedAt: null }, include: { customerSites: { where: { deletedAt: null } } } })
      .catch((error: unknown) => {
        notes.push(`MDR > Customer could not be read: ${error instanceof Error ? error.message : String(error)}`);
        return [];
      });
    for (const m of mdrCustomers) {
      const id = match(m.code) ?? match(m.name);
      if (customerId && id !== customerId) continue;
      const con = consoles.find((c) => c.region.toUpperCase() === m.region.toUpperCase());
      if (!con) {
        notes.push(`${m.name}: no SentinelOne console for region ${m.region} (Admin > Integrations > EDR / MDR).`);
        continue;
      }
      const siteIds = m.customerSites.map((s) => s.siteId).filter(Boolean);
      if (!siteIds.length) continue;
      scopes.push({ source: 'sentinelone', customerId: id, clientName: id ? nameOf.get(id) ?? m.name : m.name, sourceName: con.name, s1: { console: con, siteIds } });
    }
  }
  for (const t of tenants) {
    if (customerId && t.customerId !== customerId) continue;
    scopes.push({
      source: 'cortex',
      customerId: t.customerId,
      clientName: (t.customerId && nameOf.get(t.customerId)) || t.name,
      sourceName: t.name,
      cortex: t
    });
  }
  return { scopes, notes };
};

// ===== Alerts (SentinelOne threats, Cortex XDR incidents) =====

export interface IMdrAlert {
  key: string; // source:id
  source: MdrSource;
  id: string;
  customerId: string | null;
  clientName: string;
  sourceName: string;
  time: string | null;
  title: string;
  severity: string | null; // low | medium | high | critical
  status: string | null;
  verdict: string | null;
  hosts: string[];
  users: string[];
  ips: string[];
  hashes: string[];
  detail: string | null; // file path, classification, alert count...
  url: string | null; // link to the console
  raw: AnyRecord;
}

const S1_SEVERITY: Record<string, string> = { malicious: 'high', suspicious: 'medium' };

const s1Threat = (scope: IMdrScope, t: AnyRecord): IMdrAlert => {
  const id = str(t, 'id') ?? '';
  const sha = str(t, 'threatInfo.sha256', 'threatInfo.sha1', 'threatInfo.md5');
  const classification = str(t, 'threatInfo.classification');
  const path = str(t, 'threatInfo.filePath');
  const mitigation = str(t, 'threatInfo.mitigationStatus');
  return {
    key: `sentinelone:${id}`,
    source: 'sentinelone',
    id,
    customerId: scope.customerId,
    clientName: scope.clientName,
    sourceName: scope.sourceName,
    time: isoOf(str(t, 'threatInfo.createdAt', 'createdAt')),
    title: str(t, 'threatInfo.threatName') ?? `Threat ${id}`,
    severity: S1_SEVERITY[(str(t, 'threatInfo.confidenceLevel') ?? '').toLowerCase()] ?? null,
    status: str(t, 'threatInfo.incidentStatus'),
    verdict: str(t, 'threatInfo.analystVerdict'),
    hosts: [str(t, 'agentRealtimeInfo.agentComputerName', 'agentDetectionInfo.agentComputerName')].filter((x): x is string => !!x),
    users: [str(t, 'threatInfo.processUser', 'agentDetectionInfo.agentLastLoggedInUserName')].filter((x): x is string => !!x),
    ips: [str(t, 'agentDetectionInfo.agentIpV4', 'agentRealtimeInfo.agentIpV4')]
      .filter((x): x is string => !!x)
      .flatMap((x) => x.split(',').map((v) => v.trim()))
      .filter(Boolean),
    hashes: sha ? [sha] : [],
    detail: [classification, path, mitigation ? `mitigation: ${mitigation}` : null].filter(Boolean).join(' · ') || null,
    url: null,
    raw: t
  };
};

const cortexIncident = (scope: IMdrScope, i: AnyRecord): IMdrAlert => {
  const id = str(i, 'incident_id') ?? '';
  const hosts = (Array.isArray(i.hosts) ? (i.hosts as unknown[]) : []).map((h) => String(h).split(':')[0]).filter(Boolean);
  const users = (Array.isArray(i.users) ? (i.users as unknown[]) : []).map(String).filter(Boolean);
  const alerts = str(i, 'alert_count');
  const sources = str(i, 'incident_sources');
  return {
    key: `cortex:${id}`,
    source: 'cortex',
    id,
    customerId: scope.customerId,
    clientName: scope.clientName,
    sourceName: scope.sourceName,
    time: isoOf(i.creation_time),
    title: str(i, 'incident_name', 'description') ?? `Incident ${id}`,
    severity: str(i, 'severity'),
    status: str(i, 'status'),
    verdict: str(i, 'resolve_comment'),
    hosts,
    users,
    ips: [],
    hashes: [],
    detail: [alerts ? `${alerts} alert(s)` : null, sources].filter(Boolean).join(' · ') || null,
    url: str(i, 'xdr_url'),
    raw: i
  };
};

const fetchS1Threats = async (scope: IMdrScope, since: Date, max: number): Promise<IMdrAlert[]> => {
  const { console: con, siteIds } = scope.s1!;
  const out: IMdrAlert[] = [];
  let cursor: string | null = null;
  do {
    const { data }: { data: unknown } = await s1Client(con).get('threats', {
      params: {
        siteIds: siteIds.join(','),
        createdAt__gte: since.toISOString(),
        sortBy: 'createdAt',
        sortOrder: 'desc',
        limit: 100,
        ...(cursor ? { cursor } : {})
      }
    });
    out.push(...((get(data, 'data') as AnyRecord[] | undefined) ?? []).map((t) => s1Threat(scope, t)));
    cursor = (get(data, 'pagination.nextCursor') as string | null) ?? null;
  } while (cursor && out.length < max);
  return out.slice(0, max);
};

const fetchCortexIncidents = async (scope: IMdrScope, since: Date, max: number): Promise<IMdrAlert[]> => {
  const out: IMdrAlert[] = [];
  for (let from = 0; from < max; from += 100) {
    const { data } = await cortexClient(scope.cortex!).post('incidents/get_incidents/', {
      request_data: {
        filters: [{ field: 'creation_time', operator: 'gte', value: since.getTime() }],
        search_from: from,
        search_to: Math.min(from + 100, max),
        sort: { field: 'creation_time', keyword: 'desc' }
      }
    });
    const page = (get(data, 'reply.incidents') as AnyRecord[] | undefined) ?? [];
    out.push(...page.map((i) => cortexIncident(scope, i)));
    if (page.length < 100) break;
  }
  return out;
};

export const listMdrAlerts = async (opts: { customerId?: string | null; source?: MdrSource | null; days: number }) => {
  const { scopes, notes } = await mdrScopes(opts.customerId);
  const since = new Date(Date.now() - opts.days * 86_400_000);
  const alerts: IMdrAlert[] = [];
  await Promise.all(
    scopes
      .filter((s) => !opts.source || s.source === opts.source)
      .map(async (scope) => {
        try {
          alerts.push(...(scope.source === 'sentinelone' ? await fetchS1Threats(scope, since, 500) : await fetchCortexIncidents(scope, since, 500)));
        } catch (error) {
          notes.push(problem(error, `${MDR_SOURCE_LABEL[scope.source]} ${scope.sourceName} (${scope.clientName})`));
        }
      })
  );
  alerts.sort((a, b) => (b.time ?? '').localeCompare(a.time ?? ''));
  return { alerts, notes, sources: scopes.length };
};

// One alert again, for the AI triage (so the browser cannot send made-up data).
export const getMdrAlert = async (source: MdrSource, id: string, customerId: string | null): Promise<IMdrAlert> => {
  const { scopes } = await mdrScopes(customerId);
  for (const scope of scopes.filter((s) => s.source === source)) {
    try {
      if (source === 'sentinelone') {
        const { data } = await s1Client(scope.s1!.console).get('threats', { params: { ids: id, siteIds: scope.s1!.siteIds.join(',') } });
        const t = ((get(data, 'data') as AnyRecord[] | undefined) ?? [])[0];
        if (t) return s1Threat(scope, t);
      } else {
        const { data } = await cortexClient(scope.cortex!).post('incidents/get_incidents/', {
          request_data: { filters: [{ field: 'incident_id_list', operator: 'in', value: [id] }], search_from: 0, search_to: 1 }
        });
        const i = ((get(data, 'reply.incidents') as AnyRecord[] | undefined) ?? [])[0];
        if (i) return cortexIncident(scope, i);
      }
    } catch (error) {
      throw new ApiError(400, problem(error, `${MDR_SOURCE_LABEL[source]} ${scope.sourceName}`));
    }
  }
  throw new ApiError(404, `${MDR_SOURCE_LABEL[source]} alert ${id} was not found for this client.`);
};

// ===== Agents (health and coverage) =====

export interface IMdrAgent {
  source: MdrSource;
  id: string;
  customerId: string | null;
  clientName: string;
  sourceName: string;
  host: string;
  os: string | null;
  version: string | null;
  lastSeen: string | null;
  online: boolean;
  ips: string[];
  site: string | null;
  issues: string[];
}

const OFFLINE_DAYS = 7;
const versionParts = (v: string | null): number[] => (v ?? '').split(/[.\-]/).map((x) => Number.parseInt(x, 10) || 0);
const compareVersion = (a: string | null, b: string | null): number => {
  const pa = versionParts(a);
  const pb = versionParts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
};
const staleIssue = (lastSeen: string | null): string | null => {
  if (!lastSeen) return null;
  const days = Math.floor((Date.now() - Date.parse(lastSeen)) / 86_400_000);
  return days >= OFFLINE_DAYS ? `Not seen for ${days} days` : null;
};

const s1Agent = (scope: IMdrScope, a: AnyRecord): IMdrAgent => {
  const lastSeen = isoOf(a.lastActiveDate);
  const online = String(a.networkStatus ?? '').toLowerCase() === 'connected';
  const issues: string[] = [];
  if (a.isDecommissioned === true) issues.push('Decommissioned');
  if (a.isActive === false || !online) issues.push('Offline');
  const stale = staleIssue(lastSeen);
  if (stale) issues.push(stale);
  if (a.isUpToDate === false) issues.push('Agent out of date');
  if (String(a.mitigationMode ?? '').toLowerCase() === 'detect') issues.push('Detect only (no protection)');
  if (a.infected === true || Number(a.activeThreats) > 0) issues.push(`Active threats: ${Number(a.activeThreats) || 1}`);
  const op = String(a.operationalState ?? '').toLowerCase();
  if (op && op !== 'na') issues.push(`Operational state: ${a.operationalState}`);
  const actions = Array.isArray(a.userActionsNeeded) ? (a.userActionsNeeded as unknown[]).map(String).filter(Boolean) : [];
  if (actions.length) issues.push(`Action needed: ${actions.join(', ')}`);
  return {
    source: 'sentinelone',
    id: str(a, 'uuid', 'id') ?? '',
    customerId: scope.customerId,
    clientName: scope.clientName,
    sourceName: scope.sourceName,
    host: str(a, 'computerName') ?? '',
    os: str(a, 'osName', 'osType'),
    version: str(a, 'agentVersion'),
    lastSeen,
    online,
    ips: [str(a, 'lastIpToMgmt', 'externalIp')].filter((x): x is string => !!x),
    site: str(a, 'siteName'),
    issues
  };
};

const cortexAgent = (scope: IMdrScope, e: AnyRecord, newest: string | null): IMdrAgent => {
  const lastSeen = isoOf(e.last_seen);
  const status = String(e.endpoint_status ?? '').toUpperCase();
  const protection = String(e.operational_status ?? '').toUpperCase();
  const version = str(e, 'endpoint_version');
  const issues: string[] = [];
  if (status && status !== 'CONNECTED') issues.push(status === 'UNINSTALLED' ? 'Uninstalled' : status === 'LOST' ? 'Lost' : 'Offline');
  const stale = staleIssue(lastSeen);
  if (stale) issues.push(stale);
  if (protection && protection !== 'PROTECTED') issues.push(protection === 'UNPROTECTED' ? 'Unprotected' : 'Partially protected');
  if (newest && version && compareVersion(version, newest) < 0) issues.push(`Older than the newest agent in the tenant (${newest})`);
  return {
    source: 'cortex',
    id: str(e, 'endpoint_id', 'agent_id') ?? '',
    customerId: scope.customerId,
    clientName: scope.clientName,
    sourceName: scope.sourceName,
    host: str(e, 'endpoint_name', 'host_name') ?? '',
    os: str(e, 'os_type', 'platform'),
    version,
    lastSeen,
    online: status === 'CONNECTED',
    ips: (Array.isArray(e.ip) ? (e.ip as unknown[]) : [e.ip]).filter(Boolean).map(String),
    site: str(e, 'group_name'),
    issues
  };
};

const fetchS1Agents = async (scope: IMdrScope): Promise<IMdrAgent[]> => {
  const out: IMdrAgent[] = [];
  let cursor: string | null = null;
  do {
    const { data }: { data: unknown } = await s1Client(scope.s1!.console).get('agents', {
      params: { siteIds: scope.s1!.siteIds.join(','), limit: 1000, ...(cursor ? { cursor } : {}) }
    });
    out.push(...((get(data, 'data') as AnyRecord[] | undefined) ?? []).map((a) => s1Agent(scope, a)));
    cursor = (get(data, 'pagination.nextCursor') as string | null) ?? null;
  } while (cursor && out.length < 20_000);
  return out;
};

const fetchCortexAgents = async (scope: IMdrScope): Promise<IMdrAgent[]> => {
  const raw: AnyRecord[] = [];
  for (let from = 0; from < 20_000; from += 100) {
    const { data } = await cortexClient(scope.cortex!).post('endpoints/get_endpoint/', {
      request_data: { search_from: from, search_to: from + 100, filters: [] }
    });
    const page = (get(data, 'reply.endpoints') as AnyRecord[] | undefined) ?? [];
    raw.push(...page);
    if (page.length < 100) break;
  }
  const newest = raw.map((e) => str(e, 'endpoint_version')).reduce<string | null>((m, v) => (v && (!m || compareVersion(v, m) > 0) ? v : m), null);
  return raw.map((e) => cortexAgent(scope, e, newest));
};

export const listMdrAgents = async (opts: { customerId?: string | null; source?: MdrSource | null }) => {
  const { scopes, notes } = await mdrScopes(opts.customerId);
  const agents: IMdrAgent[] = [];
  await Promise.all(
    scopes
      .filter((s) => !opts.source || s.source === opts.source)
      .map(async (scope) => {
        try {
          agents.push(...(scope.source === 'sentinelone' ? await fetchS1Agents(scope) : await fetchCortexAgents(scope)));
        } catch (error) {
          notes.push(problem(error, `${MDR_SOURCE_LABEL[scope.source]} ${scope.sourceName} (${scope.clientName})`));
        }
      })
  );
  agents.sort((a, b) => b.issues.length - a.issues.length || a.host.localeCompare(b.host));
  return { agents, notes, sources: scopes.length };
};

// AgenticSOC clients that have an MDR source (for the client pickers).
export const mdrClients = async (): Promise<{ id: string; name: string }[]> => {
  const { scopes } = await mdrScopes(null);
  const seen = new Map<string, string>();
  for (const s of scopes) if (s.customerId && !seen.has(s.customerId)) seen.set(s.customerId, s.clientName);
  return [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
};

// Short host name for matching (FQDN and case removed).
export const hostKey = (value: string | null | undefined): string => (value ?? '').trim().toLowerCase().split('.')[0];
