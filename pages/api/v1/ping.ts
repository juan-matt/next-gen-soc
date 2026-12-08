import prisma from '@/utils/prisma';
import { ok, publicApi } from '@/utils/public-api';

export default publicApi({
  GET: {
    scope: null,
    handler: async (_req, res, key) => {
      const client = key.customerId
        ? await prisma.customers.findUnique({ select: { id: true, code: true, name: true }, where: { id: key.customerId } })
        : null;
      ok(res, { key: key.name, scopes: key.scopes, client, time: new Date().toISOString() }, 'The API key works.');
    }
  }
});
