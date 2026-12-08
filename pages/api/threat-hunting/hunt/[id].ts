import { ApiError, apiHandler, bodyString, queryId } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { HUNT_STATUSES, parseHuntBody, validCustomerId } from '@/utils/threat-hunt-api';
import { clientNameMap } from '@/utils/threat-intel';

export default apiHandler({
  GET: async (req, res) => {
    const hunt = await prisma.tiHunts.findFirst({
      where: { id: queryId(req), deletedAt: null },
      include: {
        article: { select: { id: true, title: true } },
        logs: { orderBy: { ranAt: 'desc' } }
      }
    });
    if (!hunt) throw new ApiError(404, 'Hunt not found.');
    const names = await clientNameMap();
    res.status(200).json({
      isSuccess: true,
      message: 'Hunt found.',
      data: {
        ...hunt,
        customerName: hunt.customerId ? names.get(hunt.customerId) ?? null : null,
        logs: hunt.logs.map((log) => ({
          ...log,
          customerName: log.customerId ? names.get(log.customerId) ?? null : null
        }))
      }
    });
  },
  // Partial update: only the fields present in the body change.
  PUT: async (req, res) => {
    const id = queryId(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const data: Record<string, unknown> = {};
    if ('title' in body || 'hypothesis' in body) {
      const { title, hypothesis } = parseHuntBody(body);
      if ('title' in body) {
        if (!title) throw new ApiError(400, 'Title is required.');
        data.title = title;
      }
      if ('hypothesis' in body) data.hypothesis = hypothesis;
    }
    if ('customerId' in body) data.customerId = await validCustomerId(body.customerId);
    if ('status' in body) {
      if (!HUNT_STATUSES.includes(String(body.status))) throw new ApiError(400, 'Status is not valid.');
      data.status = body.status;
    }
    if ('secopsQuery' in body) data.secopsQuery = bodyString(body, 'secopsQuery', 100_000) || null;
    if ('sentinelQuery' in body) data.sentinelQuery = bodyString(body, 'sentinelQuery', 100_000) || null;
    if ('queryNotes' in body) data.queryNotes = bodyString(body, 'queryNotes', 20_000) || null;
    await prisma.tiHunts.update({ where: { id }, data });
    res.status(200).json({ isSuccess: true, message: 'Hunt has been updated.' });
  },
  DELETE: async (req, res) => {
    const hunt = await prisma.tiHunts.update({
      where: { id: queryId(req) },
      data: { deletedAt: new Date() }
    });
    res.status(200).json({ isSuccess: true, message: `Hunt "${hunt.title}" has been deleted.` });
  }
});
