import { userPermissions } from '@/utils/ai-chat';
import { apiHandler } from '@/utils/api-handler';
import { tenantSummaries } from '@/utils/ingestion-sla';
import prisma from '@/utils/prisma';
import { parseJsonArray } from '@/utils/threat-intel';
import { getJiraConfig } from '@/utils/integrations';
import { first, jiraDate, searchJira } from '@/utils/soc-sync';

// Home dashboard. Each section is only built when the user may see that data.
const DAY = 86_400_000;

interface IHomeTickets {
  source: 'jira' | 'records';
  open: number;
  last7d: number;
  latest: { id: string; jiraTicketKey: string; jiraSummary: string; jiraStatus: string; soarEnvironment: string; jiraCreatedAt: string | Date }[];
}

// Open Jira tickets of the last 30 days, read live like Other > All Tickets
// (search only). Cached for 2 minutes so the home page stays quick.
let jiraCache: { at: number; value: IHomeTickets } | null = null;
const jiraTickets = async (): Promise<IHomeTickets | null> => {
  if (jiraCache && Date.now() - jiraCache.at < 120_000) return jiraCache.value;
  if (!(await getJiraConfig())) return null;
  const fields = ['summary', 'status', 'project', 'created'];
  const [open, recent] = await Promise.all([
    searchJira('statusCategory != Done AND created >= -30d ORDER BY created DESC', fields, 500),
    searchJira('created >= -7d ORDER BY created DESC', ['created'], 1000)
  ]);
  const value: IHomeTickets = {
    source: 'jira',
    open: open.length,
    last7d: recent.length,
    latest: open.slice(0, 5).map((issue) => {
      const project = issue.fields.project as { key?: string; name?: string } | undefined;
      return {
        id: issue.key,
        jiraTicketKey: issue.key,
        jiraSummary: String(issue.fields.summary ?? ''),
        jiraStatus: first(issue.fields.status) ?? '',
        soarEnvironment: project?.name ?? project?.key ?? '',
        jiraCreatedAt: jiraDate(issue.fields.created) ?? ''
      };
    })
  };
  jiraCache = { at: Date.now(), value };
  return value;
};

export default apiHandler({
  GET: async (_req, res, session) => {
    const permissions = await userPermissions(session.id);
    const can = (...names: string[]): boolean => names.some((n) => permissions.includes(n));
    const since7d = new Date(Date.now() - 7 * DAY);
    const names = async (): Promise<Map<string, string>> =>
      new Map((await prisma.customers.findMany({ select: { id: true, name: true } })).map((c) => [c.id, c.name]));

    const [ingestion, threatIntel, hunts, detection, tickets, secops] = await Promise.all([
      // Ingestion SLA across tenants.
      can('tenant.view', 'asset.view')
        ? tenantSummaries(7).then((all) => {
            const tenants = all.filter((t) => t.monitored && t.monitoredHosts > 0);
            const slas = tenants.map((t) => t.sla).filter((v): v is number => v !== null);
            return {
              tenants: tenants.length,
              hosts: tenants.reduce((s, t) => s + t.monitoredHosts, 0),
              up: tenants.reduce((s, t) => s + t.up, 0),
              down: tenants.reduce((s, t) => s + t.open, 0),
              sla: slas.length ? slas.reduce((a, b) => a + b, 0) / slas.length : null,
              belowTarget: tenants.filter((t) => t.sla !== null && t.sla < t.slaTarget).length,
              attention: tenants
                .filter((t) => t.open > 0 || (t.sla !== null && t.sla < t.slaTarget))
                .sort((a, b) => b.open - a.open || (a.sla ?? 100) - (b.sla ?? 100))
                .slice(0, 6)
                .map((t) => ({ id: t.id, name: t.name, down: t.open, up: t.up, hosts: t.monitoredHosts, sla: t.sla, target: t.slaTarget }))
            };
          })
        : null,
      // Threat intel articles from the last 7 days.
      can('threat-intel.view')
        ? Promise.all([
            prisma.tiArticles.findMany({
              select: { id: true, title: true, source: true, priority: true, publishedAt: true, createdAt: true, matchedCustomerIds: true },
              where: { deletedAt: null, OR: [{ publishedAt: { gte: since7d } }, { publishedAt: null, createdAt: { gte: since7d } }] },
              orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
              take: 1000
            }),
            names()
          ]).then(([rows, customerNames]) => {
            const count = (p: string): number => rows.filter((r) => r.priority === p).length;
            const rank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
            return {
              total: rows.length,
              critical: count('critical'),
              high: count('high'),
              matched: rows.filter((r) => parseJsonArray<string>(r.matchedCustomerIds).length > 0).length,
              top: rows
                .filter((r) => r.priority === 'critical' || r.priority === 'high')
                .sort((a, b) => (rank[a.priority ?? ''] ?? 9) - (rank[b.priority ?? ''] ?? 9))
                .slice(0, 5)
                .map((r) => ({
                  id: r.id,
                  title: r.title,
                  source: r.source,
                  priority: r.priority,
                  date: r.publishedAt ?? r.createdAt,
                  clients: parseJsonArray<string>(r.matchedCustomerIds).map((id) => customerNames.get(id) ?? id).slice(0, 3)
                }))
            };
          })
        : null,
      // Threat hunts and their latest results.
      can('threat-hunting.view')
        ? Promise.all([
            prisma.tiHunts.groupBy({ by: ['status'], _count: { _all: true }, where: { deletedAt: null } }),
            prisma.tiHuntLogs.findMany({
              select: { id: true, result: true, hitCount: true, platform: true, ranAt: true, customerId: true, hunt: { select: { id: true, title: true, articleId: true } } },
              where: { ranAt: { gte: new Date(Date.now() - 30 * DAY) }, hunt: { deletedAt: null } },
              orderBy: { ranAt: 'desc' },
              take: 200
            }),
            names()
          ]).then(([statuses, logs, customerNames]) => ({
            draft: statuses.find((s) => s.status === 'draft')?._count._all ?? 0,
            ready: statuses.find((s) => s.status === 'ready')?._count._all ?? 0,
            runs30d: logs.length,
            hits30d: logs.filter((l) => l.result === 'hits').length,
            recent: logs.slice(0, 5).map((l) => ({
              huntId: l.hunt.id,
              articleId: l.hunt.articleId,
              title: l.hunt.title,
              result: l.result,
              hits: l.hitCount,
              platform: l.platform,
              client: l.customerId ? customerNames.get(l.customerId) ?? null : null,
              ranAt: l.ranAt
            }))
          }))
        : null,
      // Detection library.
      can('detection.view', 'coverage.view')
        ? Promise.all([
            prisma.useCases.count({ where: { deletedAt: null } }),
            prisma.rules.count({ where: { deletedAt: null } }),
            prisma.detailRules.count({ where: { deletedAt: null, chronicleLiveStatus: true, NOT: { chronicleArchive: true } } }),
            prisma.detailRules.count({ where: { deletedAt: null, isPendingDeployment: true } })
          ]).then(([useCases, rules, live, pending]) => ({ useCases, rules, live, pending }))
        : null,
      // Tickets: live from Jira (All Tickets), else the ticket records (SOAR case + Jira).
      (can('all-tickets.view')
        ? jiraTickets().catch((error: unknown) => {
            console.error('[home] Jira tickets:', error instanceof Error ? error.message : error);
            return null;
          })
        : Promise.resolve(null)
      ).then(async (fromJira): Promise<IHomeTickets | null> => fromJira ?? (can('ticket-checking.view')
        ? Promise.all([
            prisma.ticketRecords.count({ where: { deletedAt: null, isClosed: false } }),
            prisma.ticketRecords.count({ where: { deletedAt: null, jiraCreatedAt: { gte: since7d } } }),
            prisma.ticketRecords.findMany({
              select: { id: true, jiraTicketKey: true, jiraSummary: true, jiraStatus: true, soarEnvironment: true, jiraCreatedAt: true },
              where: { deletedAt: null, isClosed: false },
              orderBy: { jiraCreatedAt: 'desc' },
              take: 5
            })
          ]).then(([open, last7d, latest]) => ({ source: 'records' as const, open, last7d, latest }))
        : null)),
      // Google SecOps MCP connections.
      can('secops.view')
        ? prisma.secopsMcpConnections
            .findMany({ select: { isActive: true, lastTestSuccess: true } })
            .then((rows) => ({
              connected: rows.filter((r) => r.isActive).length,
              failing: rows.filter((r) => r.isActive && r.lastTestSuccess === false).length
            }))
        : null
    ]);

    res.status(200).json({
      isSuccess: true,
      message: 'Home loaded.',
      data: {
        name: session.name ?? null,
        canChat: can('ai-chat.view'),
        canNews: can('news.view'),
        ingestion,
        threatIntel,
        hunts,
        detection,
        tickets,
        secops
      }
    });
  }
});
