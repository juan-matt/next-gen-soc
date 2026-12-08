import { isDemoMode } from '@/utils/demo';
import prisma from '@/utils/prisma';

// Organisation 2FA policy (Admin > Security). Used by the middleware too, so no
// server-only imports here.
//   off       2FA is optional
//   admins    required for users with any *.manage permission
//   everyone  required for every user
// A user who must have 2FA gets `graceDays` from when the policy was set (or
// from when the account was created, if later); after that AgenticSOC only lets them
// open Account > Security until they set it up.

export type MfaPolicy = 'off' | 'admins' | 'everyone';
export const MFA_POLICIES: MfaPolicy[] = ['off', 'admins', 'everyone'];
const SETTINGS_ID = 'security';

export interface ISecurityPolicy {
  mfaPolicy: MfaPolicy;
  graceDays: number;
  policySetAt: string | null;
}

let policyCache: { at: number; value: ISecurityPolicy } | null = null;

export const getSecurityPolicy = async (): Promise<ISecurityPolicy> => {
  if (policyCache && Date.now() - policyCache.at < 15_000) return policyCache.value;
  const row = await prisma.integrationSettings.findUnique({ where: { id: SETTINGS_ID } });
  let stored: Partial<ISecurityPolicy> = {};
  try {
    stored = row ? (JSON.parse(row.config) as Partial<ISecurityPolicy>) : {};
  } catch {
    stored = {};
  }
  const value: ISecurityPolicy = {
    mfaPolicy: MFA_POLICIES.includes(stored.mfaPolicy as MfaPolicy) ? (stored.mfaPolicy as MfaPolicy) : 'off',
    graceDays: Number.isFinite(stored.graceDays) ? Math.min(Math.max(Math.round(stored.graceDays!), 0), 30) : 7,
    policySetAt: typeof stored.policySetAt === 'string' ? stored.policySetAt : null
  };
  policyCache = { at: Date.now(), value };
  return value;
};

export const saveSecurityPolicy = async (
  input: { mfaPolicy?: unknown; graceDays?: unknown },
  userId: string
): Promise<ISecurityPolicy> => {
  const current = await getSecurityPolicy();
  const mfaPolicy = MFA_POLICIES.includes(input.mfaPolicy as MfaPolicy) ? (input.mfaPolicy as MfaPolicy) : current.mfaPolicy;
  const graceDays = Number.isFinite(Number(input.graceDays))
    ? Math.min(Math.max(Math.round(Number(input.graceDays)), 0), 30)
    : current.graceDays;
  const next: ISecurityPolicy = {
    mfaPolicy,
    graceDays,
    // A new scope starts a new grace period.
    policySetAt: mfaPolicy !== current.mfaPolicy ? new Date().toISOString() : current.policySetAt
  };
  const data = { config: JSON.stringify(next), updatedById: userId };
  await prisma.integrationSettings.upsert({ where: { id: SETTINGS_ID }, create: { id: SETTINGS_ID, ...data }, update: data });
  policyCache = null;
  requirementCache.clear();
  return next;
};

export const isAdminPermissions = (permissions: string[]): boolean => permissions.some((p) => p.endsWith('.manage'));

export interface IMfaRequirement {
  policy: MfaPolicy;
  required: boolean; // this user must have 2FA
  enabled: boolean;
  deadline: string | null; // when the grace period ends (only if required and not enabled)
  overdue: boolean; // required, not enabled, grace period over
}

const requirementCache = new Map<string, { at: number; value: IMfaRequirement }>();

export const mfaRequirement = async (userId: string, fresh = false): Promise<IMfaRequirement> => {
  const policy = await getSecurityPolicy();
  const none: IMfaRequirement = { policy: policy.mfaPolicy, required: false, enabled: false, deadline: null, overdue: false };
  if (isDemoMode()) return none; // demo users are copies; the main AgenticSOC enforces at login
  const hit = requirementCache.get(userId);
  if (!fresh && hit && Date.now() - hit.at < 10_000) return hit.value;

  const [user, mfa] = await Promise.all([
    prisma.users.findUnique({
      select: {
        createdAt: true,
        userPermissions: { select: { permission: { select: { name: true } } }, where: { deletedAt: null } }
      },
      where: { id: userId }
    }),
    prisma.userMfa.findUnique({ select: { enabledAt: true, secret: true }, where: { userId } })
  ]);
  const enabled = !!mfa?.enabledAt && !!mfa.secret;
  let value: IMfaRequirement = { ...none, enabled };
  if (user && policy.mfaPolicy !== 'off') {
    const required =
      policy.mfaPolicy === 'everyone' || isAdminPermissions(user.userPermissions.map((p) => p.permission.name));
    if (required && !enabled) {
      const from = Math.max(policy.policySetAt ? Date.parse(policy.policySetAt) : Date.now(), user.createdAt.getTime());
      const deadline = new Date(from + policy.graceDays * 86_400_000);
      value = { ...value, required, deadline: deadline.toISOString(), overdue: Date.now() >= deadline.getTime() };
    } else value = { ...value, required };
  }
  if (!value.overdue) requirementCache.set(userId, { at: Date.now(), value });
  else requirementCache.delete(userId);
  return value;
};

export const forgetRequirement = (userId: string): void => {
  requirementCache.delete(userId);
};

// What an overdue user may still reach: the 2FA setup and the page shell.
export const MFA_SETUP_PAGE = '/demc/account/security';
export const MFA_ALLOWED_API = ['/api/account/2fa', '/api/menu', '/api/server-time', '/api/weather'];
