import { apiHandler, queryId } from '@/utils/api-handler';
import { testSecops } from '@/utils/secops-mcp';

export default apiHandler({
  POST: async (req, res) => {
    const data = await testSecops(queryId(req));
    res.status(200).json({
      isSuccess: true,
      message: `Connected to the SecOps MCP server. ${data.toolCount} tool(s) available.`,
      data
    });
  }
});
