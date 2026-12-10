import { apiHandler, bodyString } from '@/utils/api-handler';
import { parseVia } from '@/utils/secops-mcp';
import { listClientCases } from '@/utils/soar-api';

// Cases of one client: SOAR API (GET) when the client is mapped in Manage >
// SOAR Connections, else the SecOps MCP connection. The Chronicle API has no
// case reads, so "API" works here only through the SOAR API.
export default apiHandler({
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const { via, cases } = await listClientCases(
      bodyString(body, 'customerId', 25),
      Math.min(Math.max(Number(body.pageSize) || 100, 1), 200),
      undefined,
      parseVia(body.via)
    );
    res.status(200).json({ isSuccess: true, message: `Found ${cases.length} case(s) through ${via === 'soar' ? 'the SOAR API' : 'the SecOps MCP connection'}.`, data: cases, via });
  }
});
