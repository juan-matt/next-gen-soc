import { apiHandler, queryId } from '@/utils/api-handler';
import { adminResetMfa } from '@/utils/mfa';

// Admin (user-permission.manage): remove a user's 2FA, e.g. after a lost phone.
export default apiHandler({
  POST: async (req, res, session) => {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
    await adminResetMfa(queryId(req), session.id!, reason);
    res.status(200).json({
      isSuccess: true,
      message: '2FA was reset. The user logs in with the password and can set up 2FA again.'
    });
  }
});
