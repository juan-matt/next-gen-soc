import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import prisma from '@/utils/prisma';

// Which SOAR instance and Environment(s) hold a client's cases.
export default apiHandler({
  PUT: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const customerId = bodyString(body, 'customerId', 25);
    const instanceId = bodyString(body, 'instanceId', 25);
    const environments = (Array.isArray(body.environments) ? body.environments : [])
      .map((e) => String(e).trim())
      .filter(Boolean)
      .slice(0, 20);
    if (environments.some((e) => e.length > 100)) throw new ApiError(400, 'An Environment name is too long (max 100 characters).');
    const customer = await prisma.customers.findFirst({ where: { id: customerId, deletedAt: null } });
    if (!customer) throw new ApiError(404, 'Client not found.');
    if (!(await prisma.soarInstances.findUnique({ where: { id: instanceId } }))) throw new ApiError(400, 'Choose a SOAR instance.');
    if (!environments.length) throw new ApiError(400, 'Enter at least one SOAR Environment of this client.');
    const data = {
      instanceId,
      environments: JSON.stringify([...new Set(environments)]),
      isActive: body.isActive !== false,
      lastUpdatedById: session.id
    };
    await prisma.soarClients.upsert({ where: { customerId }, update: data, create: { customerId, ...data } });
    res.status(200).json({ isSuccess: true, message: `${customer.name} now reads its cases from SOAR.` });
  },
  DELETE: async (req, res) => {
    const customerId = typeof req.query.customerId === 'string' ? req.query.customerId : '';
    await prisma.soarClients.deleteMany({ where: { customerId } });
    res.status(200).json({ isSuccess: true, message: 'SOAR mapping removed. The client uses the SecOps MCP connection again, if it has one.' });
  }
});
