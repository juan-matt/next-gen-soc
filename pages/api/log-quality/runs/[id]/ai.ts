import { apiHandler, queryId } from '@/utils/api-handler';
import { aiSummary } from '@/utils/log-health';

// AI assessment of one analysis (aggregates only, never raw logs).
export default apiHandler({
  POST: async (req, res) => {
    const data = await aiSummary(queryId(req));
    res.status(200).json({ isSuccess: true, message: 'AI summary ready.', data });
  }
});
