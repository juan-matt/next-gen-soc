import { ApiError, apiHandler } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import {
  getAllKeywords,
  rematchAllArticles,
  resetSyncThrottle
} from '@/utils/threat-intel';
import { parseKeywordBody } from '@/utils/threat-intel-input';

export default apiHandler({
  GET: async (_req, res) => {
    const data = await getAllKeywords();
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} keyword(s).`, data });
  },
  POST: async (req, res, session) => {
    const input = await parseKeywordBody(req.body ?? {});
    const exists = await prisma.tiKeywords.findUnique({
      where: { type_value: { type: input.type, value: input.value } }
    });
    if (exists) throw new ApiError(409, 'This keyword already exists.');
    await prisma.tiKeywords.create({
      data: { ...input, customerIds: JSON.stringify(input.customerIds), createdById: session.id }
    });
    await rematchAllArticles();
    resetSyncThrottle();
    res.status(201).json({ isSuccess: true, message: `Keyword "${input.value}" has been added.` });
  }
});
