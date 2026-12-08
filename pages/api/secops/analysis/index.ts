import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { serializeAnalysis, startSecopsAnalysis } from '@/utils/secops-jobs';
import { getSecopsTarget } from '@/utils/secops-mcp';
import { clientNameMap, failStaleJobs } from '@/utils/threat-intel';

export default apiHandler({
  // GET /api/secops/analysis lists all analyses (newest first).
  GET: async (_req, res) => {
    await failStaleJobs();
    const [rows, names] = await Promise.all([
      prisma.tiSecopsAnalyses.findMany({ orderBy: { startedAt: 'desc' }, take: 1000 }),
      clientNameMap()
    ]);
    const data = rows.map((row) => serializeAnalysis(row, names, false));
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} analysis(es).`, data });
  },
  POST: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const customerId = bodyString(body, 'customerId', 25);
    const kind = body.kind === 'case' ? 'case' : body.kind === 'alert' ? 'alert' : null;
    const externalId = bodyString(body, 'externalId', 200);
    if (!kind || !externalId) throw new ApiError(400, 'Kind and ID are required.');
    await getSecopsTarget(customerId);
    const id = await startSecopsAnalysis(customerId, kind, externalId, session.id);
    res.status(202).json({ isSuccess: true, message: 'AI analysis started.', data: { id } });
  }
});
