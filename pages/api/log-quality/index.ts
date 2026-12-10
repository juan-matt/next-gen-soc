import { apiHandler } from '@/utils/api-handler';
import { accessOf, customerName, getSettings, serializeRun } from '@/utils/log-health';
import prisma from '@/utils/prisma';

// Clients with their SecOps connection state, settings and latest analysis.
export default apiHandler({
  GET: async (_req, res) => {
    const customers = await prisma.customers.findMany({ select: { id: true, code: true, name: true }, where: { deletedAt: null }, orderBy: { name: 'asc' } });
    const clients = await Promise.all(
      customers.map(async (c) => {
        const latest = await prisma.logHealthRuns.findFirst({ where: { customerId: c.id, deletedAt: null }, orderBy: { createdAt: 'desc' } });
        const access = await accessOf(c.id);
        return {
          ...c,
          connected: !!access,
          access,
          settings: await getSettings(c.id),
          latestRun: latest ? serializeRun(latest, await customerName(c.id)) : null
        };
      })
    );
    res.status(200).json({ isSuccess: true, message: `Found ${clients.length} client(s).`, data: clients });
  }
});
