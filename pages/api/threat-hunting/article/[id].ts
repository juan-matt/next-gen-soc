import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { getArticleDetail } from '@/utils/threat-intel';

export default apiHandler({
  GET: async (req, res) => {
    const data = await getArticleDetail(queryId(req));
    if (!data) throw new ApiError(404, 'Article not found.');
    res.status(200).json({ isSuccess: true, message: 'Article found.', data });
  },
  DELETE: async (req, res) => {
    const article = await prisma.tiArticles.update({
      where: { id: queryId(req) },
      data: { deletedAt: new Date() }
    });
    res.status(200).json({ isSuccess: true, message: `Article "${article.title}" has been removed.` });
  }
});
