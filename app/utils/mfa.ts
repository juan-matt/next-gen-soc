import { ApiError } from '@/utils/api-handler';
import { decrypt, encrypt } from '@/utils/encryption';
import { forgetRequirement, mfaRequirement } from '@/utils/mfa-policy';
import prisma from '@/utils/prisma';
import {
  hashRecoveryCode,
  newRecoveryCodes,
  newTotpSecret,
  normaliseRecoveryCode,
  otpauthUri,
  RECOVERY_COUNT,
  verifyTotp
} from '@/utils/totp';
import bcrypt from 'bcrypt';
import { serialize } from 'cookie';
import jwt from 'jsonwebtoken';
import type { NextApiRequest } from 'next';
import QRCode from 'qrcode';
import 'server-only';

// Two-factor authentication: TOTP with recovery codes. Optional per user (no
// enforcement yet); an admin can reset it for a user who lost their device.

export const MFA_COOKIE = 'DEMC_MFA';
const PENDING_SECONDS = 5 * 60; // between the password and the code
const SETUP_MINUTES = 15; // to scan the QR code and confirm
const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

interface IRecovery {
  hash: string;
  usedAt: string | null;
}

const recoveryOf = (value: string | null): IRecovery[] => {
  try {
    const list = JSON.parse(value ?? '[]');
    return Array.isArray(list) ? (list as IRecovery[]) : [];
  } catch {
    return [];
  }
};

export interface IMfaStatus {
  enabled: boolean;
  enabledAt: Date | null;
  recoveryRemaining: number;
  recoveryTotal: number;
  resetAt: Date | null;
}

export const mfaStatus = async (userId: string): Promise<IMfaStatus> => {
  const row = await prisma.userMfa.findUnique({ where: { userId } });
  const codes = recoveryOf(row?.recoveryCodes ?? null);
  return {
    enabled: !!row?.enabledAt && !!row.secret,
    enabledAt: row?.enabledAt ?? null,
    recoveryRemaining: codes.filter((c) => !c.usedAt).length,
    recoveryTotal: codes.length,
    resetAt: row?.resetAt ?? null
  };
};

export const mfaEnabledUserIds = async (): Promise<Map<string, Date>> => {
  const rows = await prisma.userMfa.findMany({
    select: { userId: true, enabledAt: true },
    where: { enabledAt: { not: null }, secret: { not: null } }
  });
  return new Map(rows.map((r) => [r.userId, r.enabledAt!]));
};

const checkPassword = async (userId: string, password: unknown): Promise<void> => {
  const user = await prisma.users.findUnique({ select: { password: true }, where: { id: userId } });
  if (typeof password !== 'string' || !password || !user?.password || !(await bcrypt.compare(password, user.password))) {
    throw new ApiError(400, 'The password is not correct.');
  }
};

// ----- Setup -----

export const startSetup = async (userId: string): Promise<{ secret: string; uri: string; qrSvg: string }> => {
  const status = await mfaStatus(userId);
  if (status.enabled) throw new ApiError(400, 'Two-factor authentication is already on. Turn it off first to set it up again.');
  const user = await prisma.users.findUniqueOrThrow({ select: { email: true, username: true }, where: { id: userId } });
  const secret = newTotpSecret();
  await prisma.userMfa.upsert({
    where: { userId },
    create: { userId, pendingSecret: encrypt(secret), pendingAt: new Date() },
    update: { pendingSecret: encrypt(secret), pendingAt: new Date() }
  });
  const uri = otpauthUri(secret, user.username ?? user.email);
  const qrSvg = await QRCode.toString(uri, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  return { secret, uri, qrSvg };
};

export const confirmSetup = async (userId: string, code: unknown): Promise<string[]> => {
  const row = await prisma.userMfa.findUnique({ where: { userId } });
  if (!row?.pendingSecret || !row.pendingAt) throw new ApiError(400, 'Start the setup first.');
  if (Date.now() - row.pendingAt.getTime() > SETUP_MINUTES * 60_000) {
    throw new ApiError(400, 'The setup expired. Start again to get a new QR code.');
  }
  const secret = decrypt(row.pendingSecret);
  const step = typeof code === 'string' ? verifyTotp(secret, code, null) : null;
  if (step === null) throw new ApiError(400, 'The code is not correct. Check the time on your phone and try the newest code.');
  const codes = newRecoveryCodes();
  await prisma.userMfa.update({
    where: { userId },
    data: {
      secret: encrypt(secret),
      pendingSecret: null,
      pendingAt: null,
      enabledAt: new Date(),
      lastStep: step,
      recoveryCodes: JSON.stringify(codes.map((c) => ({ hash: hashRecoveryCode(c), usedAt: null }))),
      failedCount: 0,
      lockedUntil: null
    }
  });
  forgetRequirement(userId);
  return codes;
};

// ----- Second factor at login -----

export interface IVerifyResult {
  ok: boolean;
  usedRecovery: boolean;
  recoveryRemaining: number;
  message?: string;
}

// A TOTP code (6 digits) or a recovery code. Five wrong tries lock 2FA for 15 minutes.
export const verifySecondFactor = async (userId: string, rawCode: unknown): Promise<IVerifyResult> => {
  const row = await prisma.userMfa.findUnique({ where: { userId } });
  if (!row?.secret || !row.enabledAt) return { ok: true, usedRecovery: false, recoveryRemaining: 0 };
  const codes = recoveryOf(row.recoveryCodes);
  const remaining = (): number => codes.filter((c) => !c.usedAt).length;
  if (row.lockedUntil && row.lockedUntil > new Date()) {
    const minutes = Math.ceil((row.lockedUntil.getTime() - Date.now()) / 60_000);
    return { ok: false, usedRecovery: false, recoveryRemaining: remaining(), message: `too_many_attempts:${minutes}` };
  }
  const code = typeof rawCode === 'string' ? rawCode.trim() : '';

  const step = verifyTotp(decrypt(row.secret), code, row.lastStep);
  if (step !== null) {
    await prisma.userMfa.update({ where: { userId }, data: { lastStep: step, failedCount: 0, lockedUntil: null } });
    return { ok: true, usedRecovery: false, recoveryRemaining: remaining() };
  }

  const normalised = normaliseRecoveryCode(code);
  if (normalised.length === 10) {
    const hash = hashRecoveryCode(normalised);
    const match = codes.find((c) => c.hash === hash && !c.usedAt);
    if (match) {
      match.usedAt = new Date().toISOString();
      await prisma.userMfa.update({
        where: { userId },
        data: { recoveryCodes: JSON.stringify(codes), failedCount: 0, lockedUntil: null }
      });
      return { ok: true, usedRecovery: true, recoveryRemaining: remaining() };
    }
  }

  const failed = row.failedCount + 1;
  const lock = failed >= MAX_FAILURES;
  await prisma.userMfa.update({
    where: { userId },
    data: { failedCount: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null }
  });
  return {
    ok: false,
    usedRecovery: false,
    recoveryRemaining: remaining(),
    message: lock ? `too_many_attempts:${LOCK_MINUTES}` : 'invalid_code'
  };
};

// ----- Turning off, new recovery codes, admin reset -----

const requireCurrentCode = async (userId: string, password: unknown, code: unknown): Promise<void> => {
  await checkPassword(userId, password);
  const result = await verifySecondFactor(userId, code);
  if (!result.ok) {
    throw new ApiError(
      400,
      result.message?.startsWith('too_many_attempts')
        ? `Too many wrong codes. Try again in ${result.message.split(':')[1]} minutes.`
        : 'The 2FA code is not correct.'
    );
  }
};

export const disableMfa = async (userId: string, password: unknown, code: unknown): Promise<void> => {
  if (!(await mfaStatus(userId)).enabled) throw new ApiError(400, 'Two-factor authentication is not on.');
  if ((await mfaRequirement(userId, true)).required) {
    throw new ApiError(400, 'Your organisation requires 2FA, so it cannot be turned off. Use new recovery codes, or ask an admin to reset it if you change phones.');
  }
  await requireCurrentCode(userId, password, code);
  await prisma.userMfa.delete({ where: { userId } });
  forgetRequirement(userId);
};

export const regenerateRecoveryCodes = async (userId: string, password: unknown, code: unknown): Promise<string[]> => {
  if (!(await mfaStatus(userId)).enabled) throw new ApiError(400, 'Two-factor authentication is not on.');
  await requireCurrentCode(userId, password, code);
  const codes = newRecoveryCodes();
  await prisma.userMfa.update({
    where: { userId },
    data: { recoveryCodes: JSON.stringify(codes.map((c) => ({ hash: hashRecoveryCode(c), usedAt: null }))) }
  });
  return codes;
};

// Admin: removes the user's 2FA so they can log in with the password and set it up again.
export const adminResetMfa = async (targetId: string, adminId: string, reason: string): Promise<void> => {
  if (!reason.trim()) throw new ApiError(400, 'Give a reason for the reset (kept for audit).');
  if (targetId === adminId) throw new ApiError(400, 'Use Account > Security to change your own 2FA.');
  const row = await prisma.userMfa.findUnique({ where: { userId: targetId } });
  if (!row?.enabledAt) throw new ApiError(400, 'This user does not have 2FA on.');
  await prisma.userMfa.update({
    where: { userId: targetId },
    data: {
      secret: null,
      pendingSecret: null,
      pendingAt: null,
      enabledAt: null,
      lastStep: null,
      recoveryCodes: null,
      failedCount: 0,
      lockedUntil: null,
      resetById: adminId,
      resetReason: reason.trim().slice(0, 1000),
      resetAt: new Date()
    }
  });
  forgetRequirement(targetId);
};

export { RECOVERY_COUNT };

// ----- The short-lived cookie between the password and the code -----

const secure = process.env.NODE_ENV !== 'development';

export const pendingCookie = (userId: string): string =>
  serialize(MFA_COOKIE, encrypt(jwt.sign({ id: userId, purpose: 'mfa' }, process.env.AUTH_KEY!, { expiresIn: PENDING_SECONDS })), {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    maxAge: PENDING_SECONDS,
    path: '/api/auth'
  });

export const clearPendingCookie = (): string =>
  serialize(MFA_COOKIE, '', { httpOnly: true, secure, sameSite: 'strict', maxAge: 0, path: '/api/auth' });

export const pendingUserId = (req: NextApiRequest): string | null => {
  const raw = req.cookies[MFA_COOKIE];
  if (!raw) return null;
  try {
    const data = jwt.verify(decrypt(raw), process.env.AUTH_KEY!) as { id?: string; purpose?: string };
    return data.purpose === 'mfa' && typeof data.id === 'string' ? data.id : null;
  } catch {
    return null;
  }
};
