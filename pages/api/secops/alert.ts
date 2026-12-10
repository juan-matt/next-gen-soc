import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { fetchSecopsItem } from '@/utils/secops-jobs';
import { parseVia } from '@/utils/secops-mcp';

export default apiHandler({
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const id = bodyString(body, 'alertId', 200);
    if (!id) throw new ApiError(400, 'Alert ID is required.');
    const data = await fetchSecopsItem(bodyString(body, 'customerId', 25), 'alert', id, parseVia(body.via));
    res.status(200).json({ isSuccess: true, message: 'Alert loaded.', data });
  }
});
