import { apiHandler, bodyString } from '@/utils/api-handler';
import { callSecops, findList, getSecopsTarget } from '@/utils/secops-mcp';

export default apiHandler({
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const target = await getSecopsTarget(bodyString(body, 'customerId', 25));
    const result = await callSecops(target, 'listCases', {
      pageSize: Math.min(Math.max(Number(body.pageSize) || 100, 1), 200),
      orderBy: 'CreateTime desc'
    });
    const data = findList(result, ['cases', 'caseList', 'items']);
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} case(s).`, data });
  }
});
