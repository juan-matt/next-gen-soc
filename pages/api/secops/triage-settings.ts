import { apiHandler } from '@/utils/api-handler';
import { getTriageSettings, saveTriageSettings } from '@/utils/integrations';
import { DEFAULT_TRIAGE_INSTRUCTIONS } from '@/utils/triage-prompt';

// Prompt and search window of the AI triage (playbook and manual).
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
        maxEntities: body.maxEntities !== undefined ? Number(body.maxEntities) : undefined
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
