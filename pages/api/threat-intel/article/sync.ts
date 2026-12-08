import { apiHandler } from '@/utils/api-handler';
import { syncArticles } from '@/utils/threat-intel';

export default apiHandler({
  POST: async (_req, res) => {
    const { added, scanned, keywords, misp } = await syncArticles(true);
    const mispText = misp
      ? misp.error
        ? ` MISP: ${misp.error}`
        : ` MISP: ${misp.scanned} event(s) checked, ${misp.added} new kept.`
      : '';
    res.status(200).json({
      isSuccess: true,
      message:
        keywords === 0 && added === 0
          ? `Scanned ${scanned} news article(s), but none were kept: there are no keywords yet. Add keywords in the Keywords tab, or your clients' log sources (vendor and product) in Manage > Asset.${mispText}`
          : `Scanned ${scanned} news article(s); ${added - (misp?.added ?? 0)} new match(es) kept.${mispText}`
    });
  }
});
