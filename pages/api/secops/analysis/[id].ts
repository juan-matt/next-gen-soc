import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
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
  DELETE: async (req, res) => {
    await prisma.tiSecopsAnalyses.delete({ where: { id: queryId(req) } });
    res.status(200).json({ isSuccess: true, message: 'Analysis deleted.' });
  }
});
