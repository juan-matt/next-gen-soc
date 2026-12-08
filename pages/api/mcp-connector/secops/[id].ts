import { apiHandler, queryId } from '@/utils/api-handler';
import { deleteConnection, updateConnection } from '@/utils/secops-connections';

export default apiHandler({
  PUT: async (req, res, session) => {
    await updateConnection(queryId(req), (req.body ?? {}) as Record<string, unknown>, session.id);
    res.status(200).json({ isSuccess: true, message: 'SecOps MCP connection updated.' });
  },
  DELETE: async (req, res) => {
    await deleteConnection(queryId(req));
    res.status(200).json({ isSuccess: true, message: 'SecOps MCP connection deleted.' });
  }
});
