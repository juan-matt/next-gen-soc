import { apiHandler } from '@/utils/api-handler';
import { getTriageSettings, saveTriageSettings } from '@/utils/integrations';
import { cleanEntityOrder } from '@/utils/triage-order';
import { DEFAULT_TRIAGE_INSTRUCTIONS } from '@/utils/triage-prompt';

// Prompt, search window, entity order and IOC check mode of the AI triage (playbook and manual).
export default apiHandler({
  GET: async (_req, res) => {
    res.status(200).json({
      isSuccess: true,
      message: 'OK',
      data: { ...(await getTriageSettings()), defaultInstructions: DEFAULT_TRIAGE_INSTRUCTIONS }
    });
  },
  PUT: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const data = await saveTriageSettings(
      {
        instructions: typeof body.instructions === 'string' ? body.instructions : undefined,
        windowHours: body.windowHours !== undefined ? Number(body.windowHours) : undefined,
        maxEntities: body.maxEntities !== undefined ? Number(body.maxEntities) : undefined,
        entityOrderMode: body.entityOrderMode === 'by-alert' ? 'by-alert' : body.entityOrderMode === 'custom' ? 'custom' : undefined,
        entityOrder: Array.isArray(body.entityOrder) ? cleanEntityOrder(body.entityOrder) : undefined,
        iocCheckMode: body.iocCheckMode === 'deep' ? 'deep' : body.iocCheckMode === 'quick' ? 'quick' : undefined
      },
      session.id
    );
    res.status(200).json({
      isSuccess: true,
      message: 'Triage settings saved.',
      data: { ...data, defaultInstructions: DEFAULT_TRIAGE_INSTRUCTIONS }
    });
  }
});
