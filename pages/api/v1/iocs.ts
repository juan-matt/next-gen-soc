import prisma from '@/utils/prisma';
import { intParam, ok, publicApi } from '@/utils/public-api';
import { parseJsonArray } from '@/utils/threat-intel';

export default publicApi({
  GET: {
    scope: 'threat-intel:read',
    handler: async (req, res, key) => {
      const since = new Date(Date.now() - intParam(req.query.days, 7, 1, 365) * 86_400_000);
      const type = typeof req.query.type === 'string' && /^[a-z0-9]{2,20}$/.test(req.query.type) ? req.query.type : null;
      const rows = await prisma.tiIocs.findMany({
        select: {
          type: true,
          value: true,
          note: true,
          createdAt: true,
          article: { select: { id: true, title: true, priority: true, matchedCustomerIds: true, deletedAt: true } }
        },
        where: { createdAt: { gte: since }, ...(type && { type }), article: { deletedAt: null } },
        orderBy: { createdAt: 'desc' },
        take: 20_000
      });
      const data = rows
        .filter((r) => !key.customerId || parseJsonArray<string>(r.article.matchedCustomerIds).includes(key.customerId))
        .slice(0, intParam(req.query.limit, 1000, 1, 5000))
        .map((r) => ({
          type: r.type,
          value: r.value,
          note: r.note,
          seenAt: r.createdAt,
          article: { id: r.article.id, title: r.article.title, priority: r.article.priority }
        }));
      ok(res, data, `Found ${data.length} IOC(s).`);
    }
  }
});
