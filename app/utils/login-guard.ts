import prisma from '@/utils/prisma';

// Password login lockout: 5 wrong passwords for one username/email, or 20 from
// one IP address, within 15 minutes lock that key for 15 minutes. Unknown
// usernames are counted the same way, so the lock does not reveal which exist.

const WINDOW_MS = 15 * 60_000;
const LOCK_MS = 15 * 60_000;
const LIMITS = { login: 5, ip: 20 };

const keysOf = (identifier: string, ip: string | null): { key: string; limit: number }[] => [
  { key: `login:${identifier.slice(0, 150)}`, limit: LIMITS.login },
  ...(ip ? [{ key: `ip:${ip.slice(0, 150)}`, limit: LIMITS.ip }] : [])
];

// Minutes left on a lock, or 0.
export const loginLockedFor = async (identifier: string, ip: string | null): Promise<number> => {
  const rows = await prisma.authLockouts.findMany({ where: { key: { in: keysOf(identifier, ip).map((k) => k.key) } } });
  const until = Math.max(0, ...rows.map((r) => (r.lockedUntil ? r.lockedUntil.getTime() : 0)));
  return until > Date.now() ? Math.ceil((until - Date.now()) / 60_000) : 0;
};

export const recordLoginFailure = async (identifier: string, ip: string | null): Promise<number> => {
  let lockedFor = 0;
  for (const { key, limit } of keysOf(identifier, ip)) {
    const row = await prisma.authLockouts.findUnique({ where: { key } });
    const recent = row?.lastFailAt && Date.now() - row.lastFailAt.getTime() < WINDOW_MS ? row.failures : 0;
    const failures = recent + 1;
    const lock = failures >= limit;
    await prisma.authLockouts.upsert({
      where: { key },
      create: { key, failures: lock ? 0 : failures, lastFailAt: new Date(), lockedUntil: lock ? new Date(Date.now() + LOCK_MS) : null },
      update: { failures: lock ? 0 : failures, lastFailAt: new Date(), ...(lock ? { lockedUntil: new Date(Date.now() + LOCK_MS) } : {}) }
    });
    if (lock) lockedFor = Math.max(lockedFor, LOCK_MS / 60_000);
  }
  return lockedFor;
};

export const clearLoginFailures = async (identifier: string): Promise<void> => {
  await prisma.authLockouts.deleteMany({ where: { key: `login:${identifier.slice(0, 150)}` } });
};

export const activeLockouts = async () =>
  prisma.authLockouts.findMany({ where: { lockedUntil: { gt: new Date() } }, orderBy: { lockedUntil: 'desc' }, take: 100 });

export const unlock = async (key: string): Promise<void> => {
  await prisma.authLockouts.deleteMany({ where: { key } });
};
