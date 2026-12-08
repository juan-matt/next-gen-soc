import { apiHandler } from '@/utils/api-handler';
import { listArticles, syncArticles } from '@/utils/threat-intel';

export default apiHandler({
  GET: async (_req, res) => {
    // Pulls new feed articles at most every 30 minutes.
    await syncArticles().catch(() => undefined);
    const data = await listArticles();
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} article(s).`, data });
  }
});
