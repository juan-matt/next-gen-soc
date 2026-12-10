import { apiHandler } from '@/utils/api-handler';
import { SOURCES, SyncJob } from '@/utils/soc-metrics';
import { startSync } from '@/utils/soc-sync';

export default apiHandler({
  POST: async (req, res) => {
    const source = (req.body ?? {}).source as SyncJob | undefined;
    const valid = source === 'ingestion' || source === 'rules' || (!!source && (SOURCES as readonly string[]).includes(source));
    const started = await startSync(valid ? source : undefined);
    res.status(200).json({
      isSuccess: started !== null,
      message:
        started === null
          ? 'No source to sync. Turn on Jira, Google SecOps, SecOps log ingestion, rule health or ticket checking in Settings.'
          : started
            ? 'Sync started.'
            : 'A sync is already running.',
      data: { started: !!started }
    });
  }
});
