import { apiHandler } from '@/utils/api-handler';
import { getClients } from '@/utils/threat-intel';

// Client names, platforms and log types for pickers and filters.
export default apiHandler({
  GET: async (_req, res) => {
    const data = (await getClients()).map((client) => ({
      id: client.id,
      code: client.code,
      name: client.name,
      platforms: client.platforms,
      logTypeCount: client.logTypes.length
    }));
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} client(s).`, data });
  }
});
