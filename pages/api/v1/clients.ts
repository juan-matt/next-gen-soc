import { DEFAULT_SLA_TARGET } from '@/utils/ingestion-sla';
import prisma from '@/utils/prisma';
import { ok, publicApi } from '@/utils/public-api';

export default publicApi({
  GET: {
    scope: 'clients:read',
    handler: async (_req, res, key) => {
      const rows = await prisma.customers.findMany({
        select: { id: true, code: true, name: true, isMonitored: true, ingestionSlaTarget: true, jiraProject: true },
        where: { deletedAt: null, ...(key.customerId && { id: key.customerId }) },
        orderBy: { name: 'asc' }
      });
      const data = rows.map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        isMonitored: c.isMonitored,
        jiraProject: c.jiraProject,
        ingestionSlaTarget: c.ingestionSlaTarget ?? DEFAULT_SLA_TARGET
      }));
      ok(res, data, `Found ${data.length} client(s).`);
    }
  }
});
