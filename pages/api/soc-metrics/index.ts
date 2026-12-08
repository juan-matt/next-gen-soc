import { apiHandler } from '@/utils/api-handler';
import { computeSocMetrics, parseMetricsQuery } from '@/utils/soc-metrics';
import { syncIfStale } from '@/utils/soc-sync';

// SOC Metrics dashboard figures. Reading them also starts the hourly sync.
export default apiHandler({
  GET: async (req, res) => {
    await syncIfStale().catch(() => undefined);
    const data = await computeSocMetrics(parseMetricsQuery(req.query));
    res.status(200).json({ isSuccess: true, message: 'SOC metrics loaded.', data });
  }
});
