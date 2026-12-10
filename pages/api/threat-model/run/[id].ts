import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
import { requireLlm } from '@/utils/llm';
import prisma from '@/utils/prisma';
import { startThreatModel } from '@/utils/threat-intel';

// Re-run the research and drafting with the same inputs.
export default apiHandler({
  POST: async (req, res, session) => {
    const id = queryId(req);
    const row = await prisma.tiThreatModels.findFirst({ where: { id, deletedAt: null } });
    if (!row) throw new ApiError(404, 'Threat model not found.');
    if (['queued', 'researching', 'profiling', 'drafting'].includes(row.status)) {
      throw new ApiError(409, 'This threat model is already running.');
    }
    await requireLlm();
    await startThreatModel(id, session.id);
    res.status(202).json({ isSuccess: true, message: 'Threat model re-run started.' });
  }
});
