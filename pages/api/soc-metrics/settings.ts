import { apiHandler } from '@/utils/api-handler';
import { DEFAULT_JIRA_FIELDS, DEFAULT_JQL, DEFAULT_TARGETS, getSocSettings, saveSocSettings } from '@/utils/soc-metrics';
import { jiraConfigured } from '@/utils/integrations';

const withDefaults = async () => ({
  ...(await getSocSettings()),
  jiraConfigured: await jiraConfigured(),
  defaults: { targets: DEFAULT_TARGETS, jiraFields: DEFAULT_JIRA_FIELDS, jiraJql: DEFAULT_JQL }
});

export default apiHandler({
  GET: async (_req, res) => {
    res.status(200).json({ isSuccess: true, message: 'Settings loaded.', data: await withDefaults() });
  },
  PUT: async (req, res, session) => {
    await saveSocSettings((req.body ?? {}) as Record<string, unknown>, session.id);
    res.status(200).json({ isSuccess: true, message: 'SOC metrics settings saved.', data: await withDefaults() });
  }
});
