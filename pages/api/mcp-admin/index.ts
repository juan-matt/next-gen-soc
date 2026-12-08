import { apiHandler } from '@/utils/api-handler';
import { MCP_MANAGE_PERMISSION, mcpOverview, saveMcpSettings, userPermissions } from '@/utils/mcp-server';

// Admin > MCP Server: status, tools, connections and tool calls (mcp-server.view
// sees their own; mcp-server.manage sees everyone's and changes the settings).
export default apiHandler({
  GET: async (_req, res, session) => {
    const permissions = (await userPermissions(session.id!)) ?? [];
    res.status(200).json({ isSuccess: true, message: 'OK', data: await mcpOverview(session.id!, permissions.includes(MCP_MANAGE_PERMISSION)) });
  },
  PUT: async (req, res, session) => {
    const body = (req.body ?? {}) as { enabled?: unknown; disabledTools?: unknown };
    const saved = await saveMcpSettings(
      {
        enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
        disabledTools: Array.isArray(body.disabledTools) ? (body.disabledTools as string[]) : undefined
      },
      session.id!
    );
    res.status(200).json({ isSuccess: true, message: saved.enabled ? 'MCP server settings saved.' : 'MCP server is off.', data: saved });
  }
});
