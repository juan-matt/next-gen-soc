import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { rematchAllArticles, resetSyncThrottle } from '@/utils/threat-intel';
import { parseKeywordBody } from '@/utils/threat-intel-input';

export default apiHandler({
  PUT: async (req, res) => {
    const id = queryId(req);
    const input = await parseKeywordBody(req.body ?? {});
    const clash = await prisma.tiKeywords.findFirst({
      where: { type: input.type, value: input.value, NOT: { id } }
    });
    if (clash) throw new ApiError(409, 'This keyword already exists.');
    await prisma.tiKeywords.update({
      where: { id },
      data: { ...input, customerIds: JSON.stringify(input.customerIds) }
    });
    await rematchAllArticles();
    resetSyncThrottle();
    res.status(200).json({ isSuccess: true, message: `Keyword "${input.value}" has been updated.` });
  },
  DELETE: async (req, res) => {
    const keyword = await prisma.tiKeywords.delete({ where: { id: queryId(req) } });
    await rematchAllArticles();
    res.status(200).json({ isSuccess: true, message: `Keyword "${keyword.value}" has been deleted.` });
  }
});
