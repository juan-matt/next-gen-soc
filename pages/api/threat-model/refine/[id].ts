import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
import { isDemoMode } from '@/utils/demo';
import { requireLlm } from '@/utils/llm';
import prisma from '@/utils/prisma';
import { one, parseThreatModelUpload } from '@/utils/threat-model-upload';
import { startRefine } from '@/utils/threat-model-versions';

export const config = { api: { bodyParser: false } };

// Refine a finished threat model into a new version: new internal files
// (diagrams, crown jewels, exposed systems, existing detections), a note on
// what is new, and optionally a fresh web search. mode "full" redrafts the
// whole profile with every file instead.
export default apiHandler({
  POST: async (req, res, session) => {
    const id = queryId(req);
    const parent = await prisma.tiThreatModels.findFirst({ where: { id, deletedAt: null }, select: { demoPreset: true } });
    if (!parent) throw new ApiError(404, 'Threat model not found.');
    const { fields, files } = await parseThreatModelUpload(req);
    const note = one(fields.note);
    if (note.length > 20_000) throw new ApiError(400, 'The note is too long (max 20,000 characters).');
    if (!(isDemoMode() && parent.demoPreset)) await requireLlm();
    const newId = await startRefine(
      id,
      { files, note, searchWeb: one(fields.searchWeb) === 'true', mode: one(fields.mode) === 'full' ? 'full' : 'refine' },
      session.id
    );
    res.status(201).json({ isSuccess: true, message: 'New version started. The AI is reassessing the threat model.', data: { id: newId } });
  }
});
