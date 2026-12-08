import { ApiError, apiHandler } from '@/utils/api-handler';
import prisma from '@/utils/prisma';

// One saved check with its full result. DELETE: only the user who ran it.
export default apiHandler({
  GET: async (req, res) => {
    const row = await prisma.tiIocChecks.findUnique({ where: { id: String(req.query.id) } });
    if (!row) throw new ApiError(404, 'Check not found.');
    res.status(200).json({ isSuccess: true, message: 'OK', data: { id: row.id, result: JSON.parse(row.result) } });
  },
  DELETE: async (req, res, session) => {
    const row = await prisma.tiIocChecks.findUnique({ where: { id: String(req.query.id) }, select: { id: true, createdById: true } });
    if (!row) throw new ApiError(404, 'Check not found.');
    if (row.createdById && row.createdById !== session.id) throw new ApiError(403, 'Only the user who ran the check can delete it.');
    await prisma.tiIocChecks.delete({ where: { id: row.id } });
    res.status(200).json({ isSuccess: true, message: 'Check deleted.' });
  }
});
