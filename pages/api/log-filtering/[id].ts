import { ApiError, apiHandler, bodyString, queryId } from '@/utils/api-handler';
import { REJECT_REASONS } from '@/utils/log-health-core';
import prisma from '@/utils/prisma';

// Accept or reject a recommendation. It only records the decision: the
// collector is changed by a person, outside AgenticSOC. A rejection needs a
// reason, and a written one when the reason is "other".
export default apiHandler({
  PATCH: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const status = bodyString(body, 'status', 20);
    if (!['proposed', 'accepted', 'rejected'].includes(status)) throw new ApiError(400, 'Invalid status.');
    const rec = await prisma.logFilterRecs.findFirst({ where: { id: queryId(req) } });
    if (!rec) throw new ApiError(404, 'Recommendation not found.');
    if (status === 'accepted' && rec.label !== 'candidate') throw new ApiError(400, 'Only filtering candidates can be accepted.');
    const note = bodyString(body, 'note', 1000).trim();
    const rejectReason = status === 'rejected' ? bodyString(body, 'rejectReason', 40) : '';
    if (status === 'rejected') {
      if (!REJECT_REASONS[rejectReason]) throw new ApiError(400, 'Choose why it is rejected.');
      if (rejectReason === 'other' && note.length < 5) throw new ApiError(400, 'Write why it is rejected.');
    }
    await prisma.logFilterRecs.update({
      where: { id: rec.id },
      data: {
        status,
        note: status === 'proposed' ? null : note || null,
        rejectReason: rejectReason || null,
        decidedById: status === 'proposed' ? null : session.id,
        decidedAt: status === 'proposed' ? null : new Date()
      }
    });
    res.status(200).json({ isSuccess: true, message: status === 'accepted' ? 'Marked as accepted.' : status === 'rejected' ? 'Marked as rejected.' : 'Back to proposed.' });
  }
});
