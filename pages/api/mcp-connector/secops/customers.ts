import { apiHandler } from '@/utils/api-handler';
import { listConnectionCustomers } from '@/utils/secops-connections';

export default apiHandler({
  GET: async (_req, res) => {
    const data = await listConnectionCustomers();
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} customer(s).`, data });
  }
});
