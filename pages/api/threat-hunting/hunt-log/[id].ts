import { apiHandler, queryId } from '@/utils/api-handler';
import prisma from '@/utils/prisma';

export default apiHandler({
  DELETE: async (req, res) => {
    await prisma.tiHuntLogs.delete({ where: { id: queryId(req) } });
    res.status(200).json({ isSuccess: true, message: 'Hunt log entry deleted.' });
  }
});
