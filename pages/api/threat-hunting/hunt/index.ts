import { ApiError, apiHandler } from '@/utils/api-handler';
import { getActiveLlm } from '@/utils/llm';
import prisma from '@/utils/prisma';
import {
  applyIocTemplate,
  listHunts,
  parseHuntBody,
  validCustomerId
} from '@/utils/threat-hunt-api';
import { failStaleJobs, startHuntQueryGeneration } from '@/utils/threat-intel';

export default apiHandler({
  GET: async (_req, res) => {
    await failStaleJobs();
    const data = await listHunts();
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} hunt(s).`, data });
  },
  // IOC hunts get template queries at once; hypothesis hunts start AI generation.
  POST: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const type = body.type === 'ioc' ? 'ioc' : body.type === 'hypothesis' ? 'hypothesis' : null;
    if (!type) throw new ApiError(400, 'Hunt type must be "ioc" or "hypothesis".');
    const { title, hypothesis } = parseHuntBody(body);
    if (!title) throw new ApiError(400, 'Title is required.');
    const customerId = await validCustomerId(body.customerId);
    const articleId = typeof body.articleId === 'string' && body.articleId ? body.articleId : null;
    if (articleId && !(await prisma.tiArticles.findFirst({ where: { id: articleId, deletedAt: null } }))) {
      throw new ApiError(404, 'Article not found.');
    }
    if (type === 'ioc' && !articleId) throw new ApiError(400, 'An IOC hunt must belong to an article.');
    if (type === 'hypothesis' && !hypothesis && !articleId) {
      throw new ApiError(400, 'Write a hypothesis, or start the hunt from an article.');
    }

    // A ready-made query (e.g. a pivot query from a SecOps case analysis).
    const secopsQuery =
      typeof body.secopsQuery === 'string' && body.secopsQuery.trim()
        ? body.secopsQuery.trim().slice(0, 100_000)
        : null;
    const hunt = await prisma.tiHunts.create({
      data: {
        type,
        title,
        hypothesis,
        customerId,
        articleId,
        createdById: session.id,
        ...(secopsQuery && { secopsQuery, queryStatus: 'done', status: 'ready' })
      }
    });

    let message = 'Hunt created.';
    if (secopsQuery) {
      message = 'Hunt created with the Google SecOps query.';
    } else if (type === 'ioc') {
      try {
        const count = await applyIocTemplate(hunt.id);
        message = `IOC hunt created with queries for ${count} IOC(s).`;
      } catch (error) {
        message = `Hunt created. ${error instanceof Error ? error.message : ''}`;
      }
    } else if (!(await getActiveLlm())) {
      message =
        'Hunt created. Add an AI provider to generate queries, or write them with Edit.';
    } else {
      try {
        await startHuntQueryGeneration(hunt.id);
        message = 'Hypothesis hunt created. AI is writing the queries.';
      } catch (error) {
        message = `Hunt created, but AI generation could not start: ${error instanceof Error ? error.message : ''}`;
      }
    }
    res.status(201).json({ isSuccess: true, message, data: { id: hunt.id } });
  }
});
