import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { IOC_TYPES, IocType, refang } from '@/utils/threat-intel';

export default apiHandler({
  // Add one or more IOCs by hand: `values` may hold several, one per line.
  POST: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const articleId = bodyString(body, 'articleId', 25);
    const type = bodyString(body, 'type', 20) as IocType;
    const note = bodyString(body, 'note', 1000) || null;
    const values = bodyString(body, 'values', 100_000)
      .split(/[\r\n,]+/)
      .map((v) => refang(v))
      .filter((v) => v.length > 0 && v.length <= 1000);
    if (!(IOC_TYPES as readonly string[]).includes(type)) throw new ApiError(400, 'IOC type is not valid.');
    if (values.length === 0) throw new ApiError(400, 'Enter at least one IOC value.');
    const article = await prisma.tiArticles.findFirst({ where: { id: articleId, deletedAt: null } });
    if (!article) throw new ApiError(404, 'Article not found.');

    const existing = new Set(
      (await prisma.tiIocs.findMany({ select: { type: true, value: true }, where: { articleId } })).map(
        (ioc) => `${ioc.type}:${ioc.value.toLowerCase()}`
      )
    );
    const fresh = [...new Set(values)].filter((v) => !existing.has(`${type}:${v.toLowerCase()}`));
    await prisma.tiIocs.createMany({
      data: fresh.map((value) => ({ articleId, type, value, source: 'manual', note, createdById: session.id }))
    });
    res.status(201).json({
      isSuccess: true,
      message: `${fresh.length} IOC(s) added${fresh.length < values.length ? ` (${values.length - fresh.length} already listed)` : ''}.`
    });
  }
});
