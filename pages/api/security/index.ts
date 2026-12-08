import { ApiError, apiHandler } from '@/utils/api-handler';
import { isDemoMode } from '@/utils/demo';
import { activeLockouts, unlock } from '@/utils/login-guard';
import { getSecurityPolicy, isAdminPermissions, saveSecurityPolicy } from '@/utils/mfa-policy';
import prisma from '@/utils/prisma';

// Admin > Security (security.manage): 2FA policy, who has 2FA, locked logins.
const overview = async () => {
  const policy = await getSecurityPolicy();
  const [users, mfa, lockouts] = await Promise.all([
    prisma.users.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        username: true,
        createdAt: true,
        lastLoginAt: true,
        userPermissions: { select: { permission: { select: { name: true } } }, where: { deletedAt: null } }
      },
      where: { deletedAt: null, isActive: true },
      orderBy: { name: 'asc' }
    }),
    prisma.userMfa.findMany({ select: { userId: true, enabledAt: true, secret: true } }),
    activeLockouts()
  ]);
  const on = new Map(mfa.filter((m) => m.enabledAt && m.secret).map((m) => [m.userId, m.enabledAt!]));
  const setAt = policy.policySetAt ? Date.parse(policy.policySetAt) : Date.now();
  const rows = users.map((u) => {
    const admin = isAdminPermissions(u.userPermissions.map((p) => p.permission.name));
    const required = policy.mfaPolicy === 'everyone' || (policy.mfaPolicy === 'admins' && admin);
    const enabledAt = on.get(u.id) ?? null;
    const deadline = required && !enabledAt ? new Date(Math.max(setAt, u.createdAt.getTime()) + policy.graceDays * 86_400_000) : null;
    return {
      id: u.id,
      name: u.name ?? u.email,
      email: u.email,
      username: u.username,
      admin,
      required,
      enabledAt,
      deadline,
      overdue: !!deadline && deadline.getTime() <= Date.now(),
      lastLoginAt: u.lastLoginAt
    };
  });
  return {
    policy,
    demo: isDemoMode(),
    summary: {
      users: rows.length,
      withMfa: rows.filter((r) => r.enabledAt).length,
      admins: rows.filter((r) => r.admin).length,
      adminsWithMfa: rows.filter((r) => r.admin && r.enabledAt).length,
      missing: rows.filter((r) => r.required && !r.enabledAt).length,
      overdue: rows.filter((r) => r.overdue).length
    },
    users: rows,
    lockouts: lockouts.map((l) => ({ key: l.key, lockedUntil: l.lockedUntil, lastFailAt: l.lastFailAt }))
  };
};

export default apiHandler({
  GET: async (_req, res) => {
    res.status(200).json({ isSuccess: true, message: 'OK', data: await overview() });
  },
  PUT: async (req, res, session) => {
    if (isDemoMode()) throw new ApiError(400, 'Change the security policy in the main AgenticSOC.');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const policy = await saveSecurityPolicy({ mfaPolicy: body.mfaPolicy, graceDays: body.graceDays }, session.id!);
    res.status(200).json({
      isSuccess: true,
      message:
        policy.mfaPolicy === 'off'
          ? '2FA is optional.'
          : `2FA is now required for ${policy.mfaPolicy === 'everyone' ? 'everyone' : 'admins'}, with ${policy.graceDays} day(s) to set it up.`,
      data: await overview()
    });
  },
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.action !== 'unlock' || typeof body.key !== 'string') throw new ApiError(400, 'Unknown action.');
    await unlock(body.key);
    res.status(200).json({ isSuccess: true, message: 'Unlocked.', data: await overview() });
  }
});
