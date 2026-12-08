import { ApiError } from '@/utils/api-handler';
import { decrypt, encrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import axios, { AxiosInstance } from 'axios';
import https from 'node:https';
import { DEFAULT_TRIAGE_INSTRUCTIONS } from '@/utils/triage-prompt';
import 'server-only';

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
  const keepKey = input.provider === stored.provider ? stored.apiKey : undefined;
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
}

export const getTriageSettings = async (): Promise<ITriageSettings> => {
  const stored = await readStored<Partial<ITriageSettings>>('triage');
  return {
    instructions: stored?.instructions?.trim() || DEFAULT_TRIAGE_INSTRUCTIONS,
    windowHours: Math.min(Math.max(Number(stored?.windowHours) || 24, 1), 168),
    maxEntities: Math.min(Math.max(Number(stored?.maxEntities) || 10, 1), 25)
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
      maxEntities: Math.min(Math.max(Number(input.maxEntities ?? current.maxEntities) || 10, 1), 25)
    },
    userId
  );
  return getTriageSettings();
};
