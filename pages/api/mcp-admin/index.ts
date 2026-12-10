import { apiHandler } from '@/utils/api-handler';
import { auditEvent, metaOf } from '@/utils/audit-event';
import { getMcpSettings, MCP_MANAGE_PERMISSION, mcpOverview, saveMcpSettings, userPermissions } from '@/utils/mcp-server';

// Admin > MCP Server: status, tools, connections and tool calls (mcp-server.view
// sees their own; mcp-server.manage sees everyone's and changes the settings).
export default apiHandler({
  GET: async (_req, res, session) => {
    const permissions = (await userPermissions(session.id!)) ?? [];
    res.status(200).json({ isSuccess: true, message: 'OK', data: await mcpOverview(session.id!, permissions.includes(MCP_MANAGE_PERMISSION)) });
  },
  PUT: async (req, res, session) => {
    const body = (req.body ?? {}) as { enabled?: unknown; disabledTools?: unknown };
    const before = await getMcpSettings();
    const saved = await saveMcpSettings(
      {
        enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
        disabledTools: Array.isArray(body.disabledTools) ? (body.disabledTools as string[]) : undefined
      },
      session.id!
    );
    // Who turned the MCP server on / off and which tools they switched off or on.
    const toolsOff = saved.disabledTools.filter((t) => !before.disabledTools.includes(t));
    const toolsOn = before.disabledTools.filter((t) => !saved.disabledTools.includes(t));
    if (before.enabled !== saved.enabled || toolsOff.length || toolsOn.length) {
      await auditEvent({
        action: before.enabled !== saved.enabled ? (saved.enabled ? 'mcp.server.enabled' : 'mcp.server.disabled') : 'mcp.settings.changed',
        userId: session.id,
        meta: metaOf(req),
        path: '/api/mcp-admin',
        method: 'PUT',
        statusCode: 200,
        detail: { enabled: { from: before.enabled, to: saved.enabled }, toolsSwitchedOff: toolsOff, toolsSwitchedOn: toolsOn }
      });
    }
    res.status(200).json({ isSuccess: true, message: saved.enabled ? 'MCP server settings saved.' : 'MCP server is off.', data: saved });
  }
});
