import { apiHandler } from '@/utils/api-handler';
import { listSecopsClients } from '@/utils/secops-mcp';

export default apiHandler({
  GET: async (_req, res) => {
    const data = await listSecopsClients();
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} client(s) with SecOps.`, data });
  }
});
