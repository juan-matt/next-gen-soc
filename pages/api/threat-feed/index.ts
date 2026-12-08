import { apiHandler } from '@/utils/api-handler';
import { feedStatus, feedsSyncing, FeedGroup, listFeedItems } from '@/utils/threat-feeds';

const GROUPS: FeedGroup[] = ['vulnerability', 'c2', 'ip', 'url'];

// Threat Intel > Threat Feeds: source status and the entries of one group.
export default apiHandler({
  GET: async (req, res) => {
    const group = GROUPS.includes(req.query.group as FeedGroup) ? (req.query.group as FeedGroup) : 'vulnerability';
    const [sources, list] = await Promise.all([
      feedStatus(),
      listFeedItems({
        group,
        source: typeof req.query.source === 'string' && req.query.source ? req.query.source : undefined,
        search: typeof req.query.search === 'string' ? req.query.search.slice(0, 200) : undefined,
        ransomware: req.query.ransomware === 'true',
        take: Number(req.query.take) > 0 ? Number(req.query.take) : undefined
      })
    ]);
    res.status(200).json({ isSuccess: true, message: 'OK', data: { syncing: feedsSyncing(), sources, ...list } });
  }
});
