import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
import { requireLlm } from '@/utils/llm';
import prisma from '@/utils/prisma';
import { startArticleAnalysis } from '@/utils/threat-intel';

export default apiHandler({
  POST: async (req, res) => {
    const id = queryId(req);
    await requireLlm();
    const article = await prisma.tiArticles.findFirst({
      select: { analysisStatus: true },
      where: { id, deletedAt: null }
    });
    if (!article) throw new ApiError(404, 'Article not found.');
    if (article.analysisStatus === 'running') {
      throw new ApiError(409, 'Analysis is already running.');
    }
    await startArticleAnalysis(id);
    res.status(202).json({ isSuccess: true, message: 'AI analysis started.' });
  }
});
