import { apiHandler, bodyString } from '@/utils/api-handler';
import { callSecops, findList, getSecopsTargetVia, parseVia, SECOPS_VIA_LABEL } from '@/utils/secops-mcp';

// SIEM alerts of one client: MCP server or Chronicle API (GET only), as chosen.
export default apiHandler({
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const target = await getSecopsTargetVia(bodyString(body, 'customerId', 25), parseVia(body.via));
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
    const via = target.via ?? 'mcp';
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} alert(s) through ${SECOPS_VIA_LABEL[via]}.`, data, via });
  }
});
