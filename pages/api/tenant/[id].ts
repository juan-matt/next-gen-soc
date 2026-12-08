import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
import { assetSla, tenantSummaries, windowDays } from '@/utils/ingestion-sla';
import prisma from '@/utils/prisma';

export default apiHandler({
  // One client: summary, log sources and every host with its SLA.
  GET: async (req, res) => {
    const id = queryId(req);
    const days = windowDays(req.query.window);
    const [tenant] = await tenantSummaries(days, id);
    if (!tenant) throw new ApiError(404, 'Tenant not found.');
    const [assets, sla] = await Promise.all([
      prisma.assets.findMany({
        select: {
          id: true,
          hostname: true,
          ipAddress: true,
          logType: true,
          vendor: true,
          product: true,
          ingestionMethod: true,
          threshold: true,
          isMonitored: true,
          isSnoozed: true
        },
        where: { customerId: id, deletedAt: null },
        orderBy: [{ logType: 'asc' }, { hostname: 'asc' }]
      }),
      assetSla({ days, customerId: id })
    ]);
    const hosts = assets.map((asset) => ({ ...asset, ...sla.get(asset.id) }));
    res.status(200).json({ isSuccess: true, message: 'Tenant found.', data: { days, tenant, hosts } });
  },
  // Change the ingestion SLA target.
  PUT: async (req, res) => {
    const id = queryId(req);
    const raw = (req.body ?? {}).slaTarget;
    const target = raw === null || raw === '' ? null : Number(raw);
    if (target !== null && (!Number.isFinite(target) || target < 50 || target > 100)) {
      throw new ApiError(400, 'The SLA target must be between 50 and 100 percent.');
    }
    const result = await prisma.customers.updateMany({
      where: { id, deletedAt: null },
      data: { ingestionSlaTarget: target === null ? null : Math.round(target * 100) / 100 }
    });
    if (!result.count) throw new ApiError(404, 'Tenant not found.');
    res.status(200).json({ isSuccess: true, message: 'SLA target saved.' });
  }
});
