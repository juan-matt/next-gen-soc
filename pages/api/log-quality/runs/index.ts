import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { customerName, serializeRun, startRun } from '@/utils/log-health';
import prisma from '@/utils/prisma';

export default apiHandler({
  // Analyses of one client, newest first.
  GET: async (req, res) => {
    const customerId = typeof req.query.customerId === 'string' ? req.query.customerId : '';
    if (!customerId) throw new ApiError(400, 'Choose a client.');
    const name = await customerName(customerId);
    const runs = await prisma.logHealthRuns.findMany({ where: { customerId, deletedAt: null }, orderBy: { createdAt: 'desc' }, take: 20 });
    res.status(200).json({ isSuccess: true, message: `Found ${runs.length} analysis(es).`, data: runs.map((r) => serializeRun(r, name)) });
  },
  // Starts a read-only analysis in the background.
  POST: async (req, res, session) => {
    const customerId = bodyString((req.body ?? {}) as Record<string, unknown>, 'customerId', 25);
    if (!customerId) throw new ApiError(400, 'Choose a client.');
    const id = await startRun(customerId, session.id);
    res.status(200).json({ isSuccess: true, message: 'Analysis started. It reads Google SecOps and takes a few minutes.', data: { id } });
  }
});
