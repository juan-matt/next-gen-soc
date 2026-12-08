import { apiHandler } from '@/utils/api-handler';
import { tenantSummaries, windowDays } from '@/utils/ingestion-sla';

// Every client with its log sources and ingestion SLA.
export default apiHandler({
  GET: async (req, res) => {
    const days = windowDays(req.query.window);
    const tenants = await tenantSummaries(days);
    res.status(200).json({ isSuccess: true, message: `Found ${tenants.length} tenant(s).`, data: { days, tenants } });
  }
});
