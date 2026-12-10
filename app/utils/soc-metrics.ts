import { ApiError } from '@/utils/api-handler';
import { tenantSummaries } from '@/utils/ingestion-sla';
import { jiraConfigured } from '@/utils/integrations';
import prisma from '@/utils/prisma';
import 'server-only';

// SOC Metrics: incidents from Jira, Google SecOps, AgenticSOC ticket checking and
// the AgenticSOC API are stored in soc_incidents; every figure is worked out here.

export const PRIORITIES = ['P1', 'P2', 'P3', 'P4'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const SOURCES = ['jira', 'secops', 'ticket', 'api'] as const;
export type IncidentSource = (typeof SOURCES)[number];
export const VERDICTS = ['true_positive', 'false_positive', 'benign'] as const;
export type Verdict = (typeof VERDICTS)[number];
export const STAGES = ['detect', 'acknowledge', 'notify', 'contain', 'remediate', 'close'] as const;
export type Stage = (typeof STAGES)[number];
// One SLA for every incident: Response (= acknowledge), Notify, Remediate, Close.
const TARGET_STAGES = ['acknowledge', 'notify', 'remediate', 'close'] as const;
type TargetStage = (typeof TARGET_STAGES)[number];
export type SlaStage = TargetStage;

// One Jira SLA as Jira measured it.
export interface IJiraSlaStage {
  breached: boolean;
  done: boolean; // the cycle has stopped
  elapsedMins: number | null;
  goalMins: number | null;
}
export type IJiraSla = Partial<Record<SlaStage, IJiraSlaStage>>;

export type ITargets = Record<Priority, Record<TargetStage, number>>; // minutes

// The same goals as the Jira SLAs (Critical/High/Medium/Low, Severity 1-4).
export const DEFAULT_TARGETS: ITargets = {
  P1: { acknowledge: 30, notify: 15, remediate: 240, close: 1440 },
  P2: { acknowledge: 120, notify: 30, remediate: 480, close: 2880 },
  P3: { acknowledge: 240, notify: 60, remediate: 1440, close: 4320 },
  P4: { acknowledge: 1440, notify: 240, remediate: 4320, close: 7200 }
};

// Jira fields read for each incident value. Dates may be ISO strings, Jira SLA
// fields (the end of the last cycle is used) or "MMMM d, yyyy HH:mm:ss" in WIB.
export interface IJiraFields {
  priority: string;
  client: string;
  caseId: string;
  verdict: string;
  useCase: string;
  ruleName: string;
  logSource: string;
  tactic: string;
  firstEvent: string;
  detected: string;
  acknowledged: string;
  notified: string;
  contained: string;
  remediated: string;
  closed: string;
  // Jira Service Management SLA fields (met/breached as Jira measures them).
  slaResponse: string;
  slaNotify: string;
  slaRemediate: string;
  slaClose: string;
}

export const DEFAULT_JIRA_FIELDS: IJiraFields = {
  priority: 'priority',
  client: 'customfield_10002',
  caseId: 'customfield_10127',
  verdict: '',
  useCase: '',
  ruleName: '',
  logSource: '',
  tactic: '',
  firstEvent: 'customfield_11154',
  detected: 'customfield_11155',
  acknowledged: '',
  notified: 'created',
  contained: '',
  remediated: 'resolutiondate',
  closed: 'resolutiondate',
  slaResponse: 'customfield_10056', // Time to first response
  slaNotify: 'customfield_11224', // Time to Notify
  slaRemediate: 'customfield_11225', // Time to Remediate
  slaClose: 'customfield_11226' // Time to Close
};
export const DEFAULT_JQL = 'created >= -90d ORDER BY created DESC';

export const SYNC_MINUTE_OPTIONS = [5, 15, 30, 60, 180];

export interface ISyncState {
  at: string;
  ok: boolean;
  message: string;
  count: number;
}
// Sync jobs: the incident sources plus the SecOps log ingestion (service account).
export type SyncJob = IncidentSource | 'ingestion' | 'rules';

export interface ISocSettings {
  targets: ITargets;
  jiraEnabled: boolean;
  jiraJql: string;
  jiraFields: IJiraFields;
  secopsEnabled: boolean;
  ticketEnabled: boolean;
  ingestionEnabled: boolean;
  rulesEnabled: boolean;
  syncMinutes: number;
  syncStatus: Partial<Record<SyncJob, ISyncState>>;
  syncRunning: boolean;
  syncStarted: string | null;
  updatedAt: string | null;
}

const parseJson = <T>(value: string | null | undefined, fallback: T): T => {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
};

const cleanTargets = (value: unknown): ITargets => {
  const input = (value && typeof value === 'object' ? value : {}) as Record<string, Record<string, unknown>>;
  const targets = {} as ITargets;
  for (const p of PRIORITIES) {
    targets[p] = { ...DEFAULT_TARGETS[p] };
    for (const stage of TARGET_STAGES) {
      const minutes = Number(input[p]?.[stage]);
      if (Number.isFinite(minutes) && minutes > 0 && minutes <= 60 * 24 * 60) targets[p][stage] = Math.round(minutes);
    }
  }
  return targets;
};

const cleanFields = (value: unknown): IJiraFields => {
  const input = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const fields = { ...DEFAULT_JIRA_FIELDS };
  for (const key of Object.keys(fields) as (keyof IJiraFields)[]) {
    if (typeof input[key] === 'string') {
      const name = (input[key] as string).trim();
      if (name && !/^[A-Za-z0-9_.-]{1,60}$/.test(name)) throw new ApiError(400, `Jira field "${key}" is not a valid field id.`);
      fields[key] = name;
    }
  }
  return fields;
};

export const getSocSettings = async (): Promise<ISocSettings> => {
  const row = await prisma.socMetricSettings.findUnique({ where: { id: 'default' } });
  return {
    targets: cleanTargets(parseJson(row?.targets, {})),
    jiraEnabled: row?.jiraEnabled ?? false,
    jiraJql: row?.jiraJql || DEFAULT_JQL,
    jiraFields: { ...DEFAULT_JIRA_FIELDS, ...parseJson<Partial<IJiraFields>>(row?.jiraFields, {}) },
    secopsEnabled: row?.secopsEnabled ?? false,
    ticketEnabled: row?.ticketEnabled ?? true,
    ingestionEnabled: row?.ingestionEnabled ?? false,
    rulesEnabled: row?.rulesEnabled ?? false,
    syncMinutes: SYNC_MINUTE_OPTIONS.includes(row?.syncMinutes ?? 0) ? row!.syncMinutes : 60,
    syncStatus: parseJson(row?.syncStatus, {}),
    syncRunning: row?.syncRunning ?? false,
    syncStarted: row?.syncStarted?.toISOString() ?? null,
    updatedAt: row?.updatedAt?.toISOString() ?? null
  };
};

export const saveSocSettings = async (body: Record<string, unknown>, userId: string): Promise<ISocSettings> => {
  const current = await getSocSettings();
  const jql = typeof body.jiraJql === 'string' ? body.jiraJql.trim() : current.jiraJql;
  if (jql.length > 2000) throw new ApiError(400, 'The JQL is too long (max 2000 characters).');
  const data = {
    targets: JSON.stringify(body.targets !== undefined ? cleanTargets(body.targets) : current.targets),
    jiraEnabled: typeof body.jiraEnabled === 'boolean' ? body.jiraEnabled : current.jiraEnabled,
    jiraJql: jql || DEFAULT_JQL,
    jiraFields: JSON.stringify(body.jiraFields !== undefined ? cleanFields(body.jiraFields) : current.jiraFields),
    secopsEnabled: typeof body.secopsEnabled === 'boolean' ? body.secopsEnabled : current.secopsEnabled,
    ticketEnabled: typeof body.ticketEnabled === 'boolean' ? body.ticketEnabled : current.ticketEnabled,
    ingestionEnabled: typeof body.ingestionEnabled === 'boolean' ? body.ingestionEnabled : current.ingestionEnabled,
    rulesEnabled: typeof body.rulesEnabled === 'boolean' ? body.rulesEnabled : current.rulesEnabled,
    syncMinutes: SYNC_MINUTE_OPTIONS.includes(Number(body.syncMinutes)) ? Number(body.syncMinutes) : current.syncMinutes,
    updatedById: userId
  };
  await prisma.socMetricSettings.upsert({ where: { id: 'default' }, update: data, create: { id: 'default', ...data } });
  return getSocSettings();
};

// ===== Normalising values from any source =====

export const normalizePriority = (raw: unknown): Priority | null => {
  if (raw === null || raw === undefined) return null;
  const value = String(raw).trim().toLowerCase().replace(/^priority_/, '');
  if (!value) return null;
  if (/^p?[1-4]$/.test(value)) return `P${value.replace('p', '')}` as Priority;
  // The severity word wins over a number: Jira names such as "Sev 1 - High" are
  // High (P2), and "Critical (Severity 1)" is Critical (P1).
  if (/\b(critical|highest|blocker|urgent|very ?high)\b/.test(value)) return 'P1';
  if (/\b(high|major)\b/.test(value)) return 'P2';
  if (/\b(medium|normal|moderate)\b/.test(value)) return 'P3';
  if (/\b(low|lowest|minor|trivial|info|informational)\b/.test(value)) return 'P4';
  // Only a number: "Sev 2", "Severity 3", "P1 - ...".
  const n = /^(?:sev(?:erity)?[ _-]?|p)([1-4])\b/.exec(value)?.[1];
  return n ? (`P${n}` as Priority) : null;
};

export const normalizeVerdict = (raw: unknown): Verdict | null => {
  if (raw === null || raw === undefined) return null;
  const value = String(raw).trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!value) return null;
  if (/^(true_positive|tp|malicious|confirmed|incident|real)/.test(value)) return 'true_positive';
  if (/^(false_positive|fp|not_malicious|false_alarm|misfire)/.test(value) || value.includes('false_positive'))
    return 'false_positive';
  if (/^(benign|benign_true_positive|btp|expected|legit|authori[sz]ed|maintenance|test|harmless)/.test(value))
    return 'benign';
  return null;
};

const toDate = (raw: unknown): Date | null => {
  if (raw === null || raw === undefined || raw === '') return null;
  const date = raw instanceof Date ? raw : typeof raw === 'number' ? new Date(raw) : new Date(String(raw));
  if (isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  return year >= 2000 && year <= 2100 ? date : null;
};

const text = (raw: unknown, max: number): string | null => {
  if (raw === null || raw === undefined) return null;
  const value = String(raw).trim();
  return value ? value.slice(0, max) : null;
};

export interface IIncidentInput {
  externalId: string;
  caseId?: string | null;
  customerId?: string | null;
  clientLabel?: string | null;
  title: string;
  priority?: unknown;
  status?: string | null;
  isClosed?: boolean;
  verdict?: unknown;
  useCase?: string | null;
  ruleName?: string | null;
  logSource?: string | null;
  tactic?: string | null;
  assignee?: string | null;
  url?: string | null;
  firstEventAt?: unknown;
  detectedAt: unknown;
  acknowledgedAt?: unknown;
  notifiedAt?: unknown;
  containedAt?: unknown;
  remediatedAt?: unknown;
  closedAt?: unknown;
  jiraSla?: IJiraSla | null;
}

// Client lookup by id, code, name, Jira project or Jira organisation id.
export const customerMatcher = async (): Promise<(label: unknown) => string | null> => {
  const customers = await prisma.customers.findMany({
    select: { id: true, code: true, name: true, jiraProject: true, jiraOrganizationId: true },
    where: { deletedAt: null }
  });
  const index = new Map<string, string>();
  for (const c of customers) {
    for (const key of [c.id, c.code, c.name, c.jiraProject, c.jiraOrganizationId?.toString()]) {
      if (key) index.set(key.trim().toLowerCase(), c.id);
    }
  }
  return (label: unknown): string | null => {
    const values = Array.isArray(label) ? label : [label];
    for (const value of values) {
      if (value === null || value === undefined) continue;
      const found = index.get(String(value).trim().toLowerCase());
      if (found) return found;
    }
    return null;
  };
};

export type IncidentRow = Parameters<typeof prisma.socIncidents.create>[0]['data'];

export const toIncidentRow = (
  source: IncidentSource,
  input: IIncidentInput,
  matchCustomer: (label: unknown) => string | null
): IncidentRow => {
  const externalId = text(input.externalId, 100);
  if (!externalId) throw new ApiError(400, 'externalId is required.');
  const title = text(input.title, 500);
  if (!title) throw new ApiError(400, `${externalId}: title is required.`);
  const detectedAt = toDate(input.detectedAt);
  if (!detectedAt) throw new ApiError(400, `${externalId}: detectedAt must be a date (ISO 8601).`);
  const closedAt = toDate(input.closedAt);
  const customerId =
    (input.customerId && matchCustomer(input.customerId)) || matchCustomer(input.clientLabel) || null;
  if (input.customerId && !customerId) throw new ApiError(400, `${externalId}: client "${input.customerId}" is not known.`);
  return {
    source,
    externalId,
    caseId: text(input.caseId, 100),
    customerId,
    clientLabel: text(input.clientLabel, 150),
    title,
    priority: normalizePriority(input.priority),
    status: text(input.status, 80),
    isClosed: input.isClosed ?? !!closedAt,
    verdict: normalizeVerdict(input.verdict),
    useCase: text(input.useCase, 200),
    ruleName: text(input.ruleName, 300),
    logSource: text(input.logSource, 100),
    tactic: text(input.tactic, 100),
    assignee: text(input.assignee, 150),
    url: input.url && /^https?:\/\//i.test(String(input.url)) ? text(input.url, 500) : null,
    firstEventAt: toDate(input.firstEventAt),
    detectedAt,
    acknowledgedAt: toDate(input.acknowledgedAt),
    notifiedAt: toDate(input.notifiedAt),
    containedAt: toDate(input.containedAt),
    remediatedAt: toDate(input.remediatedAt),
    closedAt,
    jiraSla: input.jiraSla && Object.keys(input.jiraSla).length ? JSON.stringify(input.jiraSla) : null,
    deletedAt: null
  };
};

export const upsertIncidentRows = async (rows: IncidentRow[]): Promise<{ created: number; updated: number }> => {
  let created = 0;
  let updated = 0;
  for (let i = 0; i < rows.length; i += 50) {
    const chunk = rows.slice(i, i + 50);
    const existing = await prisma.socIncidents.findMany({
      select: { source: true, externalId: true },
      where: { OR: chunk.map((row) => ({ source: row.source, externalId: row.externalId })) }
    });
    const known = new Set(existing.map((row) => `${row.source}|${row.externalId}`));
    await prisma.$transaction(
      chunk.map((row) =>
        prisma.socIncidents.upsert({
          where: { source_externalId: { source: row.source, externalId: row.externalId } },
          update: row,
          create: row
        })
      )
    );
    for (const row of chunk) {
      if (known.has(`${row.source}|${row.externalId}`)) updated++;
      else created++;
    }
  }
  return { created, updated };
};

// ===== Metrics =====

const DAY = 86_400_000;

export interface IMetricsQuery {
  from: Date;
  to: Date;
  customerId?: string | null;
  source?: IncidentSource | null;
  bucket?: TrendBucket | null; // null: automatic
}

export const TREND_BUCKETS = ['day', 'week', 'month'] as const;
export type TrendBucket = (typeof TREND_BUCKETS)[number];
export const MAX_DAY_BUCKETS = 92; // longer periods fall back to weeks

export const parseMetricsQuery = (query: Record<string, unknown>, forcedCustomerId?: string | null): IMetricsQuery => {
  const now = Date.now();
  const days = Math.min(Math.max(Number(query.days) || 30, 1), 730);
  let to = toDate(query.to) ?? new Date(now);
  let from = toDate(query.from) ?? new Date(to.getTime() - days * DAY);
  if (from > to) [from, to] = [to, from];
  if (to.getTime() - from.getTime() > 730 * DAY) from = new Date(to.getTime() - 730 * DAY);
  const source = SOURCES.includes(query.source as IncidentSource) ? (query.source as IncidentSource) : null;
  const customerId = forcedCustomerId ?? (typeof query.customerId === 'string' && query.customerId ? query.customerId : null);
  const bucket = TREND_BUCKETS.includes(query.bucket as TrendBucket) ? (query.bucket as TrendBucket) : null;
  return { from, to, customerId, source, bucket };
};

type Incident = Awaited<ReturnType<typeof loadIncidents>>[number];

const loadIncidents = async (where: { from?: Date; to?: Date; customerId?: string | null; source?: IncidentSource | null; openOnly?: boolean }) => {
  const rows = await prisma.socIncidents.findMany({
    where: {
      deletedAt: null,
      ...(where.from || where.to ? { detectedAt: { ...(where.from && { gte: where.from }), ...(where.to && { lt: where.to }) } } : {}),
      ...(where.customerId && { customerId: where.customerId }),
      ...(where.source && { source: where.source }),
      ...(where.openOnly && { isClosed: false })
    },
    orderBy: { detectedAt: 'asc' },
    take: 50_000
  });
  if (where.source) return rows;
  // The same incident can come from several sources: Jira wins over the AgenticSOC
  // ticket record of the same key, and over the SecOps case it was raised from.
  const jiraKeys = new Set(rows.filter((r) => r.source === 'jira').map((r) => r.externalId));
  const linkedCases = new Set(rows.filter((r) => r.caseId && r.source !== 'secops').map((r) => r.caseId as string));
  return rows.filter(
    (r) =>
      !(r.source === 'ticket' && jiraKeys.has(r.externalId)) &&
      !(r.source === 'secops' && linkedCases.has(r.externalId))
  );
};

const minutesBetween = (start: Date | null, end: Date | null): number | null => {
  if (!start || !end) return null;
  const minutes = (end.getTime() - start.getTime()) / 60_000;
  return minutes >= 0 ? minutes : null;
};

const stageMinutes = (i: Incident, stage: Stage): number | null => {
  switch (stage) {
    case 'detect':
      return minutesBetween(i.firstEventAt, i.detectedAt);
    case 'acknowledge':
      return minutesBetween(i.detectedAt, i.acknowledgedAt);
    case 'notify':
      return minutesBetween(i.detectedAt, i.notifiedAt);
    case 'contain':
      return minutesBetween(i.detectedAt, i.containedAt);
    case 'remediate':
      return minutesBetween(i.detectedAt, i.remediatedAt);
    case 'close':
      return minutesBetween(i.detectedAt, i.closedAt);
  }
};

const mean = (values: number[]): number | null =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const ratio = (part: number, whole: number): number | null => (whole ? (part / whole) * 100 : null);

interface IStageStat {
  mean: number | null;
  median: number | null;
  count: number;
}
const stageStat = (incidents: Incident[], stage: Stage): IStageStat => {
  const values = incidents.map((i) => stageMinutes(i, stage)).filter((v): v is number => v !== null);
  return { mean: mean(values), median: median(values), count: values.length };
};

export interface ISlaRules {
  targets: ITargets;
}
interface ISlaBreach {
  stage: SlaStage;
  minutes: number | null;
  target: number | null;
}

const jiraSlaOf = (i: Incident): IJiraSla | null => {
  if (!i.jiraSla) return null;
  try {
    return JSON.parse(i.jiraSla) as IJiraSla;
  } catch {
    return null;
  }
};

// The time of one SLA stage of one incident. When Jira measures the stage
// (its SLA field), Jira's elapsed time is used, which follows Jira's calendar
// and pauses; a clock still running counts only once it is past the target.
// Otherwise the time from detection to the stage. null = not measured yet.
const slaMinutes = (i: Incident, stage: SlaStage, target: number, jira: IJiraSla | null): { minutes: number; running: boolean } | null => {
  const s = jira?.[stage];
  if (s && s.elapsedMins !== null) {
    if (s.done) return { minutes: s.elapsedMins, running: false };
    return s.elapsedMins > target ? { minutes: s.elapsedMins, running: true } : null;
  }
  const minutes = stageMinutes(i, stage);
  return minutes === null ? null : { minutes, running: false };
};

// One SLA for every source: each stage is compared with the target of the
// incident's priority (Settings > SLA targets, the same goals as Jira). An
// incident is measured once one stage is, and meets its SLA when no measured
// stage is over target.
const slaCheck = (i: Incident, rules: ISlaRules): { measured: boolean; met: boolean; breached: ISlaBreach[] } => {
  const target = rules.targets[(i.priority as Priority) ?? 'P4'] ?? rules.targets.P4;
  const jira = jiraSlaOf(i);
  const breached: ISlaBreach[] = [];
  let measured = false;
  for (const stage of TARGET_STAGES) {
    const m = slaMinutes(i, stage, target[stage], jira);
    if (!m) continue;
    measured = true;
    if (m.minutes > target[stage]) breached.push({ stage, minutes: m.minutes, target: target[stage] });
  }
  return { measured, met: measured && !breached.length, breached };
};

// SLA per stage: met, breached, and breached while Jira's clock still runs.
export interface IStageSla {
  met: number;
  breached: number;
  running: number;
}
const stageSla = (incidents: Incident[], rules: ISlaRules): Record<SlaStage, IStageSla> => {
  const out = Object.fromEntries(TARGET_STAGES.map((s) => [s, { met: 0, breached: 0, running: 0 }])) as Record<SlaStage, IStageSla>;
  for (const i of incidents) {
    const target = rules.targets[(i.priority as Priority) ?? 'P4'] ?? rules.targets.P4;
    const jira = jiraSlaOf(i);
    for (const stage of TARGET_STAGES) {
      const m = slaMinutes(i, stage, target[stage], jira);
      if (!m) continue;
      if (m.minutes > target[stage]) {
        out[stage].breached++;
        if (m.running) out[stage].running++;
      } else out[stage].met++;
    }
  }
  return out;
};

const verdictCounts = (incidents: Incident[]) => {
  const tp = incidents.filter((i) => i.verdict === 'true_positive').length;
  const fp = incidents.filter((i) => i.verdict === 'false_positive').length;
  const benign = incidents.filter((i) => i.verdict === 'benign').length;
  return { tp, fp, benign, withVerdict: tp + fp + benign, unknown: incidents.length - tp - fp - benign };
};

const summarize = (incidents: Incident[], rules: ISlaRules) => {
  const verdicts = verdictCounts(incidents);
  const sla = incidents.map((i) => slaCheck(i, rules));
  const measured = sla.filter((s) => s.measured).length;
  const met = sla.filter((s) => s.met).length;
  return {
    incidents: incidents.length,
    closed: incidents.filter((i) => i.isClosed).length,
    fpRate: ratio(verdicts.fp, verdicts.withVerdict),
    tpRate: ratio(verdicts.tp, verdicts.withVerdict),
    verdicts,
    sla: { value: ratio(met, measured), met, measured, breached: measured - met },
    slaStages: stageSla(incidents, rules),
    stages: Object.fromEntries(STAGES.map((stage) => [stage, stageStat(incidents, stage)])) as Record<Stage, IStageStat>
  };
};

const startOfWeek = (date: Date): Date => {
  // Weeks start on Monday, in WIB (UTC+7).
  const local = new Date(date.getTime() + 7 * 3600_000);
  const day = (local.getUTCDay() + 6) % 7;
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - day);
  return new Date(start - 7 * 3600_000);
};
const startOfDay = (date: Date): Date => {
  // Midnight WIB (UTC+7).
  const local = new Date(date.getTime() + 7 * 3600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 7 * 3600_000);
};
const startOfMonth = (date: Date): Date => {
  const local = new Date(date.getTime() + 7 * 3600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - 7 * 3600_000);
};
const nextMonth = (date: Date): Date => {
  const local = new Date(date.getTime() + 7 * 3600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1) - 7 * 3600_000);
};

const topBy = <T>(items: Incident[], key: (i: Incident) => string | null, build: (name: string, list: Incident[]) => T, limit = 10) => {
  const groups = new Map<string, Incident[]>();
  for (const i of items) {
    const name = key(i);
    if (!name) continue;
    groups.set(name, [...(groups.get(name) ?? []), i]);
  }
  return [...groups.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name, list]) => build(name, list));
};

const demcFigures = async (customerId: string | null | undefined, from: Date, to: Date) => {
  const since30d = new Date(Date.now() - 30 * DAY);
  const ruleWhere = { deletedAt: null, ...(customerId && { customerId }) };
  const [live, pending, changed30d, techniqueTotal, liveRules, hunts, tenants] = await Promise.all([
    prisma.detailRules.count({ where: { ...ruleWhere, chronicleLiveStatus: true, NOT: { chronicleArchive: true } } }),
    prisma.detailRules.count({ where: { ...ruleWhere, isPendingDeployment: true } }),
    prisma.detailRules.count({ where: { ...ruleWhere, updatedAt: { gte: since30d } } }),
    prisma.techniques.count({ where: { deletedAt: null, parentTechniqueId: null } }),
    prisma.detailRules.findMany({
      select: {
        rule: {
          select: {
            useCase: { select: { techniques: { select: { code: true, parentTechnique: { select: { code: true } } } } } }
          }
        }
      },
      where: { ...ruleWhere, chronicleLiveStatus: true, NOT: { chronicleArchive: true } }
    }),
    prisma.tiHuntLogs.findMany({
      select: { result: true },
      where: { ranAt: { gte: from, lt: to }, ...(customerId && { customerId }) }
    }),
    tenantSummaries(7, customerId ?? undefined)
  ]);
  const covered = new Set<string>();
  for (const row of liveRules) {
    for (const technique of row.rule.useCase.techniques) covered.add(technique.parentTechnique?.code ?? technique.code);
  }
  const monitored = tenants.filter((t) => t.monitored && t.monitoredHosts > 0);
  const slas = monitored.map((t) => t.sla).filter((v): v is number => v !== null);
  return {
    detection: { live, pending, changed30d },
    coverage: { covered: covered.size, total: techniqueTotal, value: ratio(covered.size, techniqueTotal) },
    telemetry: {
      hosts: monitored.reduce((s, t) => s + t.monitoredHosts, 0),
      up: monitored.reduce((s, t) => s + t.up, 0),
      down: monitored.reduce((s, t) => s + t.open, 0),
      sla: mean(slas)
    },
    hunting: {
      runs: hunts.length,
      withFindings: hunts.filter((h) => h.result === 'hits').length,
      hitRate: ratio(hunts.filter((h) => h.result === 'hits').length, hunts.filter((h) => h.result !== 'error').length)
    }
  };
};

// When incidents arrive: day of week (Mon = 0) by hour, in WIB (UTC+7).
const arrivalHeatmap = (incidents: Incident[]): number[][] => {
  const grid = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const i of incidents) {
    const local = new Date(i.detectedAt.getTime() + 7 * 3600_000);
    grid[(local.getUTCDay() + 6) % 7][local.getUTCHours()] += 1;
  }
  return grid;
};

// How long the open incidents have been waiting, per priority.
const BACKLOG_BUCKETS = [
  { key: 'lt4h', label: '< 4 h', maxHours: 4 },
  { key: 'lt24h', label: '4-24 h', maxHours: 24 },
  { key: 'lt3d', label: '1-3 d', maxHours: 72 },
  { key: 'lt7d', label: '3-7 d', maxHours: 168 },
  { key: 'older', label: '> 7 d', maxHours: Infinity }
] as const;
const backlogAging = (open: Incident[]) => {
  const now = Date.now();
  return BACKLOG_BUCKETS.map((bucket, index) => {
    const minHours = index ? BACKLOG_BUCKETS[index - 1].maxHours : 0;
    const list = open.filter((i) => {
      const hours = (now - i.detectedAt.getTime()) / 3600_000;
      return hours >= minHours && hours < bucket.maxHours;
    });
    return {
      key: bucket.key,
      label: bucket.label,
      total: list.length,
      byPriority: Object.fromEntries([...PRIORITIES, 'none'].map((p) => [p, list.filter((i) => (i.priority ?? 'none') === p).length]))
    };
  });
};

// AI triage runs (AgenticSOC alert triage) in the period, and how often the AI
// verdict matched the analyst's final verdict on the same case or alert.
// escalate ~ true positive; close ~ false positive or benign; investigate is
// left out of the agreement figure.
const aiTriageFigures = async (customerId: string | null | undefined, from: Date, to: Date, incidents: Incident[]) => {
  const rows = await prisma.tiSecopsAnalyses.findMany({
    select: { status: true, result: true, startedAt: true, finishedAt: true, externalId: true, source: true },
    where: { startedAt: { gte: from, lt: to }, ...(customerId && { customerId }) },
    take: 20_000
  });
  const verdicts = { escalate: 0, investigate: 0, close: 0 };
  const durations: number[] = [];
  const byExternal = new Map<string, string>();
  for (const row of rows) {
    if (row.finishedAt && row.status === 'done') durations.push((row.finishedAt.getTime() - row.startedAt.getTime()) / 60_000);
    if (row.status !== 'done' || !row.result) continue;
    try {
      const verdict = (JSON.parse(row.result) as { assessment?: { verdict?: string } }).assessment?.verdict;
      if (verdict === 'escalate' || verdict === 'investigate' || verdict === 'close') {
        verdicts[verdict] += 1;
        byExternal.set(row.externalId, verdict);
      }
    } catch {
      // older result shape: not counted
    }
  }
  let compared = 0;
  let agreed = 0;
  for (const i of incidents) {
    if (!i.verdict) continue;
    const ai = byExternal.get(i.externalId) ?? (i.caseId ? byExternal.get(i.caseId) : undefined);
    if (!ai || ai === 'investigate') continue;
    compared += 1;
    if ((ai === 'escalate') === (i.verdict === 'true_positive')) agreed += 1;
  }
  return {
    runs: rows.length,
    done: rows.filter((r) => r.status === 'done').length,
    failed: rows.filter((r) => r.status === 'failed').length,
    fromPlaybook: rows.filter((r) => r.source === 'playbook').length,
    verdicts,
    meanMinutes: mean(durations),
    agreement: { compared, agreed, value: ratio(agreed, compared) }
  };
};

// One 0-100 figure from the parts that have data, each weighted.
const healthScore = (parts: { key: string; value: number | null; weight: number }[]) => {
  const present = parts.filter((p) => p.value !== null) as { key: string; value: number; weight: number }[];
  const weight = present.reduce((s, p) => s + p.weight, 0);
  return {
    value: weight ? Math.round(present.reduce((s, p) => s + Math.max(0, Math.min(100, p.value)) * p.weight, 0) / weight) : null,
    parts: parts.map((p) => ({ ...p, value: p.value === null ? null : Math.round(p.value * 10) / 10 }))
  };
};

export const computeSocMetrics = async (query: IMetricsQuery) => {
  const settings = await getSocSettings();
  const { targets } = settings;
  const rules: ISlaRules = { targets };
  const span = query.to.getTime() - query.from.getTime();
  const prevFrom = new Date(query.from.getTime() - span);
  const scope = { customerId: query.customerId, source: query.source };
  const [incidents, previous, openNow, customers, sourceCounts, demc] = await Promise.all([
    loadIncidents({ ...scope, from: query.from, to: query.to }),
    loadIncidents({ ...scope, from: prevFrom, to: query.from }),
    loadIncidents({ ...scope, openOnly: true }),
    prisma.customers.findMany({ select: { id: true, name: true }, where: { deletedAt: null } }),
    prisma.socIncidents.groupBy({
      by: ['source'],
      _count: { _all: true },
      _max: { updatedAt: true },
      where: { deletedAt: null, ...(query.customerId && { customerId: query.customerId }) }
    }),
    demcFigures(query.customerId, query.from, query.to)
  ]);
  const aiTriage = await aiTriageFigures(query.customerId, query.from, query.to, incidents);
  const customerName = new Map(customers.map((c) => [c.id, c.name]));

  const current = summarize(incidents, rules);
  const prior = summarize(previous, rules);

  const byPriority = Object.fromEntries(
    [...PRIORITIES, 'none'].map((p) => {
      const list = incidents.filter((i) => (i.priority ?? 'none') === p);
      const s = summarize(list, rules);
      return [p, { incidents: list.length, stages: s.stages, sla: s.sla, fpRate: s.fpRate }];
    })
  );

  // Trend buckets: as asked (days only up to MAX_DAY_BUCKETS), else weeks up
  // to 26 of them, otherwise months. Days and weeks are WIB.
  const bucket: TrendBucket =
    query.bucket === 'day' && span <= MAX_DAY_BUCKETS * DAY
      ? 'day'
      : query.bucket === 'month'
        ? 'month'
        : query.bucket === 'week' || span <= 26 * 7 * DAY
          ? 'week'
          : 'month';
  const firstStart = bucket === 'day' ? startOfDay(query.from) : bucket === 'week' ? startOfWeek(query.from) : startOfMonth(query.from);
  const buckets: { start: Date; end: Date }[] = [];
  for (let start = firstStart; start < query.to; ) {
    const end = bucket === 'day' ? new Date(start.getTime() + DAY) : bucket === 'week' ? new Date(start.getTime() + 7 * DAY) : nextMonth(start);
    buckets.push({ start, end });
    start = end;
  }
  const trend = buckets.map(({ start, end }) => {
    const list = incidents.filter((i) => i.detectedAt >= start && i.detectedAt < end);
    const s = summarize(list, rules);
    return {
      start: start.toISOString(),
      end: (end < query.to ? end : query.to).toISOString(),
      partial: end > query.to,
      incidents: list.length,
      byPriority: Object.fromEntries([...PRIORITIES, 'none'].map((p) => [p, list.filter((i) => (i.priority ?? 'none') === p).length])),
      detect: s.stages.detect.mean,
      acknowledge: s.stages.acknowledge.mean,
      notify: s.stages.notify.mean,
      remediate: s.stages.remediate.mean,
      close: s.stages.close.mean,
      fpRate: s.fpRate,
      sla: s.sla.value
    };
  });

  const verdictGroup = (name: string, list: Incident[]) => ({ name, total: list.length, ...verdictCounts(list) });
  const breaches = incidents
    .map((i) => ({ i, check: slaCheck(i, rules) }))
    .filter((x) => x.check.breached.length)
    .sort((a, b) => b.i.detectedAt.getTime() - a.i.detectedAt.getTime())
    .slice(0, 10)
    .map(({ i, check }) => ({
      id: i.id,
      externalId: i.externalId,
      title: i.title,
      priority: i.priority,
      client: i.customerId ? customerName.get(i.customerId) ?? null : i.clientLabel,
      detectedAt: i.detectedAt.toISOString(),
      url: i.url,
      breached: check.breached
    }));

  const sources = Object.fromEntries(
    SOURCES.map((source) => {
      const row = sourceCounts.find((r) => r.source === source);
      return [
        source,
        {
          count: row?._count._all ?? 0,
          lastChange: row?._max.updatedAt?.toISOString() ?? null,
          sync: settings.syncStatus[source] ?? null,
          enabled:
            source === 'jira'
              ? settings.jiraEnabled
              : source === 'secops'
                ? settings.secopsEnabled
                : source === 'ticket'
                  ? settings.ticketEnabled
                  : true
        }
      ];
    })
  );

  return {
    period: {
      from: query.from.toISOString(),
      to: query.to.toISOString(),
      prevFrom: prevFrom.toISOString(),
      bucket,
      bucketAsked: query.bucket ?? null,
      dayAllowed: span <= MAX_DAY_BUCKETS * DAY
    },
    targets,
    goals: targets,
    sources,
    // SecOps log ingestion (service account), shown apart from the incident sources.
    ingestionSource: {
      count: settings.syncStatus.ingestion?.count ?? 0,
      lastChange: null as string | null,
      sync: settings.syncStatus.ingestion ?? null,
      enabled: settings.ingestionEnabled
    },
    rulesSource: {
      count: settings.syncStatus.rules?.count ?? 0,
      lastChange: null as string | null,
      sync: settings.syncStatus.rules ?? null,
      enabled: settings.rulesEnabled
    },
    clients: customers.map((c) => ({ id: c.id, name: c.name })).sort((a, b) => a.name.localeCompare(b.name)),
    syncRunning: settings.syncRunning,
    syncMinutes: settings.syncMinutes,
    jiraConfigured: await jiraConfigured(),
    totals: {
      ...current,
      openNow: openNow.length,
      openByPriority: Object.fromEntries([...PRIORITIES, 'none'].map((p) => [p, openNow.filter((i) => (i.priority ?? 'none') === p).length]))
    },
    previous: { incidents: prior.incidents, fpRate: prior.fpRate, sla: prior.sla.value, stages: prior.stages },
    byPriority,
    trend,
    byUseCase: topBy(incidents, (i) => i.useCase, verdictGroup),
    noisyRules: topBy(incidents.filter((i) => i.ruleName), (i) => i.ruleName, verdictGroup, 200)
      .filter((r) => r.withVerdict > 0)
      .map((r) => ({ ...r, fpShare: ratio(r.fp, r.withVerdict) ?? 0 }))
      .sort((a, b) => b.fpShare - a.fpShare || b.total - a.total)
      .slice(0, 10),
    byLogSource: topBy(incidents, (i) => i.logSource, (name, list) => ({ name, total: list.length })),
    byTactic: topBy(incidents, (i) => i.tactic, verdictGroup, 20),
    byClient: query.customerId
      ? []
      : topBy(
          incidents,
          (i) => i.customerId ?? (i.clientLabel ? `label:${i.clientLabel}` : null),
          (key, list) => {
            const s = summarize(list, rules);
            return {
              id: key.startsWith('label:') ? null : key,
              name: key.startsWith('label:') ? key.slice(6) : customerName.get(key) ?? key,
              incidents: list.length,
              open: list.filter((i) => !i.isClosed).length,
              fpRate: s.fpRate,
              sla: s.sla.value,
              notify: s.stages.notify.mean,
              remediate: s.stages.remediate.mean
            };
          },
          50
        ),
    breaches,
    demc,
    heatmap: arrivalHeatmap(incidents),
    backlog: backlogAging(openNow),
    byAnalyst: topBy(
      incidents,
      (i) => i.assignee,
      (name, list) => {
        const s = summarize(list, rules);
        return {
          name,
          incidents: list.length,
          closed: s.closed,
          open: list.filter((i) => !i.isClosed).length,
          tp: s.verdicts.tp,
          acknowledge: s.stages.acknowledge.mean,
          close: s.stages.close.mean,
          sla: s.sla.value
        };
      },
      15
    ),
    aiTriage,
    health: healthScore([
      { key: 'sla', value: current.sla.value, weight: 40 },
      { key: 'precision', value: current.fpRate === null ? null : 100 - current.fpRate, weight: 20 },
      { key: 'telemetry', value: demc.telemetry.sla, weight: 20 },
      { key: 'coverage', value: demc.coverage.value, weight: 20 }
    ])
  };
};

export type ISocMetrics = Awaited<ReturnType<typeof computeSocMetrics>>;

// Incident rows as sent to the browser or the AgenticSOC API.
// Drill-through filters from the dashboard: exact values of one field.
export const INCIDENT_FILTER_FIELDS = ['priority', 'useCase', 'ruleName', 'logSource', 'assignee', 'tactic'] as const;
export type IncidentFilterField = (typeof INCIDENT_FILTER_FIELDS)[number];

export const listIncidents = async (
  input: IMetricsQuery & {
    limit?: number;
    skip?: number;
    openOnly?: boolean;
    anyDate?: boolean; // open incidents of any date ("Open now")
    minAgeHours?: number; // with anyDate: open for at least / less than this long
    maxAgeHours?: number;
    filters?: Partial<Record<IncidentFilterField, string>>;
  }
) => {
  const filters = Object.fromEntries(
    Object.entries(input.filters ?? {})
      .filter(([key, value]) => INCIDENT_FILTER_FIELDS.includes(key as IncidentFilterField) && typeof value === 'string' && value)
      .map(([key, value]) => [key, key === 'priority' && value === 'none' ? null : String(value).slice(0, 200)])
  );
  const where = {
    deletedAt: null,
    ...(input.anyDate
      ? input.minAgeHours || input.maxAgeHours
        ? {
            detectedAt: {
              ...(input.minAgeHours && { lte: new Date(Date.now() - input.minAgeHours * 3600_000) }),
              ...(input.maxAgeHours && { gt: new Date(Date.now() - input.maxAgeHours * 3600_000) })
            }
          }
        : {}
      : { detectedAt: { gte: input.from, lt: input.to } }),
    ...filters,
    ...(input.customerId && { customerId: input.customerId }),
    ...(input.source && { source: input.source }),
    ...(input.openOnly && { isClosed: false })
  };
  const [total, rows, customers] = await Promise.all([
    prisma.socIncidents.count({ where }),
    prisma.socIncidents.findMany({
      where,
      orderBy: { detectedAt: 'desc' },
      take: Math.min(Math.max(input.limit ?? 500, 1), 2000),
      skip: Math.max(input.skip ?? 0, 0)
    }),
    prisma.customers.findMany({ select: { id: true, name: true }, where: { deletedAt: null } })
  ]);
  const customerName = new Map(customers.map((c) => [c.id, c.name]));
  return {
    total,
    incidents: rows.map((i) => ({
      id: i.id,
      source: i.source,
      externalId: i.externalId,
      caseId: i.caseId,
      customerId: i.customerId,
      client: i.customerId ? customerName.get(i.customerId) ?? null : i.clientLabel,
      title: i.title,
      priority: i.priority,
      status: i.status,
      isClosed: i.isClosed,
      verdict: i.verdict,
      useCase: i.useCase,
      ruleName: i.ruleName,
      logSource: i.logSource,
      tactic: i.tactic,
      assignee: i.assignee,
      url: i.url,
      firstEventAt: i.firstEventAt?.toISOString() ?? null,
      detectedAt: i.detectedAt.toISOString(),
      acknowledgedAt: i.acknowledgedAt?.toISOString() ?? null,
      notifiedAt: i.notifiedAt?.toISOString() ?? null,
      containedAt: i.containedAt?.toISOString() ?? null,
      remediatedAt: i.remediatedAt?.toISOString() ?? null,
      closedAt: i.closedAt?.toISOString() ?? null,
      minutes: Object.fromEntries(STAGES.map((stage) => [stage, stageMinutes(i, stage)]))
    }))
  };
};
