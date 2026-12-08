import { apiHandler } from '@/utils/api-handler';
import { getAiCapabilities } from '@/utils/web-search';

export default apiHandler({
  GET: async (_req, res) => {
    res.status(200).json({ isSuccess: true, message: 'OK', data: await getAiCapabilities() });
  }
});
