import { ApiError, apiHandler } from '@/utils/api-handler';
import { getJiraConfig } from '@/utils/integrations';
import prisma from '@/utils/prisma';
import { customerMatcher, getSocSettings, normalizePriority } from '@/utils/soc-metrics';
import { first, jiraDate, jiraError, plain, searchJira } from '@/utils/soc-sync';

const MAX_TICKETS = 1000;
// JQL string literal: quotes and backslashes escaped.
const jqlString = (value: string): string => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

// All Jira tickets, read live from Jira (search only). Independent of SOAR,
// SecOps and Ticket Checking.
export default apiHandler({
  GET: async (req, res) => {
    const config = await getJiraConfig();
    if (!config) throw new ApiError(400, 'Jira is not connected. Set it up in Admin > Integrations.');
    const q = (key: string): string => (typeof req.query[key] === 'string' ? (req.query[key] as string).trim() : '');
    const days = Number(q('days') || 30);
    if (!Number.isInteger(days) || days < 1 || days > 365) throw new ApiError(400, 'Days must be from 1 to 365.');
    const { jiraFields: map } = await getSocSettings();

    const clauses = [`created >= -${days}d`];
    const customers = await prisma.customers.findMany({ select: { id: true, name: true, jiraProject: true }, where: { deletedAt: null } });
    const clientId = q('client');
    const client = clientId ? customers.find((c) => c.id === clientId) : null;
    if (clientId && !client) throw new ApiError(404, 'Client not found.');
    if (client?.jiraProject) clauses.push(`project = ${jqlString(client.jiraProject)}`);
    if (q('status') === 'open') clauses.push('statusCategory != Done');
    if (q('status') === 'done') clauses.push('statusCategory = Done');
    if (q('text')) clauses.push(`text ~ ${jqlString(q('text').slice(0, 200))}`);
    const extra = q('jql').slice(0, 1000);
    if (extra) {
      if (/order\s+by/i.test(extra)) throw new ApiError(400, 'Leave ORDER BY out of the extra JQL: the list is sorted by created date.');
      clauses.push(`(${extra})`);
    }
    const jql = `${clauses.join(' AND ')} ORDER BY created DESC`;

    const fieldIds = [
      ...new Set(['summary', 'status', 'priority', 'assignee', 'reporter', 'project', 'issuetype', 'created', 'updated', 'resolutiondate', map.client, map.caseId, map.priority])
    ].filter(Boolean);
    let issues;
    try {
      issues = await searchJira(jql, fieldIds, MAX_TICKETS);
    } catch (error) {
      throw new ApiError(400, jiraError(error));
    }

    const match = await customerMatcher();
    const nameOf = Object.fromEntries(customers.map((c) => [c.id, c.name]));
    const rows = issues
      .map((issue) => {
        const f = issue.fields;
        const project = f.project as { key?: string; name?: string } | undefined;
        const status = f.status as { name?: string; statusCategory?: { key?: string } } | undefined;
        const clientValues = map.client ? plain(f[map.client]) : null;
        const customerId = match([...(Array.isArray(clientValues) ? clientValues : [clientValues]), project?.key]);
        const rawPriority = first(map.priority ? f[map.priority] : f.priority) ?? first(f.priority);
        return {
          id: issue.key,
          key: issue.key,
          url: `${config.url}/browse/${issue.key}`,
          summary: String(f.summary ?? ''),
          type: first(f.issuetype),
          project: project?.key ?? null,
          clientId: customerId,
          client: customerId ? nameOf[customerId] ?? null : Array.isArray(clientValues) ? clientValues[0] : clientValues,
          status: status?.name ?? null,
          isDone: status?.statusCategory?.key === 'done',
          priority: normalizePriority(rawPriority),
          priorityRaw: rawPriority,
          assignee: first(f.assignee),
          reporter: first(f.reporter),
          caseId: map.caseId ? first(f[map.caseId]) : null,
          created: jiraDate(f.created),
          updated: jiraDate(f.updated),
          resolved: jiraDate(f.resolutiondate)
        };
      })
      // Clients without a Jira project are matched on the client field instead.
      .filter((row) => !client || client.jiraProject || row.clientId === client.id);

    res.status(200).json({
      isSuccess: true,
      message: `Found ${rows.length} ticket(s).`,
      data: { clients: customers.map((c) => ({ id: c.id, name: c.name })), jql, truncated: issues.length >= MAX_TICKETS, max: MAX_TICKETS, jiraUrl: config.url, tickets: rows }
    });
  }
});
