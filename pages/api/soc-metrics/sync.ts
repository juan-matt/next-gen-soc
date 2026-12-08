import { apiHandler } from '@/utils/api-handler';
import { IncidentSource, SOURCES } from '@/utils/soc-metrics';
import { startSync } from '@/utils/soc-sync';

export default apiHandler({
  POST: async (req, res) => {
    const source = (req.body ?? {}).source as IncidentSource | undefined;
    const started = await startSync(source && SOURCES.includes(source) ? source : undefined);
    res.status(200).json({
      isSuccess: started !== null,
      message:
        started === null
          ? 'No source to sync. Turn on Jira, Google SecOps or ticket checking in Settings.'
          : started
            ? 'Sync started.'
            : 'A sync is already running.',
      data: { started: !!started }
    });
  }
});
