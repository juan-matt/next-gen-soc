import { ApiError, apiHandler } from '@/utils/api-handler';
import { getJiraConfig, jiraAxios } from '@/utils/integrations';
import axios from 'axios';

// Jira field ids and names, to help map incident values (read-only).
export default apiHandler({
  GET: async (_req, res) => {
    const config = await getJiraConfig();
    if (!config) throw new ApiError(400, 'Jira is not connected. Set it up in Admin > Integrations.');
    try {
      const { data } = await jiraAxios(config, 20_000).get('rest/api/2/field');
      const fields = ((data ?? []) as { id: string; name: string; custom: boolean; schema?: { type?: string } }[])
        .map((f) => ({ id: f.id, name: f.name, custom: f.custom, type: f.schema?.type ?? null }))
        .sort((a, b) => a.name.localeCompare(b.name));
      res.status(200).json({ isSuccess: true, message: `Found ${fields.length} field(s).`, data: fields });
    } catch (error) {
      throw new ApiError(502, axios.isAxiosError(error) ? `Jira answered ${error.response?.status ?? error.code}.` : 'Jira could not be reached.');
    }
  }
});
