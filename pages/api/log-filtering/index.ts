import { ApiError, apiHandler } from '@/utils/api-handler';
import { customerName, getSettings, serializeRec, serializeRun } from '@/utils/log-health';
import prisma from '@/utils/prisma';

// Recommendations of the client's latest finished analysis.
export default apiHandler({
  GET: async (req, res) => {
    const customerId = typeof req.query.customerId === 'string' ? req.query.customerId : '';
    if (!customerId) throw new ApiError(400, 'Choose a client.');
    const name = await customerName(customerId);
    const settings = await getSettings(customerId);
    const [run, running] = await Promise.all([
      prisma.logHealthRuns.findFirst({ where: { customerId, status: 'done', deletedAt: null }, orderBy: { createdAt: 'desc' } }),
      prisma.logHealthRuns.findFirst({ where: { customerId, status: 'running', deletedAt: null } })
    ]);
    if (!run) {
      res.status(200).json({ isSuccess: true, message: 'No analysis yet.', data: { run: null, running: !!running, settings, recs: [], logTypes: {} } });
      return;
    }
    const recs = await prisma.logFilterRecs.findMany({ where: { runId: run.id }, orderBy: { events: 'desc' } });
    // Volume of each log type in the analysis, for the "% of log type" estimates.
    const results = await prisma.logHealthResults.findMany({ select: { logType: true, events: true, bytes: true }, where: { runId: run.id } });
    const logTypes = Object.fromEntries(results.map((r) => [r.logType, { events: Number(r.events), bytes: r.bytes == null ? null : Number(r.bytes) }]));
    const userIds = [...new Set(recs.map((r) => r.decidedById).filter((v): v is string => !!v))];
    const users = await prisma.users.findMany({ select: { id: true, name: true, email: true }, where: { id: { in: userIds } } });
    const deciders = Object.fromEntries(users.map((u) => [u.id, u.name ?? u.email]));
    res.status(200).json({
      isSuccess: true,
      message: `Found ${recs.length} recommendation(s).`,
      data: { run: serializeRun(run, name), running: !!running, settings, recs: recs.map((r) => serializeRec(r, deciders)), logTypes }
    });
  }
});
