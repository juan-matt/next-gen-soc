import prisma from '@/utils/prisma';
import { clientScope, ok, publicApi } from '@/utils/public-api';

export default publicApi({
  GET: {
    scope: 'detections:read',
    handler: async (req, res, key) => {
      const customerId = clientScope(req, key);
      const rows = await prisma.detailRules.findMany({
        select: {
          id: true,
          isPendingDeployment: true,
          chronicleLiveStatus: true,
          chronicleAlerting: true,
          chronicleArchive: true,
          updatedAt: true,
          customer: { select: { id: true, code: true, name: true } },
          rule: {
            select: {
              tool: { select: { name: true } },
              useCase: {
                select: { name: true, severity: true, techniques: { select: { code: true, name: true } } }
              }
            }
          }
        },
        where: { deletedAt: null, ...(customerId && { customerId }) },
        orderBy: { updatedAt: 'desc' },
        take: 20_000
      });
      const data = rows.map((r) => ({
        id: r.id,
        client: r.customer,
        useCase: r.rule.useCase.name,
        severity: r.rule.useCase.severity,
        tool: r.rule.tool.name,
        techniques: r.rule.useCase.techniques,
        live: !!r.chronicleLiveStatus && !r.chronicleArchive,
        alerting: !!r.chronicleAlerting,
        pendingDeployment: r.isPendingDeployment,
        updatedAt: r.updatedAt
      }));
      ok(res, data, `Found ${data.length} rule(s).`);
    }
  }
});
