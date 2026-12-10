import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { fetchSecopsItem } from '@/utils/secops-jobs';
import { parseVia } from '@/utils/secops-mcp';

export default apiHandler({
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const id = bodyString(body, 'caseId', 200);
    if (!id) throw new ApiError(400, 'Case ID is required.');
    const data = await fetchSecopsItem(bodyString(body, 'customerId', 25), 'case', id, parseVia(body.via));
    res.status(200).json({ isSuccess: true, message: 'Case loaded.', data });
  }
});
