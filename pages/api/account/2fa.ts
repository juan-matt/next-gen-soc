import { ApiError, apiHandler } from '@/utils/api-handler';
import { isDemoMode } from '@/utils/demo';
import { confirmSetup, disableMfa, mfaStatus, regenerateRecoveryCodes, startSetup } from '@/utils/mfa';
import { mfaRequirement } from '@/utils/mfa-policy';

// The signed-in user's own 2FA: status, set up, turn off, new recovery codes.
export default apiHandler({
  GET: async (_req, res, session) => {
    const [status, requirement] = await Promise.all([mfaStatus(session.id!), mfaRequirement(session.id!, true)]);
    res.status(200).json({ isSuccess: true, message: 'OK', data: { ...status, requirement } });
  },
  POST: async (req, res, session) => {
    if (isDemoMode()) throw new ApiError(400, 'Manage 2FA in the main AgenticSOC, not in the demo environment.');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const userId = session.id!;
    switch (body.action) {
      case 'setup': {
        const data = await startSetup(userId);
        res.status(200).json({ isSuccess: true, message: 'Scan the QR code with your authenticator app.', data });
        return;
      }
      case 'confirm': {
        const codes = await confirmSetup(userId, body.code);
        res.status(200).json({
          isSuccess: true,
          message: 'Two-factor authentication is on. Save your recovery codes now.',
          data: { recoveryCodes: codes, status: await mfaStatus(userId) }
        });
        return;
      }
      case 'disable':
        await disableMfa(userId, body.password, body.code);
        res.status(200).json({ isSuccess: true, message: 'Two-factor authentication is off.', data: await mfaStatus(userId) });
        return;
      case 'recovery': {
        const codes = await regenerateRecoveryCodes(userId, body.password, body.code);
        res.status(200).json({
          isSuccess: true,
          message: 'New recovery codes made. The old ones no longer work.',
          data: { recoveryCodes: codes, status: await mfaStatus(userId) }
        });
        return;
      }
      default:
        throw new ApiError(400, 'Unknown action.');
    }
  }
});
