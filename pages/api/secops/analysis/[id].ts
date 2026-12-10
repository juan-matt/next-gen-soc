import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
import { queueTriage } from '@/utils/alert-triage';
import { requireLlm } from '@/utils/llm';
import prisma from '@/utils/prisma';
import { serializeAnalysis } from '@/utils/secops-jobs';
import { renderMarkdown } from '@/utils/ai-chat-render';
import { clientNameMap, failStaleJobs } from '@/utils/threat-intel';

export default apiHandler({
  GET: async (req, res) => {
    await failStaleJobs();
    const row = await prisma.tiSecopsAnalyses.findUnique({ where: { id: queryId(req) } });
    if (!row) throw new ApiError(404, 'Analysis not found.');
    res.status(200).json({
      isSuccess: true,
      message: 'Analysis found.',
      data: {
        ...serializeAnalysis(row, await clientNameMap()),
        reportHtml: row.report ? await renderMarkdown(row.report) : null
      }
    });
  },
  // Start the AI triage of a case / alert waiting in Manual mode.
  POST: async (req, res, session) => {
    const row = await prisma.tiSecopsAnalyses.findUnique({ where: { id: queryId(req) } });
    if (!row) throw new ApiError(404, 'Analysis not found.');
    if (row.status !== 'waiting') throw new ApiError(409, 'This triage is not waiting for an analyst.');
    const llm = await requireLlm();
    const started = await prisma.tiSecopsAnalyses.updateMany({
      where: { id: row.id, status: 'waiting' },
      data: { status: 'running', stage: 'queued', startedAt: new Date(), provider: `${llm.name} (${llm.model})`, createdById: session.id }
    });
    if (!started.count) throw new ApiError(409, 'This triage was already started.');
    queueTriage(row.id);
    res.status(202).json({ isSuccess: true, message: 'AI triage started.', data: { id: row.id } });
  },
  DELETE: async (req, res) => {
    await prisma.tiSecopsAnalyses.delete({ where: { id: queryId(req) } });
    res.status(200).json({ isSuccess: true, message: 'Analysis deleted.' });
  }
});
