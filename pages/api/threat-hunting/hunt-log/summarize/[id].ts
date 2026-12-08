import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
import { startHuntRunSummary } from '@/utils/secops-jobs';
import { SecopsError } from '@/utils/secops-mcp';

export default apiHandler({
  POST: async (req, res) => {
    try {
      await startHuntRunSummary(queryId(req));
    } catch (error) {
      if (error instanceof SecopsError) throw new ApiError(400, error.message);
      throw error;
    }
    res.status(202).json({ isSuccess: true, message: 'AI is summarising the results.' });
  }
});
