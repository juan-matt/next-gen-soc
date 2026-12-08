import { assetSla } from '@/utils/ingestion-sla';
import prisma from '@/utils/prisma';
import { clientScope, ok, publicApi } from '@/utils/public-api';

export default publicApi({
  GET: {
    scope: 'assets:read',
    handler: async (req, res, key) => {
      const customerId = clientScope(req, key);
      const logType = typeof req.query.logType === 'string' && req.query.logType ? req.query.logType : null;
      const rows = await prisma.assets.findMany({
        select: {
          id: true,
          dataSource: true,
          vendor: true,
          product: true,
          version: true,
          hostname: true,
          ipAddress: true,
          location: true,
          logType: true,
          ingestionMethod: true,
          isMonitored: true,
          customer: { select: { id: true, code: true, name: true } }
        },
        where: { deletedAt: null, ...(customerId && { customerId }), ...(logType && { logType }) },
        orderBy: [{ customerId: 'asc' }, { hostname: 'asc' }],
        take: 20_000
      });
      const sla = await assetSla({ days: 7, customerId: customerId ?? undefined, assetIds: rows.map((r) => r.id) });
      const data = rows.map(({ customer, ...asset }) => {
        const s = sla.get(asset.id);
        return {
          ...asset,
          client: customer,
          ingestion: s
            ? { status: s.status, sla7d: s.sla, downMinutes7d: s.downMinutes, openSince: s.openSince, lastCheckedAt: s.lastCheckedAt }
            : null
        };
      });
      ok(res, data, `Found ${data.length} asset(s).`);
    }
  }
});
