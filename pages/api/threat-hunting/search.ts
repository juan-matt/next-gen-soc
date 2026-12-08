import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { searchArticlesWithAi } from '@/utils/threat-intel';

export const config = { maxDuration: 300 };

export default apiHandler({
  POST: async (req, res) => {
    const query = bodyString(req.body ?? {}, 'query', 300);
    if (query.length < 3) throw new ApiError(400, 'Enter a topic to search for.');
    const data = await searchArticlesWithAi(query);
    res.status(200).json({ isSuccess: true, message: `AI found ${data.length} article(s).`, data });
  }
});
