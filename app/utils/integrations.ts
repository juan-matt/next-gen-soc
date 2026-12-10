import { ApiError } from '@/utils/api-handler';
import { insecureUrlReason } from '@/utils/secure-url';
import { decrypt, encrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import axios, { AxiosInstance } from 'axios';
import https from 'node:https';
import { DEFAULT_TRIAGE_INSTRUCTIONS } from '@/utils/triage-prompt';
import 'server-only';
import { cleanEntityOrder, EntityOrderKey, EntityOrderMode, IocCheckMode } from '@/utils/triage-order';
import type { SecopsViaChoice } from '@/utils/secops-mcp';
import type { ITriageAutoState } from '@/utils/triage-auto';

// Connections to outside services, set in Admin > Integrations and stored in
// integration_settings. Secrets are stored encrypted and never sent to the
// browser. Jira falls back to JIRA_URL / JIRA_USERNAME / JIRA_KEY when
// nothing is saved yet.

// builtin: the SearXNG container in the AgenticSOC stack (SEARXNG_URL), the default.
export type WebSearchProvider = 'builtin' | 'tavily' | 'brave' | 'searxng';
export const WEB_SEARCH_PROVIDERS: WebSearchProvider[] = ['builtin', 'tavily', 'brave', 'searxng'];

export interface IJiraConfig {
  url: string;
  username: string;
  apiKey: string;
  source: 'settings' | 'environment';
}

export interface IWebSearchConfig {
  provider: WebSearchProvider;
  apiKey: string;
  url: string;
}

interface IStoredJira {
  url?: string;
  username?: string;
  apiKey?: string; // encrypted
}
interface IStoredWebSearch {
  provider?: WebSearchProvider;
  apiKey?: string; // encrypted
  url?: string;
}

const CACHE_MS = 30_000;
const cache = new Map<string, { at: number; value: unknown }>();

const readStored = async <T>(id: string): Promise<T | null> => {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as T | null;
  const row = await prisma.integrationSettings.findUnique({ where: { id } });
  let value: T | null = null;
  try {
    value = row ? (JSON.parse(row.config) as T) : null;
  } catch {
    value = null;
  }
  cache.set(id, { at: Date.now(), value });
  return value;
};

const writeStored = async (id: string, config: object, userId: string | null): Promise<void> => {
  const data = { config: JSON.stringify(config), updatedById: userId };
  await prisma.integrationSettings.upsert({ where: { id }, create: { id, ...data }, update: data });
  cache.delete(id);
};

const safeDecrypt = (value: string | undefined): string => {
  if (!value) return '';
  try {
    return decrypt(value);
  } catch {
    return '';
  }
};

// A URL that will receive a credential: https, or http only for an internal host.
export const checkSecureUrl = (raw: string, label: string): string => {
  const reason = insecureUrlReason(raw, label);
  if (reason) throw new ApiError(400, reason);
  return raw;
};

// A full http(s) URL from a form, or a 400 error.
export const checkHttpUrl = (raw: string, label: string): string => {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error();
    return raw;
  } catch {
    throw new ApiError(400, `${label} must be a full http(s) URL.`);
  }
};

// ===== Jira =====

export const normaliseJiraUrl = (raw: string): string => raw.trim().replace(/\/+$/, '');

export const getJiraConfig = async (): Promise<IJiraConfig | null> => {
  const stored = await readStored<IStoredJira>('jira');
  // Once saved in the admin page, the environment is no longer used.
  if (stored) {
    const apiKey = safeDecrypt(stored.apiKey);
    return stored.url && stored.username && apiKey
      ? { url: normaliseJiraUrl(stored.url), username: stored.username, apiKey, source: 'settings' }
      : null;
  }
  const { JIRA_URL, JIRA_USERNAME, JIRA_KEY } = process.env;
  return JIRA_URL && JIRA_USERNAME && JIRA_KEY
    ? { url: normaliseJiraUrl(JIRA_URL), username: JIRA_USERNAME, apiKey: JIRA_KEY, source: 'environment' }
    : null;
};

export const jiraConfigured = async (): Promise<boolean> => !!(await getJiraConfig());

export const jiraAxios = (config: Pick<IJiraConfig, 'url' | 'username' | 'apiKey'>, timeout = 30_000): AxiosInstance =>
  axios.create({
    baseURL: `${config.url}/`,
    timeout,
    headers: {
      Accept: 'application/json',
      Authorization: `Basic ${Buffer.from(`${config.username}:${config.apiKey}`).toString('base64')}`
    }
  });

// Axios client for the configured Jira; throws when Jira is not set up.
export const jiraClient = async (timeout?: number): Promise<{ client: AxiosInstance; url: string }> => {
  const config = await getJiraConfig();
  if (!config) throw new Error('Jira is not connected. Set it up in Admin > Integrations.');
  return { client: jiraAxios(config, timeout), url: config.url };
};

// What the admin page shows (never the key).
export const jiraSettingsView = async () => {
  const stored = await readStored<IStoredJira>('jira');
  const env = !!(process.env.JIRA_URL && process.env.JIRA_USERNAME && process.env.JIRA_KEY);
  return {
    url: stored?.url ?? (stored ? '' : (process.env.JIRA_URL ?? '')),
    username: stored?.username ?? (stored ? '' : (process.env.JIRA_USERNAME ?? '')),
    hasKey: stored ? !!stored.apiKey : env,
    source: stored?.url ? 'settings' : !stored && env ? 'environment' : 'none'
  };
};

// apiKey: undefined keeps the stored key, '' clears it.
export const saveJiraSettings = async (
  input: { url: string; username: string; apiKey?: string },
  userId: string | null
): Promise<void> => {
  const stored = (await readStored<IStoredJira>('jira')) ?? {};
  const url = normaliseJiraUrl(input.url);
  // A kept token stays with the Jira it was given for: a new URL needs it again.
  const fromEnv = !stored.url && !stored.apiKey;
  const previousUrl = normaliseJiraUrl((fromEnv ? process.env.JIRA_URL : stored.url) ?? '');
  const previousKey = fromEnv ? (process.env.JIRA_KEY ? encrypt(process.env.JIRA_KEY) : undefined) : stored.apiKey;
  const keptKey = url && url === previousUrl ? previousKey : undefined;
  await writeStored(
    'jira',
    {
      url,
      username: input.username.trim(),
      apiKey: input.apiKey === undefined ? keptKey : input.apiKey ? encrypt(input.apiKey) : undefined
    },
    userId
  );
};

// ===== Web search =====

export const builtinSearchConfig = (): IWebSearchConfig | null => {
  const url = (process.env.SEARXNG_URL ?? '').trim().replace(/\/+$/, '');
  return url ? { provider: 'builtin', apiKey: '', url } : null;
};

// The backend chosen in Admin > Integrations, else the built-in SearXNG.
export const getWebSearchConfig = async (): Promise<IWebSearchConfig | null> => {
  const stored = await readStored<IStoredWebSearch>('web-search');
  const provider = stored?.provider ?? 'builtin';
  if (provider !== 'builtin' && WEB_SEARCH_PROVIDERS.includes(provider)) {
    const config = { provider, apiKey: safeDecrypt(stored?.apiKey), url: (stored?.url ?? '').trim().replace(/\/+$/, '') };
    if (provider === 'searxng' ? config.url : config.apiKey) return config;
  }
  return builtinSearchConfig();
};

export const webSearchSettingsView = async () => {
  const stored = await readStored<IStoredWebSearch>('web-search');
  const provider = stored?.provider && WEB_SEARCH_PROVIDERS.includes(stored.provider) ? stored.provider : 'builtin';
  return { provider, url: stored?.url ?? '', hasKey: !!stored?.apiKey, builtinAvailable: !!builtinSearchConfig() };
};

export const saveWebSearchSettings = async (
  input: { provider: WebSearchProvider; url: string; apiKey?: string },
  userId: string | null
): Promise<void> => {
  const stored = (await readStored<IStoredWebSearch>('web-search')) ?? {};
  // A key belongs to one provider: switching provider without a new key drops it.
  // It also stays with the URL it was given for.
  const keepKey = input.provider === stored.provider && input.url.trim() === (stored.url ?? '') ? stored.apiKey : undefined;
  await writeStored(
    'web-search',
    {
      provider: input.provider,
      url: input.url.trim(),
      apiKey: input.apiKey === undefined ? keepKey : input.apiKey ? encrypt(input.apiKey) : undefined
    },
    userId
  );
};

// ===== AbuseIPDB =====

interface IStoredAbuseIpdb {
  apiKey?: string; // encrypted
}

export const ABUSEIPDB_URL = 'https://api.abuseipdb.com/api/v2';

export const getAbuseIpdbKey = async (): Promise<string | null> => {
  const stored = await readStored<IStoredAbuseIpdb>('abuseipdb');
  return safeDecrypt(stored?.apiKey) || null;
};

export const abuseIpdbSettingsView = async () => {
  const stored = await readStored<IStoredAbuseIpdb>('abuseipdb');
  return { hasKey: !!stored?.apiKey };
};

// apiKey: undefined keeps the stored key, '' removes it.
export const saveAbuseIpdbSettings = async (input: { apiKey?: string }, userId: string | null): Promise<void> => {
  const stored = (await readStored<IStoredAbuseIpdb>('abuseipdb')) ?? {};
  await writeStored(
    'abuseipdb',
    { apiKey: input.apiKey === undefined ? stored.apiKey : input.apiKey ? encrypt(input.apiKey) : undefined },
    userId
  );
};

export const abuseIpdbAxios = (apiKey: string, timeout = 20_000): AxiosInstance =>
  axios.create({ baseURL: `${ABUSEIPDB_URL}/`, timeout, headers: { Accept: 'application/json', Key: apiKey } });

// ===== abuse.ch (URLhaus, ThreatFox) =====
// The public file exports were retired; the APIs need a free Auth-Key from
// https://auth.abuse.ch/. Without it the Threat Feeds skip URLhaus and ThreatFox.

interface IStoredAbuseCh {
  apiKey?: string; // encrypted
}

export const getAbuseChKey = async (): Promise<string | null> => {
  const stored = await readStored<IStoredAbuseCh>('abusech');
  return safeDecrypt(stored?.apiKey) || null;
};

export const abuseChSettingsView = async () => {
  const stored = await readStored<IStoredAbuseCh>('abusech');
  return { hasKey: !!stored?.apiKey };
};

export const saveAbuseChSettings = async (input: { apiKey?: string }, userId: string | null): Promise<void> => {
  const stored = (await readStored<IStoredAbuseCh>('abusech')) ?? {};
  await writeStored(
    'abusech',
    { apiKey: input.apiKey === undefined ? stored.apiKey : input.apiKey ? encrypt(input.apiKey) : undefined },
    userId
  );
};

// ===== MISP =====

export interface IMispConfig {
  url: string;
  apiKey: string;
  verifyTls: boolean;
}

// Pulling MISP events into Threat Intel as articles.
export interface IMispImport {
  enabled: boolean;
  days: number; // events published in the last N days
  tags: string[]; // when set, every event with one of these tags is kept
}

interface IStoredMisp {
  url?: string;
  apiKey?: string; // encrypted
  verifyTls?: boolean;
  import?: Partial<IMispImport>;
}

const mispImportOf = (stored: IStoredMisp | null): IMispImport => ({
  enabled: stored?.import?.enabled === true,
  days: Math.min(Math.max(Math.round(stored?.import?.days ?? 7), 1), 90),
  tags: (stored?.import?.tags ?? []).filter(Boolean).slice(0, 50)
});

export const getMispImport = async (): Promise<IMispImport> => mispImportOf(await readStored<IStoredMisp>('misp'));

export const normaliseMispUrl = (raw: string): string => raw.trim().replace(/\/+$/, '');

export const getMispConfig = async (): Promise<IMispConfig | null> => {
  const stored = await readStored<IStoredMisp>('misp');
  const apiKey = safeDecrypt(stored?.apiKey);
  return stored?.url && apiKey ? { url: normaliseMispUrl(stored.url), apiKey, verifyTls: stored.verifyTls !== false } : null;
};

export const mispSettingsView = async () => {
  const stored = await readStored<IStoredMisp>('misp');
  return { url: stored?.url ?? '', hasKey: !!stored?.apiKey, verifyTls: stored?.verifyTls !== false, import: mispImportOf(stored) };
};

// A kept key stays with the MISP it was given for: a new URL needs it again.
export const saveMispSettings = async (
  input: { url: string; apiKey?: string; verifyTls: boolean; import: IMispImport },
  userId: string | null
): Promise<void> => {
  const stored = (await readStored<IStoredMisp>('misp')) ?? {};
  const url = normaliseMispUrl(input.url);
  const keptKey = url && url === normaliseMispUrl(stored.url ?? '') ? stored.apiKey : undefined;
  await writeStored(
    'misp',
    {
      url,
      verifyTls: input.verifyTls,
      import: mispImportOf({ import: input.import }),
      apiKey: input.apiKey === undefined ? keptKey : input.apiKey ? encrypt(input.apiKey) : undefined
    },
    userId
  );
};

// MISP is often self-hosted with its own certificate: verifyTls false skips the check.
export const mispAxios = (config: IMispConfig, timeout = 20_000): AxiosInstance =>
  axios.create({
    baseURL: `${config.url}/`,
    timeout,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: config.apiKey },
    httpsAgent: config.verifyTls ? undefined : new https.Agent({ rejectUnauthorized: false })
  });

// ===== AI alert triage (SecOps playbook) =====

export interface ITriageSettings {
  instructions: string; // the prompt; CASE_DATA is appended to it
  windowHours: number; // searched before and after the alert time
  maxEntities: number;
  entityOrderMode: EntityOrderMode; // 'custom' (default) or 'by-alert'
  entityOrder: EntityOrderKey[]; // the custom order, also the fallback of 'by-alert'
  iocCheckMode: IocCheckMode; // IOC check of external IPs, domains, URLs: 'quick' (default) or 'deep'
}

export const getTriageSettings = async (): Promise<ITriageSettings> => {
  const stored = await readStored<Partial<ITriageSettings>>('triage');
  return {
    instructions: stored?.instructions?.trim() || DEFAULT_TRIAGE_INSTRUCTIONS,
    windowHours: Math.min(Math.max(Number(stored?.windowHours) || 24, 1), 168),
    maxEntities: Math.min(Math.max(Number(stored?.maxEntities) || 10, 1), 25),
    entityOrderMode: stored?.entityOrderMode === 'by-alert' ? 'by-alert' : 'custom',
    entityOrder: cleanEntityOrder(stored?.entityOrder),
    iocCheckMode: stored?.iocCheckMode === 'deep' ? 'deep' : 'quick'
  };
};

export const saveTriageSettings = async (input: Partial<ITriageSettings>, userId: string | null): Promise<ITriageSettings> => {
  const current = await getTriageSettings();
  const instructions =
    typeof input.instructions === 'string' ? input.instructions.trim().slice(0, 80_000) : current.instructions;
  await writeStored(
    'triage',
    {
      instructions: instructions === DEFAULT_TRIAGE_INSTRUCTIONS.trim() ? '' : instructions,
      windowHours: Math.min(Math.max(Number(input.windowHours ?? current.windowHours) || 24, 1), 168),
      maxEntities: Math.min(Math.max(Number(input.maxEntities ?? current.maxEntities) || 10, 1), 25),
      entityOrderMode: (input.entityOrderMode ?? current.entityOrderMode) === 'by-alert' ? 'by-alert' : 'custom',
      entityOrder: cleanEntityOrder(input.entityOrder ?? current.entityOrder),
      iocCheckMode: (input.iocCheckMode ?? current.iocCheckMode) === 'deep' ? 'deep' : 'quick'
    },
    userId
  );
  return getTriageSettings();
};

// ===== Automatic triage (Playbook tab > Run mode) =====

export type TriageAutoSeverity = 'any' | 'low' | 'medium' | 'high' | 'critical';
const AUTO_SEVERITIES: TriageAutoSeverity[] = ['any', 'low', 'medium', 'high', 'critical'];

export interface ITriageAutoConfig {
  mode: 'manual' | 'auto'; // manual (default): triage only from the playbook or the Analyse button
  source: 'alerts' | 'cases';
  customerIds: string[];
  intervalMinutes: number;
  minSeverity: TriageAutoSeverity;
  maxPerRun: number; // per client per check
  via: SecopsViaChoice;
  enabledAt: string | null; // only alerts / cases created after this are triaged
}

const cleanAutoConfig = (raw: Partial<ITriageAutoConfig> | null | undefined): ITriageAutoConfig => ({
  mode: raw?.mode === 'auto' ? 'auto' : 'manual',
  source: raw?.source === 'cases' ? 'cases' : 'alerts',
  customerIds: Array.isArray(raw?.customerIds)
    ? [...new Set(raw.customerIds.filter((id): id is string => typeof id === 'string' && /^[a-z0-9]{20,30}$/i.test(id)))].slice(0, 100)
    : [],
  intervalMinutes: Math.min(Math.max(Math.round(Number(raw?.intervalMinutes) || 15), 5), 240),
  minSeverity: AUTO_SEVERITIES.includes(raw?.minSeverity as TriageAutoSeverity) ? (raw?.minSeverity as TriageAutoSeverity) : 'high',
  maxPerRun: Math.min(Math.max(Math.round(Number(raw?.maxPerRun) || 5), 1), 20),
  via: raw?.via === 'mcp' || raw?.via === 'api' ? raw.via : 'auto',
  enabledAt: typeof raw?.enabledAt === 'string' && !Number.isNaN(Date.parse(raw.enabledAt)) ? raw.enabledAt : null
});

export const getTriageAutoConfig = async (): Promise<ITriageAutoConfig> =>
  cleanAutoConfig(await readStored<Partial<ITriageAutoConfig>>('triage-auto'));

export const saveTriageAutoConfig = async (input: Partial<ITriageAutoConfig>, userId: string | null): Promise<ITriageAutoConfig> => {
  const current = await getTriageAutoConfig();
  const next = cleanAutoConfig({ ...current, ...input, enabledAt: current.enabledAt });
  // Switching to automatic starts from now: the backlog is not triaged.
  next.enabledAt = next.mode === 'auto' ? (current.mode === 'auto' && current.enabledAt ? current.enabledAt : new Date().toISOString()) : null;
  await writeStored('triage-auto', next, userId);
  return next;
};

export const readTriageAutoState = async (): Promise<ITriageAutoState> => {
  const row = await prisma.integrationSettings.findUnique({ where: { id: 'triage-auto-state' } });
  try {
    const parsed = row ? (JSON.parse(row.config) as Partial<ITriageAutoState>) : {};
    return { lastRunAt: parsed.lastRunAt ?? null, lastRun: parsed.lastRun ?? null };
  } catch {
    return { lastRunAt: null, lastRun: null };
  }
};

export const writeTriageAutoState = (state: ITriageAutoState): Promise<void> => writeStored('triage-auto-state', state, null);

// ===== EDR / MDR: SentinelOne consoles and Cortex XDR tenants (read-only) =====

export interface IS1Console {
  id: string;
  name: string;
  region: string; // the code MDR > Customer uses (e.g. APNE, APSE)
  url: string; // https://<console>.sentinelone.net
  token: string; // decrypted (server only)
}

export interface ICortexTenant {
  id: string;
  name: string;
  customerId: string | null; // AgenticSOC client of this tenant
  url: string; // API URL: https://api-<tenant>.xdr.<region>.paloaltonetworks.com
  keyId: string;
  key: string; // decrypted (server only)
  level: 'standard' | 'advanced';
}

interface IStoredMdr {
  s1?: { id: string; name: string; region: string; url: string; token: string }[];
  cortex?: { id: string; name: string; customerId: string | null; url: string; keyId: string; key: string; level: string }[];
}

const mdrId = (): string => Math.random().toString(36).slice(2, 12);
const originOf = (raw: string, label: string): string => {
  const value = raw.trim();
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    if (url.protocol !== 'https:') throw new Error();
    return url.origin;
  } catch {
    throw new ApiError(400, `${label} must be an https URL.`);
  }
};

// Stored consoles + the old env settings (MDR_APNE_* / MDR_APSE_*) as fallback.
export const getS1Consoles = async (): Promise<IS1Console[]> => {
  const stored = (await readStored<IStoredMdr>('mdr'))?.s1 ?? [];
  const out: IS1Console[] = stored.map((c) => ({ id: c.id, name: c.name, region: c.region, url: c.url, token: safeDecrypt(c.token) }));
  for (const region of ['APNE', 'APSE']) {
    const url = process.env[`MDR_${region}_URL`];
    const token = process.env[`MDR_${region}_TOKEN`];
    if (url && token && !out.some((c) => c.region.toUpperCase() === region)) {
      try {
        new URL(url); // validates
        out.push({ id: `env-${region}`, name: `${region} (server env)`, region, url: url.trim().replace(/\/+$/, ''), token });
      } catch {
        // bad env URL: ignored
      }
    }
  }
  return out;
};

export const getCortexTenants = async (): Promise<ICortexTenant[]> =>
  ((await readStored<IStoredMdr>('mdr'))?.cortex ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    customerId: t.customerId,
    url: t.url,
    keyId: t.keyId,
    key: safeDecrypt(t.key),
    level: t.level === 'advanced' ? 'advanced' : 'standard'
  }));

// Settings view without secrets.
export const getMdrView = async () => {
  const consoles = await getS1Consoles();
  const tenants = await getCortexTenants();
  return {
    s1: consoles.map((c) => ({ id: c.id, name: c.name, region: c.region, url: c.url, hasToken: !!c.token, fromEnv: c.id.startsWith('env-') })),
    cortex: tenants.map((t) => ({ id: t.id, name: t.name, customerId: t.customerId, url: t.url, keyId: t.keyId, hasKey: !!t.key, level: t.level }))
  };
};

// Replace the lists; a blank token / key keeps the stored one.
export const saveMdrSettings = async (
  input: {
    s1?: { id?: string; name?: string; region?: string; url?: string; token?: string }[];
    cortex?: { id?: string; name?: string; customerId?: string | null; url?: string; keyId?: string; key?: string; level?: string }[];
  },
  userId: string | null
): Promise<void> => {
  const stored = (await readStored<IStoredMdr>('mdr')) ?? {};
  const next: IStoredMdr = { s1: stored.s1 ?? [], cortex: stored.cortex ?? [] };
  if (Array.isArray(input.s1)) {
    next.s1 = input.s1.slice(0, 20).map((c) => {
      const old = stored.s1?.find((o) => o.id === c.id);
      const name = String(c.name ?? '').trim().slice(0, 60);
      const region = String(c.region ?? '').trim().toUpperCase().slice(0, 5);
      if (!name || !region) throw new ApiError(400, 'Each SentinelOne console needs a name and a region code (up to 5 letters).');
      const token = String(c.token ?? '').trim();
      const url = originOf(String(c.url ?? ''), `The URL of ${name}`);
      // A kept token stays with the console it was given for: a new URL needs it again.
      if (!token && (!old?.token || old.url !== url)) throw new ApiError(400, `Enter the API token of ${name}${old?.token ? ' again: the URL changed' : ''}.`);
      return { id: old?.id ?? mdrId(), name, region, url, token: token ? encrypt(token) : old!.token };
    });
    const regions = next.s1.map((c) => c.region);
    if (new Set(regions).size !== regions.length) throw new ApiError(400, 'Each SentinelOne console needs its own region code.');
    // MDR > Customer picks a console by region code: do not orphan customers.
    const envRegions = ['APNE', 'APSE'].filter((r) => process.env[`MDR_${r}_URL`] && process.env[`MDR_${r}_TOKEN`]);
    const { default: prismaMdr } = await import('@/utils/prisma/mdr');
    const used = await prismaMdr.customers
      .findMany({ select: { name: true, region: true }, where: { deletedAt: null } })
      .catch(() => [] as { name: string; region: string }[]);
    const orphaned = used.filter((u) => !regions.includes(u.region.toUpperCase()) && !envRegions.includes(u.region.toUpperCase()));
    const lost = orphaned.filter((u) => (stored.s1 ?? []).some((o) => o.region.toUpperCase() === u.region.toUpperCase()));
    if (lost.length) {
      throw new ApiError(
        400,
        `Region ${[...new Set(lost.map((u) => u.region.toUpperCase()))].join(', ')} is still used by MDR > Customer (${lost
          .map((u) => u.name)
          .slice(0, 5)
          .join(', ')}${lost.length > 5 ? ', …' : ''}). Move those customers to another console first, or keep the region code.`
      );
    }
  }
  if (Array.isArray(input.cortex)) {
    next.cortex = input.cortex.slice(0, 50).map((t) => {
      const old = stored.cortex?.find((o) => o.id === t.id);
      const name = String(t.name ?? '').trim().slice(0, 60);
      const keyId = String(t.keyId ?? '').trim().slice(0, 20);
      if (!name || !/^\d+$/.test(keyId)) throw new ApiError(400, 'Each Cortex XDR tenant needs a name and the numeric API key ID.');
      const key = String(t.key ?? '').trim();
      const tenantUrl = originOf(String(t.url ?? ''), `The API URL of ${name}`);
      // A kept key stays with the tenant it was given for: a new URL or key ID needs it again.
      if (!key && (!old?.key || old.url !== tenantUrl || old.keyId !== keyId)) {
        throw new ApiError(400, `Enter the API key of ${name}${old?.key ? ' again: the URL or key ID changed' : ''}.`);
      }
      return {
        id: old?.id ?? mdrId(),
        name,
        customerId: typeof t.customerId === 'string' && t.customerId ? t.customerId.slice(0, 25) : null,
        url: tenantUrl,
        keyId,
        key: key ? encrypt(key) : old!.key,
        level: t.level === 'advanced' ? 'advanced' : 'standard'
      };
    });
  }
  await writeStored('mdr', next, userId);
};
