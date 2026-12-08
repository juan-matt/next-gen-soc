import prisma from '@/utils/prisma';
import { intParam, ok, publicApi } from '@/utils/public-api';
import { parseJsonArray } from '@/utils/threat-intel';

export default publicApi({
  GET: {
    scope: 'threat-intel:read',
    handler: async (req, res, key) => {
      const since = new Date(Date.now() - intParam(req.query.days, 7, 1, 365) * 86_400_000);
      const priority = ['critical', 'high', 'medium', 'low'].includes(String(req.query.priority)) ? String(req.query.priority) : null;
      const rows = await prisma.tiArticles.findMany({
        select: {
          id: true,
          title: true,
          link: true,
          source: true,
          summary: true,
          priority: true,
          publishedAt: true,
          createdAt: true,
          matchedCustomerIds: true,
          _count: { select: { iocs: true } }
        },
        where: {
          deletedAt: null,
          OR: [{ publishedAt: { gte: since } }, { publishedAt: null, createdAt: { gte: since } }],
          ...(priority && { priority })
        },
        orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
        take: 2000
      });
      const customers = await prisma.customers.findMany({ select: { id: true, name: true }, where: { deletedAt: null } });
      const names = new Map(customers.map((c) => [c.id, c.name]));
      const data = rows
        .map((r) => ({ ...r, clientIds: parseJsonArray<string>(r.matchedCustomerIds) }))
        // A key tied to a client only sees articles matched to that client.
        .filter((r) => !key.customerId || r.clientIds.includes(key.customerId))
        .slice(0, intParam(req.query.limit, 100, 1, 500))
        .map((r) => ({
          id: r.id,
          title: r.title,
          url: r.link,
          source: r.source,
          summary: r.summary,
          priority: r.priority,
          publishedAt: r.publishedAt ?? r.createdAt,
          iocCount: r._count.iocs,
          clients: r.clientIds
            .filter((id) => !key.customerId || id === key.customerId)
            .map((id) => ({ id, name: names.get(id) ?? null }))
        }));
      ok(res, data, `Found ${data.length} article(s).`);
    }
  }
});
