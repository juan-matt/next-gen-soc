import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
import { customerName, serializeResult, serializeRun } from '@/utils/log-health';
import prisma from '@/utils/prisma';

export default apiHandler({
  GET: async (req, res) => {
    const run = await prisma.logHealthRuns.findFirst({ where: { id: queryId(req), deletedAt: null } });
    if (!run) throw new ApiError(404, 'Analysis not found.');
    const results = await prisma.logHealthResults.findMany({ where: { runId: run.id }, orderBy: { score: 'asc' } });
    res.status(200).json({
      isSuccess: true,
      message: 'Analysis found.',
      data: { ...serializeRun(run, await customerName(run.customerId)), results: results.map(serializeResult) }
    });
  },
  DELETE: async (req, res) => {
    const result = await prisma.logHealthRuns.updateMany({ where: { id: queryId(req), deletedAt: null }, data: { deletedAt: new Date() } });
    if (!result.count) throw new ApiError(404, 'Analysis not found.');
    res.status(200).json({ isSuccess: true, message: 'Analysis deleted.' });
  }
});
