// Log Health on the server: runs the read-only analysis of one client.
// SecOps: aggregate UDM searches through the client's SecOps MCP connection
// (udm_search only). Volume in bytes and ingestion errors: SecOps ingestion
// metrics (dashboardQueries:execute, a read), else Cloud Monitoring (GET only).
// Nothing here writes to SecOps, Cloud Monitoring or a collector.
import { ApiError } from '@/utils/api-handler';
import {
  CATEGORY_FIELDS,
  fieldPresentCondition,
  guessCategory,
  ACTION_ORDER,
  excerptsFor,
  IBreakdownRow,
  IDailyPoint,
  IIngestionHealth,
  IRecReview,
  isTrustedSource,
  settleReview,
  sourceTerms,
  IFieldFill,
  IProfileField,
  IRecommendation,
  IRuleRef,
  isUnconstrainedRule,
  DEFAULT_SCORING,
  IScoringConfig,
  mergeScoring,
  num,
  parseRuleText,
  parseStats,
  qualityOf,
  recommend,
  ruleMatches,
  StatsRow
} from '@/utils/log-health-core';
import { IChronicle } from '@/interfaces/core';
import { createAxiosChronicle, createAxiosChronicleKey, SERVICE_ACCOUNT_ERROR } from '@/utils/axios/server';
import { builtinSearchConfig, getWebSearchConfig } from '@/utils/integrations';
import { fetchArticleText } from '@/utils/web-page';
import { runSearch } from '@/utils/web-search';
import { decrypt } from '@/utils/encryption';
import { generateJson, requireLlm } from '@/utils/llm';
import prisma from '@/utils/prisma';
import { callSecops, getSecopsTarget, ISecopsTarget, SecopsError } from '@/utils/secops-mcp';
import axios from 'axios';
import { GoogleAuth } from 'google-auth-library';
import 'server-only';

const DAY_MS = 24 * 60 * 60 * 1000;
const FIELD_DAYS = 7; // field fill is measured over the last 7 days
const MAX_FIELD_QUERIES = 25;
const MAX_LOG_TYPES = 60;

// ===================== Settings and profiles =====================

// Global scoring settings (one row), merged over the defaults.
export const getScoring = async (): Promise<IScoringConfig> => {
  const row = await prisma.logHealthScoring.findUnique({ where: { id: 'default' } });
  return mergeScoring(parseJson(row?.config, {}));
};

export const DEFAULT_SETTINGS = { collector: 'bindplane', retentionDays: 365, maxDelayMinutes: 30, periodDays: 30, protectedLogTypes: [] as string[] };

export const parseJson = <T>(text: string | null | undefined, fallback: T): T => {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
};

export const getSettings = async (customerId: string) => {
  const row = await prisma.logHealthSettings.findUnique({ where: { customerId } });
  if (!row) return { ...DEFAULT_SETTINGS };
  return {
    collector: row.collector,
    retentionDays: row.retentionDays,
    maxDelayMinutes: row.maxDelayMinutes,
    periodDays: row.periodDays,
    protectedLogTypes: parseJson<string[]>(row.protectedLogTypes, [])
  };
};

export interface IProfile {
  logType: string;
  category: string;
  source: string;
  docUrl: string | null;
  fields: IProfileField[];
  notes: string | null;
  saved: boolean;
}

// The saved profile, else the category baseline.
export const profileFor = async (logType: string): Promise<IProfile> => {
  const row = await prisma.logHealthProfiles.findUnique({ where: { logType } });
  if (row) {
    return {
      logType,
      category: row.category,
      source: row.source,
      docUrl: row.docUrl,
      fields: parseJson<IProfileField[]>(row.fields, []),
      notes: row.notes,
      saved: true
    };
  }
  const category = guessCategory(logType);
  return { logType, category, source: 'baseline', docUrl: null, fields: CATEGORY_FIELDS[category], notes: null, saved: false };
};

// ===================== Rules =====================

// Deployed rules of the client (not archived), parsed.
export const clientRules = async (customerId: string): Promise<IRuleRef[]> => {
  const rows = await prisma.detailRules.findMany({
    select: {
      detection: true,
      chronicleArchive: true,
      rule: { select: { detection: true, useCase: { select: { name: true } } } }
    },
    where: { customerId, deletedAt: null, rule: { deletedAt: null } }
  });
  return rows
    .filter((row) => row.chronicleArchive !== true)
    .map((row) => parseRuleText(row.detection || row.rule.detection || '', row.rule.useCase.name));
};

// ===================== Access to SecOps =====================

// Where the analysis reads SecOps: the client's SecOps MCP connection, else its
// Chronicle API key (Manage > Customer). Both are read-only: the MCP path only
// allows udm_search here, the Chronicle client only lets GET requests out.
export type LogSource =
  | { kind: 'mcp'; target: ISecopsTarget; credentials: Record<string, unknown>; projectId: string }
  | { kind: 'chronicle'; chronicle: IChronicle; credentials: Record<string, unknown>; projectId: string };

export const SOURCE_LABEL: Record<LogSource['kind'], string> = {
  mcp: 'SecOps MCP connection',
  chronicle: 'Chronicle API key (Manage > Customer)'
};

// Which access a client has, without opening it (for the client list).
export const accessOf = async (customerId: string): Promise<LogSource['kind'] | null> => {
  const [mcp, chronicle] = await Promise.all([
    prisma.secopsMcpConnections.findUnique({ where: { customerId }, select: { isActive: true } }),
    prisma.chronicles.findFirst({ where: { customerId, deletedAt: null }, select: { serviceAccount: true } })
  ]);
  if (mcp?.isActive) return 'mcp';
  if (chronicle?.serviceAccount) return 'chronicle';
  return null;
};

export const getLogSource = async (customerId: string): Promise<LogSource> => {
  const access = await accessOf(customerId);
  if (access === 'mcp') {
    const target = await getSecopsTarget(customerId);
    return { kind: 'mcp', target, credentials: target.credentials, projectId: target.projectId };
  }
  if (access === 'chronicle') return getChronicleSource(customerId);
  throw new ApiError(
    400,
    `${await customerName(customerId)} has no Google SecOps access. Add the Chronicle service account key in Manage > Customer, or a SecOps MCP connection in Admin > AI Provider > Google SecOps.`
  );
};

// The client's Chronicle service account key (Manage > Customer) only, without the MCP connection.
export const getChronicleSource = async (customerId: string): Promise<LogSource> => {
  const chronicle = await prisma.chronicles.findFirst({ where: { customerId, deletedAt: null } });
  if (!chronicle?.serviceAccount || !chronicle.gcpProjectNumber || !chronicle.gCustomerId || !chronicle.region) {
    throw new ApiError(400, 'The Chronicle settings of this client are incomplete (project number, customer ID, region and key). Check Manage > Customer.');
  }
  let credentials: Record<string, unknown>;
  try {
    credentials = JSON.parse(decrypt(chronicle.serviceAccount)) as Record<string, unknown>;
  } catch {
    throw new ApiError(400, SERVICE_ACCOUNT_ERROR);
  }
  if (typeof credentials.client_email !== 'string' || typeof credentials.private_key !== 'string') throw new ApiError(400, SERVICE_ACCOUNT_ERROR);
  return { kind: 'chronicle', chronicle, credentials, projectId: chronicle.gcpProjectNumber };
};

// ===================== SecOps stats =====================

// Chronicle API v1alpha instances.udmSearch (GET): a query with match: and
// outcome: sections answers with "stats" in columns.
const chronicleStats = async (chronicle: IChronicle, query: string, start: Date, end: Date): Promise<StatsRow[]> => {
  const client = await createAxiosChronicle(chronicle);
  const base = `/v1alpha/projects/${chronicle.gcpProjectNumber}/locations/${chronicle.region}/instances/${chronicle.gCustomerId}`;
  try {
    const { data } = await client.get(`${base}:udmSearch`, {
      params: { query, 'timeRange.startTime': start.toISOString(), 'timeRange.endTime': end.toISOString(), limit: 10_000 },
      timeout: 300_000
    });
    const obj = (data ?? {}) as Record<string, unknown>;
    return parseStats(obj.stats ?? {});
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      const body = JSON.stringify(error.response?.data ?? error.message).slice(0, 300);
      throw new Error(
        status === 403
          ? `Chronicle API: permission denied for the service account (${body}).`
          : `Chronicle API answered ${status ?? 'no response'}: ${body}`
      );
    }
    throw error;
  }
};

// Outcome variables are named so they cannot clash with YARA-L keywords
// ("$events" is rejected: "events" is a rule section). Rows get the short names back.
const OUTCOME_NAMES: Record<string, string> = {
  event_count: 'events',
  last_event_ts: 'last_event',
  avg_delay_sec: 'avg_delay',
  max_delay_sec: 'max_delay',
  late_count: 'late',
  generic_count: 'generic',
  filled_count: 'filled',
  bytes_total: 'bytes',
  events_total: 'events',
  logs_total: 'logs',
  failed_total: 'failed',
  drops_total: 'drops'
};
const renameOutcomes = (rows: StatsRow[]): StatsRow[] =>
  rows.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [OUTCOME_NAMES[key] ?? key, value])));

const statsSearch = async (source: LogSource, query: string, start: Date, end: Date): Promise<StatsRow[]> =>
  renameOutcomes(await rawStatsSearch(source, query, start, end));

const rawStatsSearch = async (source: LogSource, query: string, start: Date, end: Date): Promise<StatsRow[]> => {
  if (source.kind === 'chronicle') return chronicleStats(source.chronicle, query, start, end);
  const target = source.target;
  const result = await callSecops(target, 'udmSearch', {
    query,
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    hoursBack: Math.max(1, Math.ceil((Date.now() - start.getTime()) / 3_600_000)),
    maxEvents: 10_000
  });
  if (typeof result === 'string') {
    if (/no (events|results)|0 events/i.test(result)) return [];
    throw new SecopsError(`SecOps answered with text instead of statistics: ${result.slice(0, 200)}`);
  }
  const obj = (result ?? {}) as Record<string, unknown>;
  return parseStats(obj.stats ?? obj.statistics ?? obj);
};

const Q_VOLUME = `metadata.log_type != ""
$log_type = metadata.log_type
$day = timestamp.get_date(metadata.event_timestamp.seconds, "Asia/Jakarta")
match:
  $log_type, $day
outcome:
  $event_count = count(metadata.id)`;

const Q_QUALITY = (lateSec: number): string => `metadata.log_type != ""
$log_type = metadata.log_type
match:
  $log_type
outcome:
  $event_count = count(metadata.id)
  $last_event_ts = max(metadata.event_timestamp.seconds)
  $avg_delay_sec = avg(metadata.ingested_timestamp.seconds - metadata.event_timestamp.seconds)
  $max_delay_sec = max(metadata.ingested_timestamp.seconds - metadata.event_timestamp.seconds)
  $late_count = sum(if(metadata.ingested_timestamp.seconds - metadata.event_timestamp.seconds > ${lateSec}, 1, 0))
  $generic_count = sum(if(metadata.event_type = "GENERIC_EVENT", 1, 0))`;

const Q_FIELD = (path: string): string => `metadata.log_type != ""
${fieldPresentCondition(path)}
$log_type = metadata.log_type
match:
  $log_type
outcome:
  $filled_count = count(metadata.id)`;

const Q_BREAKDOWN = `metadata.log_type != ""
$log_type = metadata.log_type
$event_type = metadata.event_type
$product_event = metadata.product_event_type
match:
  $log_type, $event_type, $product_event
outcome:
  $event_count = count(metadata.id)`;

const Q_FIELD_TOTALS = `metadata.log_type != ""
$log_type = metadata.log_type
match:
  $log_type
outcome:
  $event_count = count(metadata.id)`;

// ===================== SecOps ingestion metrics =====================

// The data behind the SecOps "Data Ingestion and Health" dashboard, read with
// a dashboard query (YARA-L over the ingestion metrics source). Bytes per log
// type and day are the log volume the Ingestion API received. The day is the
// WIB (Asia/Jakarta) date of the metric window (ingestion.end_time), the same
// days as the event series. If SecOps does not take a time zone there, the
// query falls back to UTC hours that the code moves to WIB days (+7 h).
const INGESTION_DAILY_FILTER = `ingestion.component = "Ingestion API"
ingestion.log_type != ""
ingestion.log_type != "FORWARDER_HEARTBEAT"
$log_type = ingestion.log_type`;
const Q_INGESTION_DAILY_WIB = `${INGESTION_DAILY_FILTER}
$day = timestamp.get_date(ingestion.end_time, "Asia/Jakarta")
match:
  $log_type, $day
outcome:
  $bytes_total = sum(ingestion.log_volume)`;
const Q_INGESTION_HOURLY_UTC = `${INGESTION_DAILY_FILTER}
$hour = timestamp.get_timestamp(ingestion.end_time, "%Y-%m-%d %H")
match:
  $log_type, $hour
outcome:
  $bytes_total = sum(ingestion.log_volume)`;

// "2026-12-09 17" (UTC hour) -> "2026-12-10" (WIB day).
export const utcHourToWibDay = (hour: string): string | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2})/.exec(hour.trim());
  if (!m) return null;
  const at = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4])) + 7 * 3_600_000;
  return new Date(at).toISOString().slice(0, 10);
};

// Received logs, logs that failed parsing plus events that failed validation
// (counted like the dashboard's "Ingestion Error Count"), and drops.
const Q_INGESTION_HEALTH = `ingestion.log_type != ""
ingestion.log_type != "FORWARDER_HEARTBEAT"
$log_type = ingestion.log_type
match:
  $log_type
outcome:
  $logs_total = sum(if(ingestion.component = "Ingestion API", ingestion.log_count, 0))
  $failed_total = sum(if(ingestion.component = "Normalizer" AND ingestion.state = "failed_parsing", ingestion.log_count, 0) + if(ingestion.component = "Normalizer" AND ingestion.state = "failed_validation", ingestion.event_count, 0))
  $drops_total = sum(ingestion.drop_count)`;

// Everything the SecOps ingestion health dashboard shows, per log type and WIB
// day (SOC Metrics > Log ingestion): logs and bytes received by the Ingestion
// API, events the Normalizer validated, logs/events that failed, and drops.
const INGESTION_COUNTERS = `outcome:
  $bytes_total = sum(if(ingestion.component = "Ingestion API", ingestion.log_volume, 0))
  $logs_total = sum(if(ingestion.component = "Ingestion API", ingestion.log_count, 0))
  $events_total = sum(if(ingestion.component = "Normalizer" AND ingestion.state = "validated", ingestion.event_count, 0))
  $failed_total = sum(if(ingestion.component = "Normalizer" AND ingestion.state = "failed_parsing", ingestion.log_count, 0) + if(ingestion.component = "Normalizer" AND ingestion.state = "failed_validation", ingestion.event_count, 0))
  $drops_total = sum(ingestion.drop_count)`;
const INGESTION_ALL_FILTER = `ingestion.log_type != ""
ingestion.log_type != "FORWARDER_HEARTBEAT"
$log_type = ingestion.log_type`;
const Q_INGESTION_DAYS_WIB = `${INGESTION_ALL_FILTER}
$day = timestamp.get_date(ingestion.end_time, "Asia/Jakarta")
match:
  $log_type, $day
${INGESTION_COUNTERS}`;
const Q_INGESTION_HOURS_UTC = `${INGESTION_ALL_FILTER}
$hour = timestamp.get_timestamp(ingestion.end_time, "%Y-%m-%d %H")
match:
  $log_type, $hour
${INGESTION_COUNTERS}`;

export interface IIngestionDay {
  logType: string;
  day: string; // YYYY-MM-DD, WIB
  logs: number;
  events: number;
  bytes: number;
  failed: number;
  drops: number;
}

export const fetchIngestionDays = async (source: LogSource, start: Date, end: Date): Promise<IIngestionDay[]> => {
  let rows: StatsRow[];
  let toDay: (row: StatsRow) => string | null;
  try {
    rows = await dashboardStats(source, Q_INGESTION_DAYS_WIB, start, end);
    toDay = (row) => String(row.day ?? '').slice(0, 10);
  } catch {
    rows = await dashboardStats(source, Q_INGESTION_HOURS_UTC, start, end);
    toDay = (row) => utcHourToWibDay(String(row.hour ?? ''));
  }
  const out = new Map<string, IIngestionDay>();
  for (const row of rows) {
    const logType = String(row.log_type ?? '').toUpperCase();
    const day = toDay(row);
    if (!logType || !day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const key = `${logType}|${day}`;
    const item = out.get(key) ?? { logType, day, logs: 0, events: 0, bytes: 0, failed: 0, drops: 0 };
    item.logs += num(row.logs);
    item.events += num(row.events);
    item.bytes += num(row.bytes);
    item.failed += num(row.failed);
    item.drops += num(row.drops);
    out.set(key, item);
  }
  return [...out.values()];
};

export const chronicleRest = async (source: LogSource) => {
  if (source.kind === 'chronicle') {
    const c = source.chronicle;
    return {
      client: await createAxiosChronicle(c),
      parent: `projects/${c.gcpProjectNumber}/locations/${c.region}/instances/${c.gCustomerId}`
    };
  }
  const t = source.target;
  return {
    client: await createAxiosChronicleKey(t.credentials, t.region, t.name),
    parent: `projects/${t.projectId}/locations/${t.region}/instances/${t.instanceId}`
  };
};

export const dashboardStats = async (source: LogSource, query: string, start: Date, end: Date): Promise<StatsRow[]> => {
  const { client, parent } = await chronicleRest(source);
  try {
    const { data } = await client.post(
      `/v1alpha/${parent}/dashboardQueries:execute`,
      { query: { query, input: { timeWindow: { startTime: start.toISOString(), endTime: end.toISOString() } } } },
      { timeout: 120_000 }
    );
    const obj = (data ?? {}) as { results?: unknown[]; queryRuntimeErrors?: { errorTitle?: string; errorDescription?: string }[] };
    const errors = (obj.queryRuntimeErrors ?? []).map((e) => e.errorDescription || e.errorTitle).filter(Boolean);
    if (errors.length && !obj.results?.length) throw new Error(errors.join('; ').slice(0, 300));
    return renameOutcomes(parseStats(obj));
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      const body = JSON.stringify(error.response?.data ?? error.message).slice(0, 300);
      throw new Error(
        status === 403
          ? 'permission denied: the service account needs the chronicle.dashboardQueries.execute permission (a Chronicle role that contains it).'
          : `answered ${status ?? 'no response'}: ${body}`
      );
    }
    throw error;
  }
};

const fetchIngestion = async (
  source: LogSource,
  start: Date,
  end: Date
): Promise<{ byLogType: Record<string, IDailyPoint[]>; health: Record<string, IIngestionHealth> } | { error: string }> => {
  try {
    // WIB days straight from SecOps; else UTC hours moved to WIB days here.
    let rows: StatsRow[];
    let toDay: (row: StatsRow) => string | null;
    try {
      rows = await dashboardStats(source, Q_INGESTION_DAILY_WIB, start, end);
      toDay = (row) => String(row.day ?? '').slice(0, 10);
    } catch {
      rows = await dashboardStats(source, Q_INGESTION_HOURLY_UTC, start, end);
      toDay = (row) => utcHourToWibDay(String(row.hour ?? ''));
    }
    const byLogType: Record<string, IDailyPoint[]> = {};
    for (const row of rows) {
      const logType = String(row.log_type ?? '').toUpperCase();
      const day = toDay(row);
      if (!logType || !day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      (byLogType[logType] ??= []).push({ day, events: 0, bytes: num(row.bytes) });
    }
    if (!Object.keys(byLogType).length) return { error: 'SecOps ingestion metrics: no log volume found for this period.' };
    const health: Record<string, IIngestionHealth> = {};
    try {
      for (const row of await dashboardStats(source, Q_INGESTION_HEALTH, start, end)) {
        const logType = String(row.log_type ?? '').toUpperCase();
        if (logType) health[logType] = { logs: num(row.logs), failed: num(row.failed), drops: num(row.drops) };
      }
    } catch {
      // Volume without the error counts is still useful.
    }
    return { byLogType, health };
  } catch (error) {
    return { error: `SecOps ingestion metrics: ${error instanceof Error ? error.message : 'failed'}` };
  }
};

// ===================== Cloud Monitoring (bytes) =====================

const MONITORING_METRIC = 'chronicle.googleapis.com/ingestion/log/bytes_count';

// Daily ingested bytes per log type, GET only. null when the service account
// cannot read Cloud Monitoring (no Monitoring Viewer role) or the metric has no data.
const fetchBytes = async (
  target: { credentials: Record<string, unknown>; projectId: string },
  start: Date,
  end: Date
): Promise<{ byLogType: Record<string, IDailyPoint[]> } | { error: string }> => {
  const auth = new GoogleAuth({ credentials: target.credentials, scopes: ['https://www.googleapis.com/auth/monitoring.read'] });
  let token: string | null | undefined;
  try {
    token = await auth.getAccessToken();
  } catch (error) {
    return { error: `Cloud Monitoring: no access token (${error instanceof Error ? error.message : 'unknown error'}).` };
  }
  for (const groupBy of ['resource.label.log_type', 'metric.label.log_type']) {
    const byLogType: Record<string, IDailyPoint[]> = {};
    let pageToken = '';
    let failed: string | null = null;
    for (let page = 0; page < 20; page++) {
      const params = new URLSearchParams({
        filter: `metric.type="${MONITORING_METRIC}"`,
        'interval.startTime': start.toISOString(),
        'interval.endTime': end.toISOString(),
        // Hourly points, summed into WIB days below (daily alignment would give UTC days).
        'aggregation.alignmentPeriod': '3600s',
        'aggregation.perSeriesAligner': 'ALIGN_SUM',
        'aggregation.crossSeriesReducer': 'REDUCE_SUM',
        'aggregation.groupByFields': groupBy,
        pageSize: '1000'
      });
      if (pageToken) params.set('pageToken', pageToken);
      const response = await fetch(
        `https://monitoring.googleapis.com/v3/projects/${encodeURIComponent(target.projectId)}/timeSeries?${params.toString()}`,
        { method: 'GET', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60_000) }
      ).catch((error: unknown) => ({ ok: false, status: 0, text: async () => String(error) }) as unknown as Response);
      if (!response.ok) {
        const body = (await response.text()).slice(0, 300);
        failed =
          response.status === 403
            ? 'Cloud Monitoring: permission denied. Give the service account the Monitoring Viewer role on the SecOps project to see volume in GB.'
            : `Cloud Monitoring answered ${response.status}: ${body}`;
        break;
      }
      const data = (await response.json()) as {
        timeSeries?: {
          metric?: { labels?: Record<string, string> };
          resource?: { labels?: Record<string, string> };
          points?: { interval?: { endTime?: string }; value?: { int64Value?: string; doubleValue?: number } }[];
        }[];
        nextPageToken?: string;
      };
      for (const series of data.timeSeries ?? []) {
        const logType = series.resource?.labels?.log_type ?? series.metric?.labels?.log_type;
        if (!logType) continue;
        const list = (byLogType[logType.toUpperCase()] ??= []);
        for (const point of series.points ?? []) {
          const endMs = Date.parse(point.interval?.endTime ?? '');
          const day = Number.isFinite(endMs) ? new Date(endMs - 1000 + 7 * 3_600_000).toISOString().slice(0, 10) : '';
          const bytes = Number(point.value?.int64Value ?? point.value?.doubleValue ?? 0);
          if (day) list.push({ day, events: 0, bytes });
        }
      }
      pageToken = data.nextPageToken ?? '';
      if (!pageToken) break;
    }
    if (!failed && Object.keys(byLogType).length) return { byLogType };
    if (failed && /permission denied|no access token/.test(failed)) return { error: failed };
    if (groupBy === 'metric.label.log_type') return { error: failed ?? 'Cloud Monitoring: no ingestion volume found for this project.' };
  }
  return { error: 'Cloud Monitoring: no ingestion volume found for this project.' };
};

// ===================== Analysis =====================

export interface IAnalysisInput {
  now: Date;
  periodDays: number;
  maxDelayMinutes: number;
  protectedLogTypes: string[];
  rules: IRuleRef[];
  profiles: Record<string, IProfile>;
  volume: StatsRow[]; // log_type, day, events
  ingestion?: Record<string, IIngestionHealth> | null;
  quality: StatsRow[]; // log_type, events, last_event, avg_delay, max_delay, late, generic
  fieldTotals: Record<string, number>; // events per log type in the field window
  fieldCounts: Record<string, Record<string, number>>; // path -> log type -> filled
  breakdown: StatsRow[]; // log_type, event_type, product_event, events
  bytes: Record<string, IDailyPoint[]> | null;
  scoring?: IScoringConfig;
}

export interface IAnalysisResult {
  results: {
    logType: string;
    events: number;
    bytes: number | null;
    daily: IDailyPoint[];
    lastEventAt: Date | null;
    avgDelaySec: number | null;
    maxDelaySec: number | null;
    lateEvents: number | null;
    genericEvents: number | null;
    fieldFill: IFieldFill[];
    rulesUsing: { name: string; useCase: string }[];
    trend: string;
    score: number;
    issues: { severity: string; text: string }[];
    ingestion: IIngestionHealth | null;
  }[];
  recs: IRecommendation[];
  summary: Record<string, unknown>;
}

const str = (value: unknown): string | null => (value === null || value === undefined || value === '' ? null : String(value));

// Effective expected fields: the profile plus the fields rules on this log type read.
export const expectedFields = (profile: IProfile, rules: IRuleRef[]): { path: string; required: boolean; source: 'profile' | 'rule' }[] => {
  const out = new Map<string, { path: string; required: boolean; source: 'profile' | 'rule' }>();
  for (const field of profile.fields) out.set(field.path, { path: field.path, required: field.required, source: 'profile' });
  for (const rule of rules) {
    if (!rule.logTypes.includes(profile.logType.toUpperCase())) continue;
    for (const path of rule.fields) {
      if (!out.has(path)) out.set(path, { path, required: true, source: 'rule' });
    }
  }
  return [...out.values()];
};

// Pure: turns the aggregates into results and recommendations.
export const buildAnalysis = (input: IAnalysisInput): IAnalysisResult => {
  const scoring = input.scoring ?? DEFAULT_SCORING;
  const logTypes = new Set<string>();
  for (const row of [...input.volume, ...input.quality, ...input.breakdown]) {
    const lt = str(row.log_type);
    if (lt) logTypes.add(lt.toUpperCase());
  }
  const days: string[] = [];
  for (let i = input.periodDays - 1; i >= 0; i--) {
    days.push(new Date(input.now.getTime() + 7 * 3_600_000 - i * DAY_MS).toISOString().slice(0, 10));
  }

  const results: IAnalysisResult['results'] = [];
  const bytesByLogType: Record<string, number | null> = {};
  for (const logType of [...logTypes].slice(0, MAX_LOG_TYPES)) {
    const perDay = new Map<string, number>();
    for (const row of input.volume) {
      if (str(row.log_type)?.toUpperCase() !== logType) continue;
      const day = String(row.day ?? '').slice(0, 10);
      perDay.set(day, (perDay.get(day) ?? 0) + num(row.events));
    }
    const bytesDays = input.bytes?.[logType] ?? null;
    const bytesPerDay = new Map<string, number>();
    for (const point of bytesDays ?? []) bytesPerDay.set(point.day, (bytesPerDay.get(point.day) ?? 0) + num(point.bytes));
    const daily = days.map((day) => ({ day, events: perDay.get(day) ?? 0, bytes: bytesDays ? bytesPerDay.get(day) ?? 0 : null }));
    const bytes = bytesDays ? daily.reduce((sum, point) => sum + num(point.bytes), 0) : null;
    bytesByLogType[logType] = bytes;

    const q = input.quality.find((row) => str(row.log_type)?.toUpperCase() === logType) ?? {};
    const events = num(q.events) || daily.reduce((sum, point) => sum + point.events, 0);
    const lastSec = num(q.last_event);
    const profile = input.profiles[logType];
    const rulesUsing = input.rules
      .filter((rule) => !isUnconstrainedRule(rule) && ruleMatches(rule, logType, null, null) && rule.logTypes.length)
      .map((rule) => ({ name: rule.name, useCase: rule.useCase }));
    const fieldTotal = input.fieldTotals[logType] ?? 0;
    const fieldFill: IFieldFill[] = profile
      ? expectedFields(profile, input.rules)
          .filter((field) => input.fieldCounts[field.path] !== undefined)
          .map((field) => {
            const filled = input.fieldCounts[field.path]?.[logType] ?? 0;
            return { ...field, filled, rate: fieldTotal ? Math.min(100, (filled / fieldTotal) * 100) : 0 };
          })
      : [];
    const base = {
      logType,
      events,
      bytes,
      daily,
      lastEventAt: lastSec ? new Date(lastSec * 1000) : null,
      avgDelaySec: q.avg_delay != null ? Math.max(0, Math.round(num(q.avg_delay))) : null,
      maxDelaySec: q.max_delay != null ? Math.max(0, Math.round(num(q.max_delay))) : null,
      lateEvents: q.late != null ? num(q.late) : null,
      genericEvents: q.generic != null ? num(q.generic) : null,
      fieldFill,
      rulesUsing
    };
    const quality = qualityOf(
      { ...base, rules: rulesUsing, maxDelayMinutes: input.maxDelayMinutes, now: input.now, ingestion: input.ingestion?.[logType] ?? null },
      scoring
    );
    results.push({ ...base, trend: quality.trend, score: quality.score, issues: quality.issues, ingestion: input.ingestion?.[logType] ?? null });
  }

  const breakdown: IBreakdownRow[] = input.breakdown
    .map((row) => ({
      logType: (str(row.log_type) ?? '').toUpperCase(),
      eventType: str(row.event_type),
      productEventType: str(row.product_event),
      events: num(row.events)
    }))
    .filter((row) => row.logType && row.events > 0);
  const recs = recommend({ rows: breakdown, rules: input.rules, bytesByLogType, protectedLogTypes: input.protectedLogTypes, scoring });

  const totalEvents = results.reduce((sum, r) => sum + r.events, 0);
  const totalBytes = input.bytes ? results.reduce((sum, r) => sum + (r.bytes ?? 0), 0) : null;
  const candidates = recs.filter((r) => r.label === 'candidate');
  const summary = {
    logTypes: results.length,
    totalEvents,
    totalBytes,
    avgScore: results.length ? Math.round(results.reduce((s, r) => s + r.score, 0) / results.length) : null,
    issues: results.reduce((s, r) => s + r.issues.length, 0),
    candidates: candidates.length,
    savingEvents: candidates.reduce((s, r) => s + r.savingEvents, 0),
    savingBytes: input.bytes ? candidates.reduce((s, r) => s + (r.savingBytes ?? 0), 0) : null,
    unconstrainedRules: input.rules.filter(isUnconstrainedRule).length,
    rules: input.rules.length,
    scoring
  };
  return { results, recs, summary };
};

// Writes the analysis of a run.
export const saveAnalysis = async (runId: string, customerId: string, analysis: IAnalysisResult, hasBytes: boolean, warnings: string[]): Promise<void> => {
  for (const r of analysis.results) {
    await prisma.logHealthResults.create({
      data: {
        runId,
        logType: r.logType,
        events: BigInt(Math.round(r.events)),
        bytes: r.bytes == null ? null : BigInt(Math.round(r.bytes)),
        daily: JSON.stringify(r.daily),
        lastEventAt: r.lastEventAt,
        avgDelaySec: r.avgDelaySec,
        maxDelaySec: r.maxDelaySec,
        lateEvents: r.lateEvents == null ? null : BigInt(Math.round(r.lateEvents)),
        genericEvents: r.genericEvents == null ? null : BigInt(Math.round(r.genericEvents)),
        fieldFill: JSON.stringify(r.fieldFill),
        rulesUsing: JSON.stringify(r.rulesUsing),
        trend: r.trend,
        score: r.score,
        issues: JSON.stringify(r.issues),
        ingestion: r.ingestion ? JSON.stringify(r.ingestion) : null
      }
    });
  }
  // Cap the stored recommendations: every candidate, plus the biggest others.
  const candidates = analysis.recs.filter((r) => r.label === 'candidate');
  const others = analysis.recs.filter((r) => r.label !== 'candidate').slice(0, 300);
  for (const r of [...candidates, ...others]) {
    await prisma.logFilterRecs.create({
      data: {
        runId,
        customerId,
        logType: r.logType,
        eventType: r.eventType?.slice(0, 100) ?? null,
        productEventType: r.productEventType?.slice(0, 255) ?? null,
        events: BigInt(Math.round(r.events)),
        share: r.share,
        estBytes: r.estBytes == null ? null : BigInt(r.estBytes),
        savingBytes: r.savingBytes == null ? null : BigInt(r.savingBytes),
        savingEvents: BigInt(r.savingEvents),
        label: r.label,
        action: r.action,
        reason: r.reason,
        risk: r.risk,
        usedBy: JSON.stringify(r.usedBy.slice(0, 20))
      }
    });
  }
  await prisma.logHealthRuns.update({
    where: { id: runId },
    data: {
      status: 'done',
      step: null,
      hasBytes,
      warnings: JSON.stringify(warnings),
      summary: JSON.stringify(analysis.summary),
      message: `${analysis.results.length} log type(s) analysed, ${analysis.summary.candidates} filtering candidate(s).`,
      finishedAt: new Date()
    }
  });
};

const step = (runId: string, text: string) => prisma.logHealthRuns.update({ where: { id: runId }, data: { step: text } });

// Starts a run; the work continues in the background (Cloudflare cuts requests at 100 s).
export const startRun = async (customerId: string, userId: string): Promise<string> => {
  const customer = await prisma.customers.findFirst({ where: { id: customerId, deletedAt: null }, select: { id: true } });
  if (!customer) throw new ApiError(404, 'Client not found.');
  const running = await prisma.logHealthRuns.findFirst({ where: { customerId, status: 'running', deletedAt: null } });
  if (running && Date.now() - running.createdAt.getTime() < 2 * 3_600_000) {
    throw new ApiError(409, 'An analysis of this client is still running.');
  }
  await getLogSource(customerId); // fail now when the client has no SecOps access
  const settings = await getSettings(customerId);
  const run = await prisma.logHealthRuns.create({
    data: { customerId, periodDays: settings.periodDays, status: 'running', step: 'Starting', createdById: userId }
  });
  void executeRun(run.id, customerId).catch(async (error: unknown) => {
    await prisma.logHealthRuns.update({
      where: { id: run.id },
      data: { status: 'failed', step: null, message: error instanceof Error ? error.message : 'Analysis failed.', finishedAt: new Date() }
    });
  });
  return run.id;
};

const executeRun = async (runId: string, customerId: string): Promise<void> => {
  const source = await getLogSource(customerId);
  const settings = await getSettings(customerId);
  const now = new Date();
  const start = new Date(now.getTime() - settings.periodDays * DAY_MS);
  const fieldStart = new Date(now.getTime() - FIELD_DAYS * DAY_MS);
  const warnings: string[] = [];
  const attempt = async <T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch (error) {
      warnings.push(`${label}: ${error instanceof Error ? error.message : 'failed'}`);
      return fallback;
    }
  };

  await step(runId, 'Reading detection rules');
  const rules = await clientRules(customerId);

  await step(runId, `Daily volume per log type (${settings.periodDays} days)`);
  const volume = await statsSearch(source, Q_VOLUME, start, now); // required: fail the run if SecOps does not answer

  await step(runId, 'Ingestion delay and parsing');
  const quality = await attempt('Delay and parsing', () => statsSearch(source, Q_QUALITY(settings.maxDelayMinutes * 60), start, now), []);

  await step(runId, 'Event types per log type');
  const breakdown = await attempt('Event type breakdown', () => statsSearch(source, Q_BREAKDOWN, start, now), []);

  const logTypes = [...new Set(volume.map((row) => String(row.log_type ?? '').toUpperCase()).filter(Boolean))].slice(0, MAX_LOG_TYPES);
  const profiles: Record<string, IProfile> = {};
  for (const logType of logTypes) profiles[logType] = await profileFor(logType);

  // Field fill over the last 7 days: one query per field, required fields first.
  await step(runId, `Field coverage (${FIELD_DAYS} days)`);
  const fieldTotals: Record<string, number> = {};
  for (const row of await attempt('Field totals', () => statsSearch(source, Q_FIELD_TOTALS, fieldStart, now), [] as StatsRow[])) {
    fieldTotals[String(row.log_type ?? '').toUpperCase()] = num(row.events);
  }
  const wanted = new Map<string, boolean>();
  for (const logType of logTypes) {
    for (const field of expectedFields(profiles[logType], rules)) wanted.set(field.path, (wanted.get(field.path) ?? false) || field.required);
  }
  const paths = [...wanted.entries()].sort((a, b) => Number(b[1]) - Number(a[1])).map(([path]) => path);
  if (paths.length > MAX_FIELD_QUERIES) warnings.push(`Field coverage: only the first ${MAX_FIELD_QUERIES} of ${paths.length} fields were checked.`);
  const fieldCounts: Record<string, Record<string, number>> = {};
  for (const [index, path] of paths.slice(0, MAX_FIELD_QUERIES).entries()) {
    await step(runId, `Field coverage ${index + 1}/${Math.min(paths.length, MAX_FIELD_QUERIES)}: ${path}`);
    const rows = await attempt(`Field ${path}`, () => statsSearch(source, Q_FIELD(path), fieldStart, now), null);
    if (!rows) continue;
    fieldCounts[path] = {};
    for (const row of rows) fieldCounts[path][String(row.log_type ?? '').toUpperCase()] = num(row.filled);
  }

  // Volume in bytes: SecOps ingestion metrics first, Cloud Monitoring when they cannot be read.
  await step(runId, 'Ingested volume and errors (SecOps ingestion metrics)');
  const ingestion = await fetchIngestion(source, start, now);
  let bytesResult: { byLogType: Record<string, IDailyPoint[]> } | { error: string } = ingestion;
  let bytesSource: 'ingestion' | 'monitoring' | null = 'byLogType' in ingestion ? 'ingestion' : null;
  if ('error' in ingestion) {
    await step(runId, 'Ingested volume (Cloud Monitoring)');
    bytesResult = await fetchBytes(source, start, now);
    if ('byLogType' in bytesResult) {
      bytesSource = 'monitoring';
      warnings.push(`${ingestion.error} Volume in GB comes from Cloud Monitoring instead.`);
    } else {
      warnings.push(ingestion.error, bytesResult.error);
    }
  }

  await step(runId, 'Scoring and recommendations');
  const scoring = await getScoring();
  const analysis = buildAnalysis({
    scoring,
    now,
    periodDays: settings.periodDays,
    maxDelayMinutes: settings.maxDelayMinutes,
    protectedLogTypes: settings.protectedLogTypes,
    rules,
    profiles,
    volume,
    quality,
    fieldTotals,
    fieldCounts,
    breakdown,
    bytes: 'byLogType' in bytesResult ? bytesResult.byLogType : null,
    ingestion: 'health' in ingestion ? ingestion.health : null
  });
  if (analysis.summary.unconstrainedRules) {
    warnings.push(
      `${analysis.summary.unconstrainedRules} rule(s) set no log type or event type: they may read any log, so check them before filtering.`
    );
  }
  analysis.summary.source = source.kind;
  analysis.summary.bytesSource = bytesSource;
  await saveAnalysis(runId, customerId, analysis, 'byLogType' in bytesResult, warnings);
};

// ===================== Reading =====================

const n = (value: bigint | number | null | undefined): number | null => (value == null ? null : Number(value));

export const serializeRun = (run: Awaited<ReturnType<typeof prisma.logHealthRuns.findFirstOrThrow>>, customerName: string) => ({
  id: run.id,
  customerId: run.customerId,
  customerName,
  status: run.status,
  periodDays: run.periodDays,
  step: run.step,
  message: run.message,
  warnings: parseJson<string[]>(run.warnings, []),
  hasBytes: run.hasBytes,
  summary: parseJson<Record<string, unknown>>(run.summary, {}),
  aiSummary: parseJson<{ summary: string; priorities: string[] } | null>(run.aiSummary, null),
  review: { status: run.reviewStatus, step: run.reviewStep, message: run.reviewMessage, at: run.reviewedAt },
  createdAt: run.createdAt,
  finishedAt: run.finishedAt
});

export const serializeResult = (r: Awaited<ReturnType<typeof prisma.logHealthResults.findFirstOrThrow>>) => ({
  id: r.id,
  logType: r.logType,
  events: n(r.events) ?? 0,
  bytes: n(r.bytes),
  daily: parseJson<IDailyPoint[]>(r.daily, []),
  lastEventAt: r.lastEventAt,
  avgDelaySec: r.avgDelaySec,
  maxDelaySec: r.maxDelaySec,
  lateEvents: n(r.lateEvents),
  genericEvents: n(r.genericEvents),
  fieldFill: parseJson<IFieldFill[]>(r.fieldFill, []),
  rulesUsing: parseJson<{ name: string; useCase: string }[]>(r.rulesUsing, []),
  trend: r.trend,
  score: r.score,
  issues: parseJson<{ severity: string; text: string }[]>(r.issues, []),
  ingestion: parseJson<IIngestionHealth | null>(r.ingestion, null)
});

export const serializeRec = (r: Awaited<ReturnType<typeof prisma.logFilterRecs.findFirstOrThrow>>, deciders: Record<string, string>) => ({
  id: r.id,
  logType: r.logType,
  eventType: r.eventType,
  productEventType: r.productEventType,
  events: n(r.events) ?? 0,
  share: r.share,
  estBytes: n(r.estBytes),
  savingBytes: n(r.savingBytes),
  savingEvents: n(r.savingEvents) ?? 0,
  label: r.label,
  action: r.action,
  reason: r.reason,
  risk: r.risk,
  usedBy: parseJson<{ name: string; useCase: string }[]>(r.usedBy, []),
  review: parseJson<IRecReview | null>(r.review, null),
  status: r.status,
  note: r.note,
  rejectReason: r.rejectReason,
  decidedBy: r.decidedById ? deciders[r.decidedById] ?? null : null,
  decidedAt: r.decidedAt
});

export const customerName = async (customerId: string): Promise<string> =>
  (await prisma.customers.findFirst({ select: { name: true }, where: { id: customerId } }))?.name ?? 'Unknown client';

// ===================== AI summary =====================

// Only aggregates go to the AI provider: log types, scores, issues and the
// recommendation lines. No raw events.
export const aiSummary = async (runId: string): Promise<{ summary: string; priorities: string[] }> => {
  const run = await prisma.logHealthRuns.findFirst({ where: { id: runId, deletedAt: null } });
  if (!run) throw new ApiError(404, 'Analysis not found.');
  if (run.status !== 'done') throw new ApiError(400, 'The analysis has not finished.');
  const llm = await requireLlm();
  const [results, recs] = await Promise.all([
    prisma.logHealthResults.findMany({ where: { runId } }),
    prisma.logFilterRecs.findMany({ where: { runId, label: 'candidate' }, orderBy: { events: 'desc' }, take: 25 })
  ]);
  const facts = {
    periodDays: run.periodDays,
    summary: parseJson(run.summary, {}),
    logTypes: results.map((r) => ({
      logType: r.logType,
      score: r.score,
      events: Number(r.events),
      bytes: r.bytes == null ? null : Number(r.bytes),
      trend: r.trend,
      issues: parseJson<{ severity: string; text: string }[]>(r.issues, []).map((i) => `${i.severity}: ${i.text}`)
    })),
    filteringCandidates: recs.map((r) => ({
      logType: r.logType,
      eventType: r.eventType,
      productEventType: r.productEventType,
      events: Number(r.events),
      share: Math.round(r.share * 1000) / 10,
      action: r.action,
      risk: r.risk,
      reason: r.reason
    }))
  };
  const output = await generateJson<{ summary: string; priorities: string[] }>(llm, {
    system:
      'You are a SOC data engineer. You get aggregate log-health metrics of one client (no raw logs). Write a short assessment for the SOC lead: the state of the log data, the biggest quality problems and what to fix first, then the filtering candidates worth doing and their risk. Never suggest filtering security-relevant events or events detection rules read. Plain English, no marketing words.',
    content: [{ type: 'text', text: JSON.stringify(facts) }],
    schema: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: '3-6 sentences.' },
        priorities: { type: 'array', items: { type: 'string' }, description: 'Up to 6 concrete next steps, most important first.' }
      },
      required: ['summary', 'priorities'],
      additionalProperties: false
    },
    strictSchema: false
  });
  const value = { summary: String(output.summary ?? ''), priorities: (output.priorities ?? []).map(String).slice(0, 6) };
  await prisma.logHealthRuns.update({ where: { id: runId }, data: { aiSummary: JSON.stringify(value) } });
  return value;
};

// ===================== Source check of filtering candidates =====================

const REVIEW_MAX_RECS = 12;
const REVIEW_MAX_SOURCES = 4;

const REVIEW_SYSTEM = `You check one log filtering recommendation for a SOC against excerpts from trusted documentation (vendor documentation and public security guidance). Follow these rules exactly:
1. Use only the facts and the excerpts given. Do not add event names, event IDs, field names, product behaviour, numbers, risks, compliance rules or advice that are not written in them. Do not use what you know from elsewhere.
2. Every claim in "reason" must be backed by a citation: copy one or two sentences from an excerpt into "quote" word for word (at most 300 characters) and give the excerpt's source number. Quotes are checked against the excerpts; a quote that is not found word for word is thrown away.
3. If no excerpt talks about this event (or its log type) and its value for security monitoring, investigation, audit or noise, answer verdict "no_evidence", the given action, no citations and reason "No trusted source covers this event."
4. verdict: "supports" when the excerpts show the event is routine, high volume or of little security value; "caution" when they show it has some security or investigation value; "against" when they show it is needed for detection, investigation, audit or compliance.
5. action: keep the given action or choose one that removes less (drop, then sample, then aggregate, then keep). Never choose one that removes more.
6. "reason": plain English, at most 3 sentences, only what the quotes say.`;

const reviewOne = async (
  rec: { id: string; logType: string; eventType: string | null; productEventType: string | null; events: bigint; share: number; action: string; reason: string },
  llm: Awaited<ReturnType<typeof requireLlm>>,
  search: NonNullable<Awaited<ReturnType<typeof getWebSearchConfig>>>
): Promise<IRecReview> => {
  const target = { logType: rec.logType, eventType: rec.eventType, productEventType: rec.productEventType };
  const words = rec.logType.replace(/_/g, ' ').toLowerCase();
  const what = rec.productEventType || (rec.eventType ?? '').replace(/_/g, ' ').toLowerCase();
  const queries = [
    `${words} ${what} event log`,
    `${words} ${what} security monitoring logging`,
    `Google SecOps ${rec.logType} parser ${rec.eventType ?? ''}`.trim()
  ];
  const hits = new Map<string, { title: string; url: string }>();
  for (const query of queries) {
    const found = await runSearch(search, query, 10).catch(() => []);
    for (const hit of found) if (isTrustedSource(hit.url) && !hits.has(hit.url)) hits.set(hit.url, { title: hit.title, url: hit.url });
  }
  const terms = sourceTerms(target);
  const sources: { title: string; url: string; text: string }[] = [];
  for (const hit of [...hits.values()].slice(0, 8)) {
    if (sources.length >= REVIEW_MAX_SOURCES) break;
    const page = await fetchArticleText(hit.url).catch(() => null);
    const excerpts = page ? excerptsFor(page, terms) : [];
    if (excerpts.length) sources.push({ ...hit, text: excerpts.join('\n...\n') });
  }
  const current = rec.action as IRecReview['action'];
  if (!sources.length) return settleReview({ current, answer: {}, sources: [], model: null, now: new Date() });

  // Only aggregates and public text go to the AI: no client name, no raw logs.
  const facts = {
    logType: rec.logType,
    eventType: rec.eventType,
    productEventType: rec.productEventType,
    shareOfClientEventsPct: Math.round(rec.share * 1000) / 10,
    eventsInPeriod: Number(rec.events),
    readByDetectionRules: false,
    currentAction: rec.action,
    currentReason: rec.reason
  };
  const excerptText = sources.map((src, i) => `[${i + 1}] ${src.title}\nURL: ${src.url}\n${src.text}`).join('\n\n---\n\n');
  const answer = await generateJson<{ verdict: string; action: string; reason: string; citations: { source: number; quote: string }[] }>(llm, {
    system: REVIEW_SYSTEM,
    content: [{ type: 'text', text: `Recommendation:\n${JSON.stringify(facts)}\n\nExcerpts:\n\n${excerptText}` }],
    schema: {
      type: 'object',
      properties: {
        verdict: { type: 'string', enum: ['supports', 'caution', 'against', 'no_evidence'] },
        action: { type: 'string', enum: Object.keys(ACTION_ORDER) },
        reason: { type: 'string' },
        citations: {
          type: 'array',
          items: { type: 'object', properties: { source: { type: 'number' }, quote: { type: 'string' } }, required: ['source', 'quote'], additionalProperties: false }
        }
      },
      required: ['verdict', 'action', 'reason', 'citations'],
      additionalProperties: false
    },
    strictSchema: false
  });
  return settleReview({ current, answer, sources, model: llm.name, now: new Date() });
};

const reviewStep = (runId: string, text: string | null) => prisma.logHealthRuns.update({ where: { id: runId }, data: { reviewStep: text } });

// Starts the source check of the biggest proposed candidates of a finished run;
// it continues in the background (Cloudflare cuts requests at 100 s).
// Scope of a source check: the biggest proposed candidates (default), every
// candidate of one log type, or the rows picked by hand.
export interface IReviewScope {
  logTypes?: string[] | null;
  recIds?: string[] | null;
}
const REVIEW_MAX_MANUAL = 25;

export const startReview = async (runId: string, scope: IReviewScope = {}): Promise<number> => {
  const run = await prisma.logHealthRuns.findFirst({ where: { id: runId, deletedAt: null } });
  if (!run) throw new ApiError(404, 'Analysis not found.');
  if (run.status !== 'done') throw new ApiError(400, 'The analysis has not finished.');
  if (run.reviewStatus === 'running' && run.updatedAt.getTime() > Date.now() - 30 * 60_000) {
    throw new ApiError(409, 'The source check of this analysis is still running.');
  }
  const llm = await requireLlm();
  const search = (await getWebSearchConfig()) ?? builtinSearchConfig();
  if (!search) throw new ApiError(400, 'No web search is available. Set a search backend in Admin > Integrations.');
  const manual = !!(scope.logTypes?.length || scope.recIds?.length);
  const recs = await prisma.logFilterRecs.findMany({
    where: {
      runId,
      label: 'candidate',
      ...(scope.recIds?.length ? { id: { in: scope.recIds } } : scope.logTypes?.length ? { logType: { in: scope.logTypes } } : { status: 'proposed' })
    },
    orderBy: { savingEvents: 'desc' },
    take: manual ? REVIEW_MAX_MANUAL : REVIEW_MAX_RECS
  });
  if (!recs.length) throw new ApiError(400, manual ? 'No filtering candidate matches this choice.' : 'No proposed filtering candidate to check.');
  const scopeText = scope.recIds?.length ? `${recs.length} chosen row(s)` : scope.logTypes?.length ? `log type(s) ${scope.logTypes.join(', ')}` : `the ${recs.length} biggest proposed candidates`;
  await prisma.logHealthRuns.update({ where: { id: runId }, data: { reviewStatus: 'running', reviewStep: `Starting (${scopeText})`, reviewMessage: null } });
  void (async () => {
    let found = 0;
    let failed = 0;
    for (const [index, rec] of recs.entries()) {
      await reviewStep(runId, `${index + 1}/${recs.length}: ${rec.logType} · ${rec.productEventType ?? rec.eventType ?? '-'}`);
      try {
        const review = await reviewOne(rec, llm, search);
        if (review.verdict !== 'no_evidence') found++;
        await prisma.logFilterRecs.update({ where: { id: rec.id }, data: { review: JSON.stringify(review) } });
      } catch {
        failed++;
      }
    }
    await prisma.logHealthRuns.update({
      where: { id: runId },
      data: {
        reviewStatus: 'done',
        reviewStep: null,
        reviewedAt: new Date(),
        reviewMessage: `${scopeText}: ${recs.length} candidate(s) checked, ${found} with trusted sources, ${recs.length - found - failed} without${failed ? `, ${failed} failed` : ''}.`
      }
    });
  })().catch(async (error: unknown) => {
    await prisma.logHealthRuns.update({
      where: { id: runId },
      data: { reviewStatus: 'failed', reviewStep: null, reviewMessage: error instanceof Error ? error.message : 'Source check failed.' }
    });
  });
  return recs.length;
};
