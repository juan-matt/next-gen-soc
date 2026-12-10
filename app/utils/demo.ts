import { dbSsl } from '@/utils/db-tls';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../../prisma/client/client';
import prisma from '@/utils/prisma';

// Demo environment (Other > Demo Environment). A second AgenticSOC container runs the
// same code on its own database (demc_demo) filled with sample data; Traefik
// sends a browser to it while the DEMC_WORKSPACE=demo cookie is set. Only
// users with demo.view in the main AgenticSOC may use it, and their account is
// copied into the demo database when they enter.

export const DEMO_COOKIE = 'DEMC_WORKSPACE';
export const DEMO_PERMISSION = 'demo.view';
export const DEMO_HOURS = 12;

// True in the demo container.
export const isDemoMode = (): boolean => process.env.DEMO_MODE === 'true';

const clients = new Map<string, PrismaClient>();
const clientFor = (database: string): PrismaClient => {
  let client = clients.get(database);
  if (!client) {
    client = new PrismaClient({
      adapter: new PrismaMariaDb({
        ssl: dbSsl(),
        host: process.env.DATABASE_HOST!,
        port: parseInt(process.env.DATABASE_PORT!),
        user: process.env.DATABASE_USER!,
        password: process.env.DATABASE_PASSWORD!,
        database,
        connectionLimit: 3
      })
    });
    clients.set(database, client);
  }
  return client;
};

// The main AgenticSOC database, seen from either container.
const mainDb = (): PrismaClient => (isDemoMode() ? clientFor(process.env.MAIN_DATABASE_NAME || 'demc') : prisma);
const demoDb = (): PrismaClient => clientFor(process.env.DEMO_DATABASE_NAME || 'demc_demo');

// Whether the user may use the demo: decided by the main AgenticSOC, so removing
// demo.view there locks the user out of the demo within a minute.
const accessCache = new Map<string, { at: number; ok: boolean }>();
export const hasDemoAccess = async (userId: string): Promise<boolean> => {
  const cached = accessCache.get(userId);
  if (cached && Date.now() - cached.at < 60_000) return cached.ok;
  const row = await mainDb().userPermissions.findFirst({
    select: { id: true },
    where: {
      userId,
      deletedAt: null,
      permission: { name: DEMO_PERMISSION, deletedAt: null },
      user: { deletedAt: null, isActive: true }
    }
  });
  accessCache.set(userId, { at: Date.now(), ok: !!row });
  return !!row;
};

// Copy the user into the demo database with every permission there.
export const syncUserToDemo = async (userId: string): Promise<void> => {
  const user = await prisma.users.findUnique({ where: { id: userId } });
  if (!user) throw new Error('User not found.');
  const demo = demoDb();
  // An older copy of another account may hold the same email or username.
  await demo.users.updateMany({
    where: { id: { not: user.id }, OR: [{ email: user.email }, ...(user.username ? [{ username: user.username }] : [])] },
    data: { email: `moved-${user.id}@demo.invalid`, username: null, deletedAt: new Date(), isActive: false }
  });
  const { id, ...fields } = user;
  await demo.users.upsert({ where: { id }, create: user, update: fields });
  const permissions = await demo.permissions.findMany({ select: { id: true }, where: { deletedAt: null } });
  for (const permission of permissions) {
    await demo.userPermissions.upsert({
      where: { userId_permissionId: { userId: id, permissionId: permission.id } },
      update: { deletedAt: null },
      create: { userId: id, permissionId: permission.id }
    });
  }
};

export const demoCookie = (on: boolean): string =>
  on
    ? `${DEMO_COOKIE}=demo; Path=/; Max-Age=${DEMO_HOURS * 3600}; SameSite=Lax; Secure`
    : `${DEMO_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax; Secure`;
