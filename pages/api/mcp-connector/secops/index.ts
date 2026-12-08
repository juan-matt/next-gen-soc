import { apiHandler } from '@/utils/api-handler';
import { createConnection, listConnections } from '@/utils/secops-connections';

// Google SecOps MCP connections, one per customer.
export default apiHandler({
  GET: async (_req, res) => {
    const data = await listConnections();
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} connection(s).`, data });
  },
  POST: async (req, res, session) => {
    const id = await createConnection((req.body ?? {}) as Record<string, unknown>, session.id);
    res.status(201).json({ isSuccess: true, message: 'SecOps MCP connection added.', data: { id } });
  }
});
