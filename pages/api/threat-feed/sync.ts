import { apiHandler, bodyString } from '@/utils/api-handler';
import { feedSource, syncFeeds } from '@/utils/threat-feeds';

// Pull the feeds now (all, or one source). Runs in the background.
export default apiHandler({
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const source = bodyString(body, 'source', 30);
    void syncFeeds(true, source && feedSource(source) ? source : undefined).catch((error: unknown) =>
      console.error('[threat-feeds] sync failed:', error instanceof Error ? error.message : error)
    );
    res.status(202).json({ isSuccess: true, message: 'Syncing the feeds. This takes a minute.' });
  }
});
