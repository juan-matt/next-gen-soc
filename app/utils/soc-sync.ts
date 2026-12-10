import { getJiraConfig, jiraClient, jiraConfigured } from '@/utils/integrations';
import { fetchIngestionDays, getChronicleSource } from '@/utils/log-health';
import { syncRuleHealth } from '@/utils/rule-health';
import { caseEnvironment, getSoarTarget, ISoarTarget, soarCasePage, soarClientIds } from '@/utils/soar-api';
import prisma from '@/utils/prisma';
import { callSecops, connectedCustomerIds, findList, getSecopsTarget, pick } from '@/utils/secops-mcp';
import { IJiraSla, IJiraSlaStage,
  customerMatcher,
  getSocSettings,
  IIncidentInput,
  IJiraFields,
  IncidentSource,
  ISyncState,
  SyncJob,
  toIncidentRow,
  upsertIncidentRows
} from '@/utils/soc-metrics';
import axios from 'axios';
import { parse } from 'date-fns';
import { fromZonedTime } from 'date-fns-tz';
import 'server-only';

// Pulls incidents into soc_incidents. Every call here only reads from Jira
// and SecOps: nothing is created, changed or commented on there.

const MAX_JIRA_ISSUES = 5000;
const MAX_SECOPS_PAGES = 5;
const SECOPS_DAYS = 180;
const LOCK_MINUTES = 15;

type AnyRecord = Record<string, unknown>;

export { jiraConfigured };

// A readable value from a Jira field: option, user, organisation or plain value.
export const plain = (raw: unknown): string | string[] | null => {
  if (raw === null || raw === undefined || raw === '') return null;
  if (Array.isArray(raw)) {
    const values = raw.flatMap((item) => plain(item) ?? []);
    return values.length ? values : null;
  }
  if (typeof raw === 'object') {
    const object = raw as AnyRecord;
    for (const key of ['value', 'name', 'displayName', 'key', 'id']) {
      if (typeof object[key] === 'string' || typeof object[key] === 'number') return String(object[key]);
    }
    return null;
  }
  return String(raw);
};
export const first = (raw: unknown): string | null => {
  const value = plain(raw);
  return Array.isArray(value) ? value[0] ?? null : value;
};

// A Jira Service Management SLA field as Jira measured it: the last finished
// cycle, else the running one (counted only once Jira says it is breached).
interface IJiraSlaCycle {
  breached?: boolean;
  goalDuration?: { millis?: number };
  elapsedTime?: { millis?: number };
}
export const jiraSlaStage = (raw: unknown): IJiraSlaStage | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const sla = raw as { completedCycles?: IJiraSlaCycle[]; ongoingCycle?: IJiraSlaCycle };
  const done = Array.isArray(sla.completedCycles) ? sla.completedCycles[sla.completedCycles.length - 1] : undefined;
  const cycle = done ?? sla.ongoingCycle;
  if (!cycle) return null;
  const mins = (ms: number | undefined): number | null => (typeof ms === 'number' && ms >= 0 ? Math.round(ms / 6000) / 10 : null);
  return { breached: cycle.breached === true, done: !!done, elapsedMins: mins(cycle.elapsedTime?.millis), goalMins: mins(cycle.goalDuration?.millis) };
};

const WIB_FORMAT = 'MMMM d, yyyy HH:mm:ss';
export const jiraDate = (raw: unknown): Date | null => {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    // Jira Service Management SLA field: the end of the last finished cycle.
    const sla = raw as { completedCycles?: { stopTime?: { epochMillis?: number; iso8601?: string } }[] };
    if (Array.isArray(sla.completedCycles)) {
      const stop = sla.completedCycles[sla.completedCycles.length - 1]?.stopTime;
      if (stop?.epochMillis) return new Date(stop.epochMillis);
      return stop?.iso8601 ? new Date(stop.iso8601) : null;
    }
    const value = first(raw);
    return value ? jiraDate(value) : null;
  }
  const value = String(raw).trim();
  if (/^[A-Za-z]+ \d{1,2}, \d{4} \d{1,2}:\d{2}:\d{2}$/.test(value)) {
    const parsed = parse(value, WIB_FORMAT, new Date());
    return isNaN(parsed.getTime()) ? null : fromZonedTime(parsed, 'Asia/Jakarta');
  }
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : date;
};

export interface IJiraIssue {
  key: string;
  fields: AnyRecord;
}

export const searchJira = async (jql: string, fields: string[], max = MAX_JIRA_ISSUES): Promise<IJiraIssue[]> => {
  const { client } = await jiraClient();
  const issues: IJiraIssue[] = [];
  try {
    // Jira Cloud: the enhanced search endpoint (token paging).
    let nextPageToken: string | undefined;
    do {
      const { data } = await client.post('rest/api/3/search/jql', { jql, fields, maxResults: 100, nextPageToken });
      issues.push(...((data?.issues ?? []) as IJiraIssue[]));
      nextPageToken = data?.isLast === false || data?.nextPageToken ? data?.nextPageToken : undefined;
    } while (nextPageToken && issues.length < max);
    return issues;
  } catch (error) {
    if (!(axios.isAxiosError(error) && [404, 405].includes(error.response?.status ?? 0))) throw error;
  }
  // Jira Server / Data Center: the classic search endpoint.
  for (let startAt = 0; issues.length < max; startAt += 100) {
    const { data } = await client.get('rest/api/2/search', {
      params: { jql, fields: fields.join(','), startAt, maxResults: 100 }
    });
    const page = (data?.issues ?? []) as IJiraIssue[];
    issues.push(...page);
    if (!page.length || startAt + page.length >= (data?.total ?? 0)) break;
  }
  return issues;
};

export const jiraError = (error: unknown): string => {
  if (!axios.isAxiosError(error)) return error instanceof Error ? error.message : 'Unexpected error.';
  const data = error.response?.data as { errorMessages?: string[]; errors?: Record<string, string> } | undefined;
  const detail = [...(data?.errorMessages ?? []), ...Object.values(data?.errors ?? {})].join(' ');
  return `Jira answered ${error.response?.status ?? error.code}${detail ? `: ${detail}` : ''}`.slice(0, 400);
};

const syncJira = async (jql: string, map: IJiraFields): Promise<{ count: number; message: string }> => {
  const jiraBase = (await getJiraConfig())?.url;
  if (!jiraBase) throw new Error('Jira is not connected. Set it up in Admin > Integrations.');
  const fieldIds = [...new Set(['summary', 'status', 'assignee', 'project', 'created', ...Object.values(map)])].filter(Boolean);
  let issues: IJiraIssue[];
  try {
    issues = await searchJira(jql, fieldIds);
  } catch (error) {
    throw new Error(jiraError(error));
  }
  const matchCustomer = await customerMatcher();
  const base = jiraBase;
  const get = (issue: IJiraIssue, field: string): unknown => (field ? issue.fields[field] : undefined);
  const rows = [];
  let skipped = 0;
  for (const issue of issues) {
    const project = issue.fields.project as { key?: string } | undefined;
    const status = issue.fields.status as { name?: string; statusCategory?: { key?: string } } | undefined;
    const clientValues = plain(get(issue, map.client));
    const input: IIncidentInput = {
      externalId: issue.key,
      caseId: first(get(issue, map.caseId)),
      clientLabel: Array.isArray(clientValues) ? clientValues[0] : clientValues ?? project?.key ?? null,
      title: String(issue.fields.summary ?? issue.key),
      priority: first(get(issue, map.priority)),
      status: status?.name ?? null,
      isClosed: status?.statusCategory?.key === 'done',
      verdict: first(get(issue, map.verdict)),
      useCase: first(get(issue, map.useCase)),
      ruleName: first(get(issue, map.ruleName)),
      logSource: first(get(issue, map.logSource)),
      tactic: first(get(issue, map.tactic)),
      assignee: first(issue.fields.assignee),
      url: base ? `${base}/browse/${issue.key}` : null,
      firstEventAt: jiraDate(get(issue, map.firstEvent)),
      detectedAt: jiraDate(get(issue, map.detected)) ?? jiraDate(issue.fields.created),
      // Acknowledged: the mapped field, else when Jira stopped "Time to first response".
      // When Jira stopped an SLA clock, that is the time of the stage; else the mapped field.
      acknowledgedAt: jiraDate(get(issue, map.slaResponse)) ?? jiraDate(get(issue, map.acknowledged)),
      notifiedAt: jiraDate(get(issue, map.slaNotify)) ?? jiraDate(get(issue, map.notified)),
      containedAt: jiraDate(get(issue, map.contained)),
      remediatedAt: jiraDate(get(issue, map.slaRemediate)) ?? jiraDate(get(issue, map.remediated)),
      closedAt: status?.statusCategory?.key === 'done' ? jiraDate(get(issue, map.slaClose)) ?? jiraDate(get(issue, map.closed)) : null,
      jiraSla: Object.fromEntries(
        (
          [
            ['acknowledge', map.slaResponse],
            ['notify', map.slaNotify],
            ['remediate', map.slaRemediate],
            ['close', map.slaClose]
          ] as const
        )
          .map(([stage, field]) => [stage, jiraSlaStage(get(issue, field))] as const)
          .filter(([, value]) => value)
      ) as IJiraSla
    };
    const customerId = matchCustomer([...(Array.isArray(clientValues) ? clientValues : [clientValues]), project?.key]);
    try {
      rows.push(toIncidentRow('jira', { ...input, customerId: null }, () => customerId));
    } catch {
      skipped++;
    }
  }
  const result = await upsertIncidentRows(rows);
  return {
    count: rows.length,
    message: `${issues.length} issue(s) read: ${result.created} new, ${result.updated} updated${skipped ? `, ${skipped} skipped` : ''}.`
  };
};

const caseVerdict = (c: AnyRecord): string | null =>
  pick(c, ['closureDetails.reason', 'closureDetails.rootCause', 'closeReason', 'reason', 'rootCause', 'closureReason']);

// One SecOps case (SOAR API or MCP, same fields) as an incident row.
const caseRow = (c: AnyRecord, customerId: string, customerName: string) => {
  const id = pick(c, ['id', 'caseId', 'name'])?.split('/').pop();
  const created = pick(c, ['createTime', 'creationTime', 'createdTime', 'createdAt']);
  if (!id || !created) return null;
  const status = pick(c, ['status', 'state', 'stage']);
  const closed = /close/i.test(status ?? '');
  try {
    return toIncidentRow(
      'secops',
      {
        // SecOps case ids are only unique per instance, so the client name is in the id.
        externalId: `${customerName}:${id}`.slice(0, 100),
        caseId: id,
        customerId,
        clientLabel: pick(c, ['environment', 'environmentName']),
        title: pick(c, ['displayName', 'title', 'caseName', 'name']) ?? `Case ${id}`,
        priority: pick(c, ['priority', 'severity']),
        status,
        isClosed: closed,
        verdict: closed ? caseVerdict(c) : null,
        ruleName: pick(c, ['ruleGenerator', 'alerts.0.ruleGenerator']),
        assignee: pick(c, ['assignee', 'assignedUser', 'assignee.displayName']),
        detectedAt: created,
        closedAt: closed ? pick(c, ['closeTime', 'closedTime', 'updateTime', 'modificationTime']) : null
      },
      () => customerId
    );
  } catch {
    return null; // a case without the basics is left out
  }
};

// SecOps cases of every client: through the SOAR API (GET only, one pass per
// SOAR instance, split by Environment) for clients mapped in Manage > SOAR
// Connections, and through the SecOps MCP connection for the others.
const syncSecops = async (): Promise<{ count: number; message: string }> => {
  const soarIds = await soarClientIds();
  const mcpIds = (await connectedCustomerIds()).filter((id) => !soarIds.includes(id));
  if (!soarIds.length && !mcpIds.length) {
    throw new Error('No client reads SecOps cases: map clients in Manage > SOAR Connections, or add a SecOps MCP connection.');
  }
  const since = Date.now() - SECOPS_DAYS * 86_400_000;
  const rows: NonNullable<ReturnType<typeof caseRow>>[] = [];
  const problems: string[] = [];
  let read = 0;

  // SOAR: group the clients by instance and read each instance once.
  const targets = (await Promise.all(soarIds.map((id) => getSoarTarget(id).catch((e: Error) => (problems.push(e.message), null))))).filter(
    (t): t is ISoarTarget => !!t
  );
  const byInstance = new Map<string, ISoarTarget[]>();
  for (const t of targets) byInstance.set(t.id, [...(byInstance.get(t.id) ?? []), t]);
  for (const group of byInstance.values()) {
    const owner = new Map<string, ISoarTarget>();
    for (const t of group) for (const env of t.environments) owner.set(env.toLowerCase(), t);
    try {
      let pageToken: string | undefined;
      for (let page = 0; page < MAX_SECOPS_PAGES * 2; page++) {
        const { cases, nextPageToken } = await soarCasePage(group[0], 200, pageToken);
        read += cases.length;
        let oldest = Infinity;
        for (const c of cases) {
          const created = pick(c, ['createTime', 'creationTime', 'createdTime', 'createdAt']);
          if (created) oldest = Math.min(oldest, new Date(created).getTime());
          const t = owner.get((caseEnvironment(c) ?? '').toLowerCase());
          if (!t) continue; // another Environment: not one of our clients
          const row = caseRow(c, t.customerId, t.customerName);
          if (row) rows.push(row);
        }
        pageToken = nextPageToken ?? undefined;
        if (!pageToken || !cases.length || oldest < since) break;
      }
    } catch (error) {
      problems.push(`${group[0].name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // MCP: one client at a time.
  for (const customerId of mcpIds) {
    try {
      const target = await getSecopsTarget(customerId);
      let pageToken: string | undefined;
      for (let page = 0; page < MAX_SECOPS_PAGES; page++) {
        const result = await callSecops(target, 'listCases', { pageSize: 200, orderBy: 'CreateTime desc', pageToken });
        const cases = findList(result, ['cases', 'caseList', 'items']);
        read += cases.length;
        let oldest = Infinity;
        for (const c of cases) {
          const created = pick(c, ['createTime', 'creationTime', 'createdTime', 'createdAt']);
          if (created) oldest = Math.min(oldest, new Date(created).getTime());
          const row = caseRow(c, customerId, target.name);
          if (row) rows.push(row);
        }
        pageToken = pick(result, ['nextPageToken', 'next_page_token']) ?? undefined;
        if (!pageToken || !cases.length || oldest < since) break;
      }
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));
    }
  }

  const result = await upsertIncidentRows(rows);
  if (!rows.length && problems.length) throw new Error(problems.join(' ').slice(0, 400));
  const via = [soarIds.length ? `${soarIds.length} client(s) via the SOAR API` : '', mcpIds.length ? `${mcpIds.length} via SecOps MCP` : '']
    .filter(Boolean)
    .join(', ');
  return {
    count: rows.length,
    message: `${read} case(s) read (${via}): ${rows.length} for our clients, ${result.created} new, ${result.updated} updated.${problems.length ? ` Problems: ${problems.join(' ').slice(0, 250)}` : ''}`
  };
};

// SecOps log ingestion per client, log type and WIB day, read from the
// ingestion metrics with the client's Chronicle service account key (Manage >
// Customer). Read-only: one dashboard query per client (POST
// dashboardQueries:execute, on the read-only allow list). The first sync reads
// INGESTION_FIRST_DAYS; later syncs re-read the last INGESTION_RECENT_DAYS so
// the open days fill up.
const INGESTION_FIRST_DAYS = 30;
const INGESTION_RECENT_DAYS = 3;
const INGESTION_KEEP_DAYS = 400;

const syncIngestion = async (): Promise<{ count: number; message: string }> => {
  const keys = await prisma.chronicles.findMany({
    select: { customerId: true },
    where: { deletedAt: null, serviceAccount: { not: null }, customer: { deletedAt: null } }
  });
  const customerIds = [...new Set(keys.map((k) => k.customerId).filter((v): v is string => !!v))];
  if (!customerIds.length) throw new Error('No client has a Chronicle service account key (Manage > Customer).');
  const now = new Date();
  const problems: string[] = [];
  let clients = 0;
  let rows = 0;
  for (const customerId of customerIds) {
    try {
      const source = await getChronicleSource(customerId);
      const known = await prisma.socLogIngestion.count({ where: { customerId } });
      const start = new Date(now.getTime() - (known ? INGESTION_RECENT_DAYS : INGESTION_FIRST_DAYS) * 86_400_000);
      const days = await fetchIngestionDays(source, start, now);
      for (const d of days) {
        const values = {
          logs: BigInt(Math.round(d.logs)),
          events: BigInt(Math.round(d.events)),
          bytes: BigInt(Math.round(d.bytes)),
          failed: BigInt(Math.round(d.failed)),
          drops: BigInt(Math.round(d.drops))
        };
        await prisma.socLogIngestion.upsert({
          where: { customerId_logType_day: { customerId, logType: d.logType.slice(0, 100), day: d.day } },
          update: values,
          create: { customerId, logType: d.logType.slice(0, 100), day: d.day, ...values }
        });
      }
      rows += days.length;
      clients++;
    } catch (error) {
      const name = (await prisma.customers.findFirst({ select: { name: true }, where: { id: customerId } }))?.name ?? customerId;
      problems.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const keepFrom = new Date(now.getTime() - INGESTION_KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  await prisma.socLogIngestion.deleteMany({ where: { day: { lt: keepFrom } } });
  if (!clients && problems.length) throw new Error(problems.join(' ').slice(0, 500));
  return {
    count: clients,
    message: `${rows} log type-day row(s) read from ${clients} of ${customerIds.length} client(s).${problems.length ? ` Problems: ${problems.join(' ').slice(0, 300)}` : ''}`
  };
};

const syncTickets = async (): Promise<{ count: number; message: string }> => {
  const records = await prisma.ticketRecords.findMany({ where: { deletedAt: null } });
  const matchCustomer = await customerMatcher();
  const base = (await getJiraConfig())?.url ?? '';
  const rows = [];
  for (const r of records) {
    try {
      rows.push(
        toIncidentRow(
          'ticket',
          {
            externalId: r.jiraTicketKey || r.soarCaseId,
            caseId: r.soarCaseId || null,
            clientLabel: r.soarEnvironment,
            title: r.jiraSummary || r.soarCaseName,
            status: r.jiraStatus || null,
            isClosed: r.isClosed,
            assignee: r.jiraAssignee || r.soarAssignee || null,
            url: base && r.jiraTicketKey ? `${base}/browse/${r.jiraTicketKey}` : null,
            firstEventAt: r.jiraFirstEvent,
            detectedAt: r.jiraFirstAlert ?? r.soarCreatedAt ?? r.jiraCreatedAt,
            notifiedAt: r.jiraCreatedAt
          },
          matchCustomer
        )
      );
    } catch {
      // Skip records without the basics.
    }
  }
  const result = await upsertIncidentRows(rows);
  return { count: rows.length, message: `${records.length} ticket record(s): ${result.created} new, ${result.updated} updated.` };
};

const saveState = async (source: SyncJob, state: ISyncState): Promise<void> => {
  const settings = await getSocSettings();
  await prisma.socMetricSettings.update({
    where: { id: 'default' },
    data: { syncStatus: JSON.stringify({ ...settings.syncStatus, [source]: state }) }
  });
};

// Runs the enabled syncs in the background. Returns false when one is
// already running, null when no source is switched on.
export const startSync = async (only?: SyncJob): Promise<boolean | null> => {
  const settings = await getSocSettings();
  await prisma.socMetricSettings.upsert({
    where: { id: 'default' },
    update: {},
    create: { id: 'default', targets: JSON.stringify(settings.targets) }
  });
  const jobs: [SyncJob, () => Promise<{ count: number; message: string }>][] = [];
  if (settings.ticketEnabled && (!only || only === 'ticket')) jobs.push(['ticket', syncTickets]);
  if (settings.jiraEnabled && (!only || only === 'jira'))
    jobs.push(['jira', () => syncJira(settings.jiraJql, settings.jiraFields)]);
  if (settings.secopsEnabled && (!only || only === 'secops')) jobs.push(['secops', syncSecops]);
  if (settings.ingestionEnabled && (!only || only === 'ingestion')) jobs.push(['ingestion', syncIngestion]);
  if (settings.rulesEnabled && (!only || only === 'rules')) jobs.push(['rules', syncRuleHealth]);

  if (!jobs.length) return null;

  const locked = await prisma.socMetricSettings.updateMany({
    where: {
      id: 'default',
      OR: [{ syncRunning: false }, { syncStarted: { lt: new Date(Date.now() - LOCK_MINUTES * 60_000) } }]
    },
    data: { syncRunning: true, syncStarted: new Date() }
  });
  if (!locked.count) return false;

  void (async () => {
    try {
      for (const [source, job] of jobs) {
        const at = new Date().toISOString();
        try {
          const { count, message } = await job();
          await saveState(source, { at, ok: true, message, count });
        } catch (error) {
          await saveState(source, {
            at,
            ok: false,
            message: error instanceof Error ? error.message.slice(0, 500) : 'Sync failed.',
            count: 0
          });
        }
      }
    } finally {
      await prisma.socMetricSettings.update({ where: { id: 'default' }, data: { syncRunning: false } }).catch(() => undefined);
    }
  })();
  return true;
};

// Called when the metrics are read and every minute by the server timer
// (instrumentation.ts): syncs again once the last sync is older than the
// interval set in SOC Metrics > Settings.
export const syncIfStale = async (): Promise<void> => {
  const settings = await getSocSettings();
  if (settings.syncRunning) return;
  const enabled: SyncJob[] = [
    ...(settings.ticketEnabled ? (['ticket'] as const) : []),
    ...(settings.jiraEnabled ? (['jira'] as const) : []),
    ...(settings.secopsEnabled ? (['secops'] as const) : []),
    ...(settings.ingestionEnabled ? (['ingestion'] as const) : []),
    ...(settings.rulesEnabled ? (['rules'] as const) : [])
  ];
  const stale = enabled.some((source) => {
    const at = settings.syncStatus[source]?.at;
    return !at || Date.now() - new Date(at).getTime() > settings.syncMinutes * 60_000;
  });
  if (stale) await startSync();
};
