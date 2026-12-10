import { ApiError, apiHandler } from '@/utils/api-handler';
import { listMdrAlerts, mdrClients, MdrSource } from '@/utils/mdr-sources';

// MDR > Alerts: SentinelOne threats and Cortex XDR incidents, read live.
export default apiHandler({
  GET: async (req, res) => {
    const q = (key: string): string => (typeof req.query[key] === 'string' ? (req.query[key] as string) : '');
    const days = Number(q('days') || 7);
    if (!Number.isInteger(days) || days < 1 || days > 90) throw new ApiError(400, 'Days must be from 1 to 90.');
    const source = q('source') === 'sentinelone' || q('source') === 'cortex' ? (q('source') as MdrSource) : null;
    const result = await listMdrAlerts({ customerId: q('customerId') || null, source, days });
    res.status(200).json({
      isSuccess: true,
      message: `Found ${result.alerts.length} alert(s) from ${result.sources} source(s).`,
      data: { ...result, clients: await mdrClients(), alerts: result.alerts.map(({ raw: _raw, ...rest }) => rest) }
    });
  }
});
