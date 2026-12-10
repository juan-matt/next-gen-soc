import { apiHandler } from '@/utils/api-handler';
import { metaOf } from '@/utils/audit-event';
import { decideRequest, describeRequest } from '@/utils/mcp-server';

// Consent page: what is asking (GET), and the user's answer (POST).
export default apiHandler({
  GET: async (req, res, session) => {
    res.status(200).json({ isSuccess: true, message: 'OK', data: await describeRequest(req.query.request, session.id!) });
  },
  POST: async (req, res, session) => {
    const body = (req.body ?? {}) as { request?: unknown; approve?: unknown };
    const redirect = await decideRequest(body.request, session.id!, body.approve === true, metaOf(req));
    res.status(200).json({ isSuccess: true, message: body.approve === true ? 'Connected. Returning to the AI app...' : 'Declined.', data: { redirect } });
  }
});
