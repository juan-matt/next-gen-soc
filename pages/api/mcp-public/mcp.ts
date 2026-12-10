import { auditEvent, metaOf } from '@/utils/audit-event';
import { isDemoMode } from '@/utils/demo';
import { publicEndpoint } from '@/utils/mcp-http';
import { auditRpc, authenticateBearer, getMcpSettings, handleRpc, sendUnauthorized } from '@/utils/mcp-server';
import type { NextApiRequest } from 'next';

// Refused calls are logged at most once a minute per IP and reason, so a
// scanner cannot flood the audit log.
const lastRefusal = new Map<string, number>();
const auditRefusal = async (req: NextApiRequest, action: string, statusCode: number, reason: string): Promise<void> => {
  const meta = metaOf(req);
  const key = `${meta.ip}|${action}`;
  const now = Date.now();
  if ((lastRefusal.get(key) ?? 0) > now - 60_000) return;
  lastRefusal.set(key, now);
  if (lastRefusal.size > 5000) lastRefusal.clear();
  await auditEvent({ action, meta, path: '/mcp', method: req.method ?? 'POST', statusCode, detail: { reason } });
};

// The MCP endpoint (https://<demc>/mcp): Streamable HTTP, one JSON reply per POST.
export default publicEndpoint(['POST', 'GET', 'DELETE'], async (req, res) => {
  if (isDemoMode() || !(await getMcpSettings()).enabled) {
    await auditRefusal(req, 'mcp.request.server_off', 503, 'The MCP server is turned off.');
    res.status(503).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'The AgenticSOC MCP server is turned off.' } });
    return;
  }
  const caller = await authenticateBearer(req);
  if (!caller) {
    const auth = req.headers.authorization ?? '';
    await auditRefusal(
      req,
      'mcp.request.unauthorized',
      401,
      !auth ? 'No bearer token.' : auth.startsWith('Bearer demc_mcp_at_') ? 'Token unknown, expired or revoked, or the user lost access.' : 'Not an AgenticSOC MCP token.'
    );
    return sendUnauthorized(res);
  }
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
  await auditRpc(caller, req.body, status);
  if (payload === null) res.status(status).end();
  else res.status(status).json(payload);
});
