import { getJiraConfig, jiraClient, jiraConfigured } from '@/utils/integrations';
import prisma from '@/utils/prisma';
import { callSecops, connectedCustomerIds, findList, getSecopsTarget, pick } from '@/utils/secops-mcp';
import {
  customerMatcher,
  getSocSettings,
  IIncidentInput,
  IJiraFields,
  IncidentSource,
  ISyncState,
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
const plain = (raw: unknown): string | string[] | null => {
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
const first = (raw: unknown): string | null => {
  const value = plain(raw);
  return Array.isArray(value) ? value[0] ?? null : value;
};

const WIB_FORMAT = 'MMMM d, yyyy HH:mm:ss';
const jiraDate = (raw: unknown): Date | null => {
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

interface IJiraIssue {
  key: string;
  fields: AnyRecord;
}

const searchJira = async (jql: string, fields: string[]): Promise<IJiraIssue[]> => {
  const { client } = await jiraClient();
  const issues: IJiraIssue[] = [];
  try {
    // Jira Cloud: the enhanced search endpoint (token paging).
    let nextPageToken: string | undefined;
    do {
      const { data } = await client.post('rest/api/3/search/jql', { jql, fields, maxResults: 100, nextPageToken });
      issues.push(...((data?.issues ?? []) as IJiraIssue[]));
      nextPageToken = data?.isLast === false || data?.nextPageToken ? data?.nextPageToken : undefined;
    } while (nextPageToken && issues.length < MAX_JIRA_ISSUES);
    return issues;
  } catch (error) {
    if (!(axios.isAxiosError(error) && [404, 405].includes(error.response?.status ?? 0))) throw error;
  }
  // Jira Server / Data Center: the classic search endpoint.
  for (let startAt = 0; issues.length < MAX_JIRA_ISSUES; startAt += 100) {
    const { data } = await client.get('rest/api/2/search', {
      params: { jql, fields: fields.join(','), startAt, maxResults: 100 }
    });
    const page = (data?.issues ?? []) as IJiraIssue[];
    issues.push(...page);
    if (!page.length || startAt + page.length >= (data?.total ?? 0)) break;
  }
  return issues;
};

const jiraError = (error: unknown): string => {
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
      acknowledgedAt: jiraDate(get(issue, map.acknowledged)),
      notifiedAt: jiraDate(get(issue, map.notified)),
      containedAt: jiraDate(get(issue, map.contained)),
      remediatedAt: jiraDate(get(issue, map.remediated)),
      closedAt: status?.statusCategory?.key === 'done' ? jiraDate(get(issue, map.closed)) : null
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

const syncSecops = async (): Promise<{ count: number; message: string }> => {
  const customerIds = await connectedCustomerIds();
  if (!customerIds.length) throw new Error('No client has a Google SecOps connection (Admin > AI Provider > MCP Connectors).');
  const since = Date.now() - SECOPS_DAYS * 86_400_000;
  const rows = [];
  const problems: string[] = [];
  let read = 0;
  for (const customerId of customerIds) {
    try {
      const target = await getSecopsTarget(customerId);
      let pageToken: string | undefined;
      for (let page = 0; page < MAX_SECOPS_PAGES; page++) {
        const result = await callSecops(target, 'listCases', { pageSize: 200, orderBy: 'CreateTime desc', pageToken });
        const cases = findList(result, ['cases', 'caseList', 'items']);
        read += cases.length;
        let oldest = Infinity;
        for (const c of cases) {
          const id = pick(c, ['id', 'caseId', 'name'])?.split('/').pop();
          const created = pick(c, ['createTime', 'creationTime', 'createdTime', 'createdAt']);
          if (!id || !created) continue;
          oldest = Math.min(oldest, new Date(created).getTime());
          const status = pick(c, ['status', 'state', 'stage']);
          const closed = /close/i.test(status ?? '');
          try {
            rows.push(
              toIncidentRow(
                'secops',
                {
                  externalId: `${target.name}:${id}`.slice(0, 100),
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
              )
            );
          } catch {
            // A case without the basics is left out.
          }
        }
        pageToken = pick(result, ['nextPageToken', 'next_page_token']) ?? undefined;
        if (!pageToken || !cases.length || oldest < since) break;
      }
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));
    }
  }
  // SecOps case ids are only unique per instance, so the client name is in the id.
  const result = await upsertIncidentRows(rows);
  if (!rows.length && problems.length) throw new Error(problems.join(' ').slice(0, 400));
  return {
    count: rows.length,
    message: `${read} case(s) read from ${customerIds.length} client(s): ${result.created} new, ${result.updated} updated.${problems.length ? ` Problems: ${problems.join(' ').slice(0, 250)}` : ''}`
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

const saveState = async (source: IncidentSource, state: ISyncState): Promise<void> => {
  const settings = await getSocSettings();
  await prisma.socMetricSettings.update({
    where: { id: 'default' },
    data: { syncStatus: JSON.stringify({ ...settings.syncStatus, [source]: state }) }
  });
};

// Runs the enabled syncs in the background. Returns false when one is
// already running, null when no source is switched on.
export const startSync = async (only?: IncidentSource): Promise<boolean | null> => {
  const settings = await getSocSettings();
  await prisma.socMetricSettings.upsert({
    where: { id: 'default' },
    update: {},
    create: { id: 'default', targets: JSON.stringify(settings.targets) }
  });
  const jobs: [IncidentSource, () => Promise<{ count: number; message: string }>][] = [];
  if (settings.ticketEnabled && (!only || only === 'ticket')) jobs.push(['ticket', syncTickets]);
  if (settings.jiraEnabled && (!only || only === 'jira'))
    jobs.push(['jira', () => syncJira(settings.jiraJql, settings.jiraFields)]);
  if (settings.secopsEnabled && (!only || only === 'secops')) jobs.push(['secops', syncSecops]);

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
  const enabled: IncidentSource[] = [
    ...(settings.ticketEnabled ? (['ticket'] as const) : []),
    ...(settings.jiraEnabled ? (['jira'] as const) : []),
    ...(settings.secopsEnabled ? (['secops'] as const) : [])
  ];
  const stale = enabled.some((source) => {
    const at = settings.syncStatus[source]?.at;
    return !at || Date.now() - new Date(at).getTime() > settings.syncMinutes * 60_000;
  });
  if (stale) await startSync();
};
