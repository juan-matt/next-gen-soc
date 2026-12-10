import { ApiError, apiHandler } from '@/utils/api-handler';
import { getTriageAutoConfig, ITriageAutoConfig, readTriageAutoState, saveTriageAutoConfig } from '@/utils/integrations';
import { runTriageAuto } from '@/utils/triage-auto';

// Run mode of the AI triage (SecOps > Playbook): manual (default) or automatic.
// Automatic only reads SecOps (list alerts / cases); nothing is written there.
export default apiHandler({
  GET: async (_req, res) => {
    const [config, state] = await Promise.all([getTriageAutoConfig(), readTriageAutoState()]);
    res.status(200).json({ isSuccess: true, message: 'OK', data: { ...config, state } });
  },
  PUT: async (req, res, session) => {
    const body = (req.body ?? {}) as Partial<ITriageAutoConfig>;
    const config = await saveTriageAutoConfig(
      {
        mode: body.mode,
        source: body.source,
        customerIds: body.customerIds,
        intervalMinutes: body.intervalMinutes,
        minSeverity: body.minSeverity,
        maxPerRun: body.maxPerRun,
        via: body.via
      },
      session.id
    );
    res.status(200).json({
      isSuccess: true,
      message: config.mode === 'auto' ? 'Automatic triage is on.' : 'Run mode set to Manual.',
      data: { ...config, state: await readTriageAutoState() }
    });
  },
  // "Check now": one pass without waiting for the interval.
  POST: async (_req, res) => {
    const config = await getTriageAutoConfig();
    if (config.mode !== 'auto') throw new ApiError(400, 'Switch the run mode to Automatic first.');
    if (!config.customerIds.length) throw new ApiError(400, 'Choose at least one client.');
    const state = await runTriageAuto(true);
    res.status(200).json({
      isSuccess: true,
      message: state?.lastRun ? `Checked: ${state.lastRun.started} triage(s) started.` : 'A check is already running.',
      data: { ...config, state: state ?? (await readTriageAutoState()) }
    });
  }
});
