import { tenantSummaries, windowDays } from '@/utils/ingestion-sla';
import { ok, publicApi } from '@/utils/public-api';

export default publicApi({
  GET: {
    scope: 'tenants:read',
    handler: async (req, res, key) => {
      const days = windowDays(req.query.window);
      const data = await tenantSummaries(days, key.customerId ?? undefined);
      ok(res, { days, tenants: data }, `Found ${data.length} tenant(s).`);
    }
  }
});
