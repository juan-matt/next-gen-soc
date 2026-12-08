import { ApiError } from '@/utils/api-handler';
import { API_SCOPE_NAMES, ApiScope } from '@/utils/api-scopes';
import prisma from '@/utils/prisma';
import 'server-only';

export const cleanScopes = (value: unknown): ApiScope[] => {
  const list = Array.isArray(value) ? value.filter((s): s is ApiScope => API_SCOPE_NAMES.includes(s as ApiScope)) : [];
  if (!list.length) throw new ApiError(400, 'Choose at least one scope.');
  return [...new Set(list)];
};

export const cleanExpiry = (value: unknown): Date | null => {
  if (value === null || value === undefined || value === '') return null;
  const date = new Date(String(value));
  if (isNaN(date.getTime())) throw new ApiError(400, 'The expiry date is not valid.');
  if (date < new Date()) throw new ApiError(400, 'The expiry date must be in the future.');
  return date;
};

export const cleanCustomer = async (value: unknown): Promise<string | null> => {
  if (value === null || value === undefined || value === '') return null;
  const customer = await prisma.customers.findFirst({ select: { id: true }, where: { id: String(value), deletedAt: null } });
  if (!customer) throw new ApiError(400, 'Client not found.');
  return customer.id;
};

export const listApiKeys = async () => {
  const [keys, customers, users] = await Promise.all([
    prisma.apiKeys.findMany({ where: { deletedAt: null }, orderBy: { createdAt: 'desc' } }),
    prisma.customers.findMany({ select: { id: true, name: true } }),
    prisma.users.findMany({ select: { id: true, name: true } })
  ]);
  const customerName = new Map(customers.map((c) => [c.id, c.name]));
  const userName = new Map(users.map((u) => [u.id, u.name]));
  return keys.map((k) => ({
    id: k.id,
    name: k.name,
    prefix: k.prefix,
    scopes: JSON.parse(k.scopes) as ApiScope[],
    customerId: k.customerId,
    client: k.customerId ? customerName.get(k.customerId) ?? null : null,
    expiresAt: k.expiresAt?.toISOString() ?? null,
    isActive: k.isActive,
    expired: !!k.expiresAt && k.expiresAt < new Date(),
    lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
    lastUsedIp: k.lastUsedIp,
    useCount: k.useCount,
    createdBy: k.createdById ? userName.get(k.createdById) ?? null : null,
    createdAt: k.createdAt.toISOString()
  }));
};
