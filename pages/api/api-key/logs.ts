import { apiHandler } from '@/utils/api-handler';
import prisma from '@/utils/prisma';

// The latest AgenticSOC API requests (kept 30 days).
export default apiHandler({
  GET: async (req, res) => {
    const keyId = typeof req.query.keyId === 'string' && req.query.keyId ? req.query.keyId : null;
    const [rows, keys] = await Promise.all([
      prisma.apiRequestLogs.findMany({
        where: keyId ? { apiKeyId: keyId } : {},
        orderBy: { createdAt: 'desc' },
        take: 300
      }),
      prisma.apiKeys.findMany({ select: { id: true, name: true, prefix: true } })
    ]);
    const keyName = new Map(keys.map((k) => [k.id, `${k.name} (${k.prefix}…)`]));
    const data = rows.map((r) => ({
      id: r.id,
      key: r.apiKeyId ? keyName.get(r.apiKeyId) ?? null : null,
      method: r.method,
      path: r.path,
      statusCode: r.statusCode,
      ms: r.ms,
      ipAddress: r.ipAddress,
      message: r.message,
      createdAt: r.createdAt.toISOString()
    }));
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} request(s).`, data });
  }
});
