import { ApiError, apiHandler } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { INCIDENT_FILTER_FIELDS, IncidentSource, listIncidents, parseMetricsQuery, SOURCES } from '@/utils/soc-metrics';

export default apiHandler({
  GET: async (req, res) => {
    const query = parseMetricsQuery(req.query);
    const filters = Object.fromEntries(
      INCIDENT_FILTER_FIELDS.filter((key) => typeof req.query[key] === 'string').map((key) => [key, req.query[key] as string])
    );
    const openOnly = req.query.open === '1';
    const hours = (raw: unknown): number | undefined => {
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 && n <= 24 * 3650 ? n : undefined;
    };
    const data = await listIncidents({
      ...query,
      limit: 2000,
      openOnly,
      anyDate: openOnly && req.query.anyDate === '1',
      minAgeHours: hours(req.query.minAgeHours),
      maxAgeHours: hours(req.query.maxAgeHours),
      filters
    });
    res.status(200).json({ isSuccess: true, message: `Found ${data.total} incident(s).`, data });
  },
  // Removes every stored incident of one source (they come back on the next sync).
  DELETE: async (req, res) => {
    const source = req.query.source as IncidentSource;
    if (!SOURCES.includes(source)) throw new ApiError(400, 'Choose a source to clear.');
    const result = await prisma.socIncidents.deleteMany({ where: { source } });
    res.status(200).json({ isSuccess: true, message: `${result.count} incident(s) removed.` });
  }
});
