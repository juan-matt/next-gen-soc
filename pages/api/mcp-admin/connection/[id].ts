import { apiHandler, queryId } from '@/utils/api-handler';
import { metaOf } from '@/utils/audit-event';
import { MCP_MANAGE_PERMISSION, revokeGrant, userPermissions } from '@/utils/mcp-server';

// Disconnect an AI app: own connections, or anyone's with mcp-server.manage.
export default apiHandler({
  DELETE: async (req, res, session) => {
    const permissions = (await userPermissions(session.id!)) ?? [];
    await revokeGrant(queryId(req), session.id!, permissions.includes(MCP_MANAGE_PERMISSION), metaOf(req));
    res.status(200).json({ isSuccess: true, message: 'Disconnected. The AI app has to connect again to use AgenticSOC.' });
  }
});
