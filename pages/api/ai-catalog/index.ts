import { aiCatalog } from '@/utils/ai-catalog';
import { apiHandler } from '@/utils/api-handler';

// Admin > AI MCP & Agent: the AI features, their tools and the MCP servers.
export default apiHandler({
  GET: async (_req, res) => {
    res.status(200).json({ isSuccess: true, message: 'OK', data: await aiCatalog() });
  }
});
