import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { cleanCustomer, cleanExpiry, cleanScopes, listApiKeys } from '@/utils/api-keys';
import prisma from '@/utils/prisma';
import { newApiKey } from '@/utils/public-api';

export default apiHandler({
  GET: async (_req, res) => {
    const [keys, clients] = await Promise.all([
      listApiKeys(),
      prisma.customers.findMany({ select: { id: true, name: true }, where: { deletedAt: null }, orderBy: { name: 'asc' } })
    ]);
    res.status(200).json({ isSuccess: true, message: `Found ${keys.length} key(s).`, data: { keys, clients } });
  },
  // The key is returned once, here; only its hash is stored.
  POST: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = bodyString(body, 'name', 100);
    if (!name) throw new ApiError(400, 'Give the key a name.');
    const { key, prefix, hash } = newApiKey();
    const row = await prisma.apiKeys.create({
      data: {
        name,
        prefix,
        keyHash: hash,
        scopes: JSON.stringify(cleanScopes(body.scopes)),
        customerId: await cleanCustomer(body.customerId),
        expiresAt: cleanExpiry(body.expiresAt),
        createdById: session.id
      }
    });
    res.status(200).json({
      isSuccess: true,
      message: 'API key created. Copy it now: it is not shown again.',
      data: { id: row.id, key }
    });
  }
});
