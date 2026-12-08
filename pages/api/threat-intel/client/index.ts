import { apiHandler } from '@/utils/api-handler';
import { getClientOverview } from '@/utils/threat-intel';

export default apiHandler({
  GET: async (_req, res) => {
    const data = await getClientOverview();
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} client(s).`, data });
  }
});
