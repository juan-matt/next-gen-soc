import { isDemoMode } from '@/utils/demo';
import { publicEndpoint } from '@/utils/mcp-http';
import { authenticateBearer, getMcpSettings, handleRpc, sendUnauthorized } from '@/utils/mcp-server';

// The MCP endpoint (https://<demc>/mcp): Streamable HTTP, one JSON reply per POST.
export default publicEndpoint(['POST', 'GET', 'DELETE'], async (req, res) => {
  if (isDemoMode() || !(await getMcpSettings()).enabled) {
    res.status(503).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'The AgenticSOC MCP server is turned off.' } });
    return;
  }
  const caller = await authenticateBearer(req);
  if (!caller) return sendUnauthorized(res);
  if (req.method === 'GET') {
    // No server-initiated stream: this server only answers requests.
    res.setHeader('Allow', 'POST');
    res.status(405).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Use POST.' } });
    return;
  }
  if (req.method === 'DELETE') {
    res.status(200).end(); // stateless: nothing to close
    return;
  }
  const { status, payload } = await handleRpc(caller, req.body);
  if (payload === null) res.status(status).end();
  else res.status(status).json(payload);
});
