import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { encrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import { READ_ONLY_MESSAGE, soarBaseUrl, SoarError } from '@/utils/soar-api';

const parseJson = <T>(text: string | null, fallback: T): T => {
  try {
    return text ? (JSON.parse(text) as T) : fallback;
  } catch {
    return fallback;
  }
};

const checkUrl = (url: string): string => {
  try {
    soarBaseUrl(url);
    return url.trim();
  } catch (error) {
    throw new ApiError(400, error instanceof SoarError ? error.message : 'Invalid SOAR URL.');
  }
};

// SOAR instances (AppKey never returned) and the client -> Environment mapping.
export default apiHandler({
  GET: async (_req, res) => {
    const [instances, mappings, customers] = await Promise.all([
      prisma.soarInstances.findMany({ orderBy: { name: 'asc' } }),
      prisma.soarClients.findMany(),
      prisma.customers.findMany({ select: { id: true, code: true, name: true }, where: { deletedAt: null }, orderBy: { name: 'asc' } })
    ]);
    res.status(200).json({
      isSuccess: true,
      message: `Found ${instances.length} SOAR instance(s).`,
      data: {
        readOnly: READ_ONLY_MESSAGE,
        instances: instances.map((i) => ({
          id: i.id,
          name: i.name,
          url: i.url,
          baseUrl: (() => {
            try {
              return soarBaseUrl(i.url);
            } catch {
              return i.url;
            }
          })(),
          hasKey: !!i.appKey,
          isActive: i.isActive,
          lastTestedAt: i.lastTestedAt,
          lastTestSuccess: i.lastTestSuccess,
          lastTestMessage: i.lastTestMessage,
          capabilities: parseJson<{ environments?: string[]; fullDetails?: boolean | null } | null>(i.capabilities, null),
          clients: mappings.filter((m) => m.instanceId === i.id).length
        })),
        clients: customers.map((c) => {
          const m = mappings.find((row) => row.customerId === c.id);
          return {
            ...c,
            mapping: m
              ? { instanceId: m.instanceId, environments: parseJson<string[]>(m.environments, []), isActive: m.isActive, updatedAt: m.updatedAt }
              : null
          };
        })
      }
    });
  },
  POST: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = bodyString(body, 'name', 100);
    const url = checkUrl(bodyString(body, 'url', 300));
    const appKey = bodyString(body, 'appKey', 2000);
    if (!name || !appKey) throw new ApiError(400, 'Name, URL and AppKey are required.');
    const row = await prisma.soarInstances.create({
      data: { name, url, appKey: encrypt(appKey), isActive: body.isActive !== false, createdById: session.id, lastUpdatedById: session.id }
    });
    res.status(200).json({ isSuccess: true, message: 'SOAR instance added. Test the connection next.', data: { id: row.id } });
  },
  PUT: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const id = bodyString(body, 'id', 25);
    const current = await prisma.soarInstances.findUnique({ where: { id } });
    if (!current) throw new ApiError(404, 'SOAR instance not found.');
    const appKey = bodyString(body, 'appKey', 2000);
    const url = body.url !== undefined ? checkUrl(bodyString(body, 'url', 300)) : current.url;
    // A stored secret stays with the address it was given for: a new URL needs it again
    // (otherwise an edit could send the saved key to another host).
    if (url !== current.url && !appKey) throw new ApiError(400, 'The URL changed: enter the AppKey again.');
    await prisma.soarInstances.update({
      where: { id },
      data: {
        name: bodyString(body, 'name', 100) || current.name,
        url,
        ...(appKey && { appKey: encrypt(appKey), lastTestSuccess: null, lastTestMessage: null }),
        isActive: typeof body.isActive === 'boolean' ? body.isActive : current.isActive,
        lastUpdatedById: session.id
      }
    });
    res.status(200).json({ isSuccess: true, message: 'SOAR instance saved.' });
  },
  DELETE: async (req, res) => {
    const id = typeof req.query.id === 'string' ? req.query.id : '';
    const current = await prisma.soarInstances.findUnique({ where: { id } });
    if (!current) throw new ApiError(404, 'SOAR instance not found.');
    await prisma.soarClients.deleteMany({ where: { instanceId: id } });
    await prisma.soarInstances.delete({ where: { id } });
    res.status(200).json({ isSuccess: true, message: 'SOAR instance and its client mappings removed.' });
  }
});
