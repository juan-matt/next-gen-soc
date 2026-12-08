import { apiHandler, queryId } from '@/utils/api-handler';
import prisma from '@/utils/prisma';

export default apiHandler({
  DELETE: async (req, res) => {
    const ioc = await prisma.tiIocs.delete({ where: { id: queryId(req) } });
    res.status(200).json({ isSuccess: true, message: `IOC ${ioc.value} has been removed.` });
  }
});
