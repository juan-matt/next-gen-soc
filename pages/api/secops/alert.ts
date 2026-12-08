import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { fetchSecopsItem } from '@/utils/secops-jobs';

export default apiHandler({
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const alertId = bodyString(body, 'alertId', 200);
    if (!alertId) throw new ApiError(400, 'Alert ID is required.');
    const data = await fetchSecopsItem(bodyString(body, 'customerId', 25), 'alert', alertId);
    res.status(200).json({ isSuccess: true, message: 'Alert loaded.', data });
  }
});
