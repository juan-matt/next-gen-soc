import { apiHandler, bodyString } from '@/utils/api-handler';
import { callSecops, findList, getSecopsTarget } from '@/utils/secops-mcp';

export default apiHandler({
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const target = await getSecopsTarget(bodyString(body, 'customerId', 25));
    const days = Math.min(Math.max(Number(body.days) || 1, 1), 30);
    const end = new Date();
    const start = new Date(end.getTime() - days * 86_400_000);
    const result = await callSecops(target, 'listAlerts', {
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      hoursBack: days * 24,
      maxAlerts: Math.min(Math.max(Number(body.maxAlerts) || 100, 1), 500),
      ...(body.openOnly !== false && { statusFilter: 'feedback_summary.status != "CLOSED"' })
    });
    const data = findList(result, ['alerts', 'alertList', 'securityAlerts', 'items']);
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} alert(s).`, data });
  }
});
