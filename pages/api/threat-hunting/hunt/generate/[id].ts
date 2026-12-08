import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
import { requireLlm } from '@/utils/llm';
import prisma from '@/utils/prisma';
import { applyIocTemplate } from '@/utils/threat-hunt-api';
import { startHuntQueryGeneration } from '@/utils/threat-intel';

// mode "template" rebuilds IOC sweep queries; mode "ai" asks the AI.
export default apiHandler({
  POST: async (req, res) => {
    const id = queryId(req);
    const hunt = await prisma.tiHunts.findFirst({ where: { id, deletedAt: null } });
    if (!hunt) throw new ApiError(404, 'Hunt not found.');
    if (req.body?.mode === 'template') {
      const count = await applyIocTemplate(id);
      return res.status(200).json({ isSuccess: true, message: `Queries rebuilt from ${count} IOC(s).` });
    }
    if (hunt.queryStatus === 'running') throw new ApiError(409, 'AI is already writing queries for this hunt.');
    await requireLlm();
    await startHuntQueryGeneration(id);
    res.status(202).json({ isSuccess: true, message: 'AI is writing the queries.' });
  }
});
