import { apiHandler, queryId } from '@/utils/api-handler';
import { testSecopsApi } from '@/utils/secops-api';
import { getSecopsTargetVia, parseVia, testSecops } from '@/utils/secops-mcp';

// Tests the chosen access: the MCP server (lists its tools) or the Chronicle
// API (one GET of the rule list).
export default apiHandler({
  POST: async (req, res) => {
    const customerId = queryId(req);
    const target = await getSecopsTargetVia(customerId, parseVia((req.body as Record<string, unknown> | undefined)?.via));
    if (target.via === 'api') {
      const data = await testSecopsApi(target);
      res.status(200).json({ isSuccess: true, message: 'Connected to the Chronicle API (read-only, GET).', data });
      return;
    }
    const data = { ...(await testSecops(customerId)), via: 'mcp' as const };
    res.status(200).json({
      isSuccess: true,
      message: `Connected to the SecOps MCP server. ${data.toolCount} tool(s) available.`,
      data
    });
  }
});
