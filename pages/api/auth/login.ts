import { ETemplateError } from '@/enums/template-error-enum';
import { clearLoginFailures, loginLockedFor, recordLoginFailure } from '@/utils/login-guard';
import { completeLogin } from '@/utils/login-session';
import { clearPendingCookie, mfaStatus, pendingCookie } from '@/utils/mfa';
import prisma from '@/utils/prisma';
import bcrypt from 'bcrypt';
import type { NextApiRequest, NextApiResponse } from 'next';

// Username + password login, then the 2FA code when the user has 2FA on
// (pages/api/auth/2fa.ts).
// The Microsoft Entra SSO flow (demc-express/controllers/auth.ts) is kept in
// the codebase but disabled; see demc-express/main.ts.

// Pre-computed hash used when the user does not exist, so the response time
// does not reveal whether a username is registered.
const DUMMY_HASH = bcrypt.hashSync('demc-dummy-password', 10);

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    const { username, password } = (req.body ?? {}) as {
      username?: unknown;
      password?: unknown;
    };
    if (
      typeof username !== 'string' ||
      typeof password !== 'string' ||
      !username.trim() ||
      !password
    ) {
      return res
        .status(400)
        .json({ isSuccess: false, message: 'invalid_credentials' });
    }

    const identifier = username.trim().toLowerCase();
    const forwarded = req.headers['cf-connecting-ip'] ?? req.headers['x-forwarded-for'];
    const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0].trim() ?? req.socket?.remoteAddress ?? null;
    const lockedFor = await loginLockedFor(identifier, ip);
    if (lockedFor) {
      return res.status(429).json({ isSuccess: false, message: `too_many_attempts:${lockedFor}` });
    }
    const user = await prisma.users.findFirst({
      select: {
        id: true,
        email: true,
        name: true,
        password: true,
        isActive: true
      },
      where: {
        OR: [{ username: identifier }, { email: identifier }],
        deletedAt: null
      }
    });

    const isValid = await bcrypt.compare(
      password,
      user?.password ?? DUMMY_HASH
    );
    if (!user || !user.password || !isValid) {
      const lockNow = await recordLoginFailure(identifier, ip);
      return lockNow
        ? res.status(429).json({ isSuccess: false, message: `too_many_attempts:${lockNow}` })
        : res.status(401).json({ isSuccess: false, message: 'invalid_credentials' });
    }
    await clearLoginFailures(identifier);

    if (!user.isActive) {
      return res
        .status(403)
        .json({ isSuccess: false, message: 'account_inactive' });
    }

    // 2FA on: no session yet, only a 5-minute cookie for the code step.
    if ((await mfaStatus(user.id)).enabled) {
      res.setHeader('Set-Cookie', pendingCookie(user.id));
      return res.status(200).json({
        isSuccess: true,
        message: 'mfa_required',
        data: { mfaRequired: true }
      });
    }

    await completeLogin(res, user, [clearPendingCookie()]);

    return res
      .status(200)
      .json({ isSuccess: true, message: 'Logged in successfully.' });
  } catch (error) {
    return res.status(500).json({
      isSuccess: false,
      message:
        error instanceof Error
          ? error.message.replace(/ \(value\)$/, '')
          : ETemplateError.err500other
    });
  }
}
