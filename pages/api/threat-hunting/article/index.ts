import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { getActiveLlm } from '@/utils/llm';
import {
  addArticle,
  extractPatternIocs,
  fetchArticleText,
  isPublicHttpUrl,
  listArticles,
  startArticleAnalysis,
  syncArticles
} from '@/utils/threat-intel';

export default apiHandler({
  GET: async (_req, res) => {
    await syncArticles().catch(() => undefined);
    const data = await listArticles();
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} article(s).`, data });
  },
  // Add an article manually (or one picked from AI search), then analyse it.
  POST: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const link = bodyString(body, 'link', 1000);
    let title = bodyString(body, 'title', 500);
    const summary = bodyString(body, 'summary', 5000);
    let content = bodyString(body, 'content', 200_000);
    const source = bodyString(body, 'source', 100);
    if (!isPublicHttpUrl(link)) throw new ApiError(400, 'Link must be a public http(s) URL.');
    if (!content) content = (await fetchArticleText(link)) ?? '';
    if (!title) title = content.split('\n').find((line) => line.trim().length > 10)?.trim().slice(0, 200) ?? link;
    if (!summary && !content) {
      throw new ApiError(400, 'Could not read the page. Paste the article text into Content.');
    }
    const { id, isNew } = await addArticle({
      title,
      link,
      summary,
      content,
      source,
      origin: body.origin === 'ai_search' ? 'ai_search' : 'manual',
      createdById: session.id
    });
    let message = 'This article is already in the list.';
    if (isNew) {
      if (await getActiveLlm()) {
        await startArticleAnalysis(id);
        message = 'Article added. AI analysis started.';
      } else {
        const count = await extractPatternIocs(id);
        message = `Article added with ${count} pattern-matched IOC(s). Add an AI provider for the full analysis.`;
      }
    }
    res.status(isNew ? 201 : 200).json({ isSuccess: true, message, data: { id } });
  }
});
