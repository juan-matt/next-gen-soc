import { completeLogin } from '@/utils/login-session';
import { clearPendingCookie, pendingUserId, verifySecondFactor } from '@/utils/mfa';
import prisma from '@/utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';

// Second login step: the 6-digit code from the authenticator app, or a
// recovery code. Needs the short-lived cookie set by /api/auth/login.
export default async function handler(req: NextApiRequest, res: NextApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ isSuccess: false, message: 'Method not allowed.' });
    return;
  }
  try {
    const userId = pendingUserId(req);
    if (!userId) {
      res.status(401).json({ isSuccess: false, message: 'mfa_expired' });
      return;
    }
    const user = await prisma.users.findFirst({
      select: { id: true, name: true, email: true, isActive: true },
      where: { id: userId, deletedAt: null }
    });
    if (!user || !user.isActive) {
      res.setHeader('Set-Cookie', clearPendingCookie());
      res.status(403).json({ isSuccess: false, message: 'account_inactive' });
      return;
    }
    const code = (req.body as Record<string, unknown> | undefined)?.code;
    const result = await verifySecondFactor(user.id, code);
    if (!result.ok) {
      res.status(401).json({ isSuccess: false, message: result.message ?? 'invalid_code' });
      return;
    }
    await completeLogin(res, user, [clearPendingCookie()]);
    res.status(200).json({
      isSuccess: true,
      message: 'Logged in successfully.',
      data: { usedRecovery: result.usedRecovery, recoveryRemaining: result.recoveryRemaining }
    });
  } catch (error) {
    res.status(500).json({ isSuccess: false, message: error instanceof Error ? error.message : 'Login failed.' });
  }
}
