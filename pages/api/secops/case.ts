import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { fetchSecopsItem } from '@/utils/secops-jobs';

export default apiHandler({
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const caseId = bodyString(body, 'caseId', 200);
    if (!caseId) throw new ApiError(400, 'Case ID is required.');
    const data = await fetchSecopsItem(bodyString(body, 'customerId', 25), 'case', caseId);
    res.status(200).json({ isSuccess: true, message: 'Case loaded.', data });
  }
});
