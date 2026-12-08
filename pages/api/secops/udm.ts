import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { getSecopsTarget, runUdmSearch } from '@/utils/secops-mcp';

export const config = { maxDuration: 300 };

export default apiHandler({
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const query = bodyString(body, 'query', 20_000);
    if (!query) throw new ApiError(400, 'Enter a UDM query.');
    const target = await getSecopsTarget(bodyString(body, 'customerId', 25));
    const days = Math.min(Math.max(Number(body.days) || 1, 1), 30);
    const maxEvents = Math.min(Math.max(Number(body.maxEvents) || 200, 1), 1000);
    const data = await runUdmSearch(target, query, days, maxEvents);
    res.status(200).json({
      isSuccess: true,
      message: `${data.hitCount}${data.moreAvailable ? '+' : ''} event(s) found.`,
      data
    });
  }
});
