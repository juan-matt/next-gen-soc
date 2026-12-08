import { clientScope, ok, publicApi } from '@/utils/public-api';
import { computeSocMetrics, parseMetricsQuery } from '@/utils/soc-metrics';

export default publicApi({
  GET: {
    scope: 'metrics:read',
    handler: async (req, res, key) => {
      const { clients, sources, syncRunning, jiraConfigured, ...data } = await computeSocMetrics(
        parseMetricsQuery(req.query, clientScope(req, key))
      );
      // Sync details and the client list are for AgenticSOC users, not for API callers.
      void syncRunning;
      void jiraConfigured;
      ok(
        res,
        {
          ...data,
          ...(!key.customerId && { clients }),
          sources: Object.fromEntries(Object.entries(sources).map(([name, s]) => [name, { count: s.count, enabled: s.enabled }]))
        },
        'SOC metrics loaded. Times are in minutes, rates in percent.'
      );
    }
  }
});
