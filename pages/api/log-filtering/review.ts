import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { startReview } from '@/utils/log-health';

// Checks filtering candidates of an analysis (one client) against trusted
// sources (vendor docs, public guidance), read by the default AI. Scope: the
// biggest proposed candidates (default), every candidate of the chosen log type(s), or
// rows picked by hand. Runs in the background; the page polls the run.
export default apiHandler({
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const runId = bodyString(body, 'runId', 25);
    if (!runId) throw new ApiError(400, 'Choose an analysis.');
    const logTypes = Array.isArray(body.logTypes) ? body.logTypes.filter((v): v is string => typeof v === 'string' && !!v && v.length <= 100).slice(0, 20) : null;
    const recIds = Array.isArray(body.recIds) ? body.recIds.filter((v): v is string => typeof v === 'string' && v.length <= 25).slice(0, 25) : null;
    const count = await startReview(runId, { logTypes, recIds });
    res.status(202).json({ isSuccess: true, message: `Source check started for ${count} candidate(s).` });
  }
});
