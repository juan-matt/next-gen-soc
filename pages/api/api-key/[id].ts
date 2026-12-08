import { ApiError, apiHandler, bodyString, queryId } from '@/utils/api-handler';
import { cleanCustomer, cleanExpiry, cleanScopes } from '@/utils/api-keys';
import prisma from '@/utils/prisma';

const find = async (id: string) => {
  const row = await prisma.apiKeys.findFirst({ select: { id: true }, where: { id, deletedAt: null } });
  if (!row) throw new ApiError(404, 'API key not found.');
  return row;
};

export default apiHandler({
  PUT: async (req, res) => {
    const { id } = await find(queryId(req));
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = body.name !== undefined ? bodyString(body, 'name', 100) : undefined;
    if (name === '') throw new ApiError(400, 'Give the key a name.');
    await prisma.apiKeys.update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(body.scopes !== undefined && { scopes: JSON.stringify(cleanScopes(body.scopes)) }),
        ...(body.customerId !== undefined && { customerId: await cleanCustomer(body.customerId) }),
        ...(body.expiresAt !== undefined && { expiresAt: cleanExpiry(body.expiresAt) }),
        ...(typeof body.isActive === 'boolean' && { isActive: body.isActive })
      }
    });
    res.status(200).json({ isSuccess: true, message: 'API key updated.' });
  },
  // Revoking is final: the key stops working at once.
  DELETE: async (req, res) => {
    const { id } = await find(queryId(req));
    await prisma.apiKeys.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
    res.status(200).json({ isSuccess: true, message: 'API key revoked.' });
  }
});
