import { getTriageAutoConfig, ITriageAutoConfig, readTriageAutoState, TriageAutoSeverity, writeTriageAutoState } from '@/utils/integrations';
import prisma from '@/utils/prisma';
import { callSecops, findList, getSecopsTargetVia, pick, secopsAccess } from '@/utils/secops-mcp';
import { startSecopsAnalysis } from '@/utils/secops-jobs';
import { listClientCases } from '@/utils/soar-api';
import 'server-only';

// Automatic triage: every few minutes, new SecOps alerts (or cases) of the
// chosen clients are sent to the AI triage, like the "Analyse" button. Only
// reads SecOps (list + get); nothing is written to SecOps, SOAR or Jira.

type AnyRecord = Record<string, unknown>;

const LOOKBACK_MS = 24 * 3600_000; // never reaches further back than this
const LIST_SIZE = 200;
let busy = false;

export interface ITriageAutoClientResult {
  customerId: string;
  name: string;
  found: number; // new items in the window
  started: number;
  skipped: number; // already triaged, or under the severity
  error: string | null;
}

export interface ITriageAutoState {
  lastRunAt: string | null;
  lastRun: { at: string; started: number; clients: ITriageAutoClientResult[] } | null;
}

const SEVERITY_RANK: Record<Exclude<TriageAutoSeverity, 'any'>, number> = { low: 1, medium: 2, high: 3, critical: 4 };

// 0 info .. 4 critical; null when unknown (unknown is not filtered out).
export const severityRank = (value: string | null): number | null => {
  if (!value) return null;
  const n = Number(value);
  if (value.trim() !== '' && Number.isFinite(n)) return n >= 100 ? 4 : n >= 80 ? 3 : n >= 60 ? 2 : n >= 40 ? 1 : 0;
  const v = value.toLowerCase();
  if (v.includes('critical')) return 4;
  if (v.includes('high')) return 3;
  if (v.includes('medium')) return 2;
  if (v.includes('low')) return 1;
  if (v.includes('info')) return 0;
  return null;
};

interface IFoundItem {
  id: string;
  title: string;
  severity: string | null;
  createdAt: number;
}

const lastSegment = (name: string): string => name.split('/').pop() ?? name;

const toTime = (value: string | null): number => {
  if (!value) return NaN;
  const n = Number(value);
  // SOAR gives epoch milliseconds, SecOps ISO times
  return Number.isFinite(n) && value.trim() !== '' ? (n < 1e12 ? n * 1000 : n) : Date.parse(value);
};

const alertItem = (raw: AnyRecord): IFoundItem | null => {
  const id = pick(raw, ['id', 'alertId', 'alert_id']) ?? lastSegment(pick(raw, ['name']) ?? '');
  if (!id) return null;
  return {
    id,
    title: pick(raw, ['detection.0.ruleName', 'ruleName', 'displayName', 'rule_name']) ?? `Alert ${id}`,
    severity: pick(raw, ['feedbackSummary.severityDisplay', 'feedbackSummary.severity', 'detection.0.severity', 'severity', 'riskScore']),
    createdAt: toTime(pick(raw, ['createdTime', 'detectionTimestamp', 'detectionTime', 'createTime', 'eventTime']))
  };
};

const caseItem = (raw: AnyRecord): IFoundItem | null => {
  const id = pick(raw, ['id', 'caseId', 'case_id']) ?? lastSegment(pick(raw, ['name']) ?? '');
  if (!id) return null;
  return {
    id,
    title: pick(raw, ['displayName', 'title', 'display_name']) ?? `Case ${id}`,
    severity: pick(raw, ['priority']),
    createdAt: toTime(pick(raw, ['createTime', 'createdTime', 'creationTime', 'create_time', 'creationTimeUnixTimeInMs']))
  };
};

const runClient = async (config: ITriageAutoConfig, customerId: string, name: string, since: number): Promise<ITriageAutoClientResult> => {
  const result: ITriageAutoClientResult = { customerId, name, found: 0, started: 0, skipped: 0, error: null };
  try {
    const access = await secopsAccess(customerId);
    if (!access.mcp && !access.api) throw new Error('No SecOps MCP connection or Chronicle key.');
    const kind = config.source === 'cases' ? 'case' : 'alert';
    let items: IFoundItem[];
    if (kind === 'alert') {
      const target = await getSecopsTargetVia(customerId, config.via);
      const end = new Date();
      const listed = await callSecops(target, 'listAlerts', {
        startTime: new Date(since).toISOString(),
        endTime: end.toISOString(),
        hoursBack: Math.max(1, Math.ceil((end.getTime() - since) / 3600_000)),
        maxAlerts: LIST_SIZE,
        statusFilter: 'feedback_summary.status != "CLOSED"'
      });
      items = findList(listed, ['alerts', 'alertList', 'securityAlerts', 'items'])
        .map((raw) => alertItem(raw as AnyRecord))
        .filter((i): i is IFoundItem => !!i);
    } else {
      const { cases } = await listClientCases(customerId, LIST_SIZE, undefined, config.via);
      items = cases.map(caseItem).filter((i): i is IFoundItem => !!i);
    }
    // New items only (an item without a time is taken: dedupe below stops repeats)
    items = items.filter((i) => Number.isNaN(i.createdAt) || i.createdAt >= since);
    result.found = items.length;

    const min = config.minSeverity === 'any' ? null : SEVERITY_RANK[config.minSeverity];
    const done = await prisma.tiSecopsAnalyses.findMany({
      select: { externalId: true },
      where: { customerId, kind, externalId: { in: items.map((i) => i.id.slice(0, 200)) } }
    });
    const seen = new Set(done.map((d) => d.externalId));
    const todo = items
      .filter((i) => {
        const rank = severityRank(i.severity);
        return !seen.has(i.id.slice(0, 200)) && (min === null || rank === null || rank >= min);
      })
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)) // oldest first
      .slice(0, config.maxPerRun);
    result.skipped = items.length - todo.length;
    for (const item of todo) {
      await startSecopsAnalysis(customerId, kind, item.id, null, config.via, { source: 'auto', title: item.title });
      result.started++;
    }
  } catch (error) {
    result.error = (error instanceof Error ? error.message : String(error)).slice(0, 500);
  }
  return result;
};

// One pass over the chosen clients. force: run even when the interval has not passed.
export const runTriageAuto = async (force = false): Promise<ITriageAutoState | null> => {
  if (busy) return null;
  const config = await getTriageAutoConfig();
  if (config.mode !== 'auto' || !config.customerIds.length) return null;
  const state = await readTriageAutoState();
  const last = state.lastRunAt ? Date.parse(state.lastRunAt) : 0;
  if (!force && Date.now() - last < config.intervalMinutes * 60_000) return null;
  busy = true;
  try {
    const now = Date.now();
    const enabled = config.enabledAt ? Date.parse(config.enabledAt) : now;
    const since = Math.max(enabled, now - LOOKBACK_MS);
    await writeTriageAutoState({ ...state, lastRunAt: new Date(now).toISOString() });
    const customers = await prisma.customers.findMany({
      select: { id: true, name: true },
      where: { id: { in: config.customerIds }, deletedAt: null }
    });
    const clients: ITriageAutoClientResult[] = [];
    for (const c of customers) clients.push(await runClient(config, c.id, c.name, since));
    const next: ITriageAutoState = {
      lastRunAt: new Date(now).toISOString(),
      lastRun: { at: new Date().toISOString(), started: clients.reduce((s, c) => s + c.started, 0), clients }
    };
    await writeTriageAutoState(next);
    for (const c of clients) if (c.error) console.error(`[triage-auto] ${c.name}: ${c.error}`);
    return next;
  } finally {
    busy = false;
  }
};
