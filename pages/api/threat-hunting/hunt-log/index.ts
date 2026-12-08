import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { HUNT_PLATFORMS, HUNT_RESULTS, validCustomerId } from '@/utils/threat-hunt-api';
import { clientNameMap } from '@/utils/threat-intel';

export default apiHandler({
  GET: async (_req, res) => {
    const [logs, names] = await Promise.all([
      prisma.tiHuntLogs.findMany({
        include: {
          hunt: {
            select: {
              id: true,
              title: true,
              type: true,
              article: { select: { id: true, title: true } }
            }
          }
        },
        where: { hunt: { deletedAt: null } },
        orderBy: { ranAt: 'desc' },
        take: 2000
      }),
      clientNameMap()
    ]);
    const data = logs.map((log) => ({
      ...log,
      customerName: log.customerId ? names.get(log.customerId) ?? null : null
    }));
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} log(s).`, data });
  },
  // Record the result of running a hunt query in a client's SIEM.
  POST: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const huntId = bodyString(body, 'huntId', 25);
    const platform = bodyString(body, 'platform', 20);
    const result = bodyString(body, 'result', 20);
    if (!HUNT_PLATFORMS.includes(platform)) throw new ApiError(400, 'Platform is not valid.');
    if (!HUNT_RESULTS.includes(result)) throw new ApiError(400, 'Result is not valid.');
    const hunt = await prisma.tiHunts.findFirst({ where: { id: huntId, deletedAt: null } });
    if (!hunt) throw new ApiError(404, 'Hunt not found.');
    const hitCount =
      body.hitCount === '' || body.hitCount === null || body.hitCount === undefined
        ? null
        : Number(body.hitCount);
    if (hitCount !== null && (!Number.isInteger(hitCount) || hitCount < 0)) {
      throw new ApiError(400, 'Hit count must be a whole number.');
    }
    const ranAt = typeof body.ranAt === 'string' && body.ranAt ? new Date(body.ranAt) : new Date();
    if (isNaN(ranAt.getTime())) throw new ApiError(400, 'Run date is not valid.');

    await prisma.tiHuntLogs.create({
      data: {
        huntId,
        customerId: await validCustomerId(body.customerId),
        platform,
        result,
        hitCount,
        timeRange: bodyString(body, 'timeRange', 50) || null,
        notes: bodyString(body, 'notes', 10_000) || null,
        ranAt,
        createdById: session.id
      }
    });
    res.status(201).json({ isSuccess: true, message: 'Hunt result recorded.' });
  }
});
