import { apiHandler } from '@/utils/api-handler';
import { getRuleHealth } from '@/utils/rule-health';
import { parseMetricsQuery } from '@/utils/soc-metrics';

// SOC Metrics > Rule health: what the SOC Metrics sync stored from SecOps
// (rule catalog and detections per rule and day) for the dashboard's period
// and client. No SecOps call here.
export default apiHandler({
  GET: async (req, res) => {
    const data = await getRuleHealth(parseMetricsQuery(req.query));
    res.status(200).json({ isSuccess: true, message: `Found ${data.detail.length} rule(s) that fired.`, data });
  }
});
