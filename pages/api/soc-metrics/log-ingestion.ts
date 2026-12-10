import { apiHandler } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { getSocSettings, parseMetricsQuery } from '@/utils/soc-metrics';

const WIB_MS = 7 * 3_600_000;
const wibDay = (at: Date): string => new Date(at.getTime() + WIB_MS).toISOString().slice(0, 10);

// SOC Metrics > Log ingestion: what the SOC Metrics sync stored from the SecOps
// ingestion metrics (Chronicle service account key per client), for the
// dashboard's period and client. No SecOps call here.
export default apiHandler({
  GET: async (req, res) => {
    const query = parseMetricsQuery(req.query);
    const fromDay = wibDay(query.from);
    const toDay = wibDay(new Date(query.to.getTime() - 1));
    const settings = await getSocSettings();
    const rows = await prisma.socLogIngestion.findMany({
      where: { day: { gte: fromDay, lte: toDay }, ...(query.customerId ? { customerId: query.customerId } : {}) },
      orderBy: { day: 'asc' },
      take: 100_000
    });
    const customers = await prisma.customers.findMany({
      select: { id: true, name: true },
      where: { id: { in: [...new Set(rows.map((r) => r.customerId))] } }
    });
    const names = Object.fromEntries(customers.map((c) => [c.id, c.name]));
    res.status(200).json({
      isSuccess: true,
      message: `Found ${rows.length} row(s).`,
      data: {
        enabled: settings.ingestionEnabled,
        sync: settings.syncStatus.ingestion ?? null,
        fromDay,
        toDay,
        rows: rows.map((r) => ({
          customerId: r.customerId,
          customerName: names[r.customerId] ?? 'Unknown client',
          logType: r.logType,
          day: r.day,
          logs: Number(r.logs),
          events: Number(r.events),
          bytes: Number(r.bytes),
          failed: Number(r.failed),
          drops: Number(r.drops)
        }))
      }
    });
  }
});
