import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { enrichArticleIocs } from '@/utils/ioc-enrichment';
import prisma from '@/utils/prisma';

// Look the IOCs of an article up in MISP and AbuseIPDB (read-only calls).
export default apiHandler({
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const articleId = bodyString(body, 'articleId', 25);
    const article = await prisma.tiArticles.findFirst({ select: { id: true }, where: { id: articleId, deletedAt: null } });
    if (!article) throw new ApiError(404, 'Article not found.');
    let result;
    try {
      result = await enrichArticleIocs(articleId, body.force === true);
    } catch (error) {
      throw new ApiError(400, error instanceof Error ? error.message : 'The check failed.');
    }
    const parts = [
      `${result.checked} IOC(s) checked`,
      result.mispHits ? `${result.mispHits} found in MISP` : '',
      result.abuseChecked ? `${result.abuseChecked} IP(s) checked in AbuseIPDB` : '',
      result.skippedIps ? `${result.skippedIps} IP(s) left for the next check (quota guard)` : ''
    ].filter(Boolean);
    res.status(result.errors.length && !result.mispHits && !result.abuseChecked ? 400 : 200).json({
      isSuccess: !(result.errors.length && !result.mispHits && !result.abuseChecked),
      message: `${parts.join(', ')}.${result.errors.length ? ` ${result.errors.join(' ')}` : ''}`,
      data: result
    });
  }
});
