import { ApiError, apiHandler } from '@/utils/api-handler';
import { getCortexTenants, getMdrView, getS1Consoles, saveMdrSettings } from '@/utils/integrations';
import { testCortex, testS1 } from '@/utils/mdr-sources';
import prisma from '@/utils/prisma';

// Admin > Integrations > EDR / MDR: SentinelOne consoles and Cortex XDR
// tenants. AgenticSOC only reads from them.
export default apiHandler({
  GET: async (_req, res) => {
    const clients = await prisma.customers.findMany({ select: { id: true, name: true }, where: { deletedAt: null }, orderBy: { name: 'asc' } });
    res.status(200).json({ isSuccess: true, message: 'OK', data: { ...(await getMdrView()), clients } });
  },
  PUT: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    await saveMdrSettings(
      {
        s1: Array.isArray(body.s1) ? (body.s1 as Record<string, string>[]) : undefined,
        cortex: Array.isArray(body.cortex) ? (body.cortex as Record<string, string>[]) : undefined
      },
      session.id
    );
    res.status(200).json({ isSuccess: true, message: 'EDR / MDR settings saved.', data: await getMdrView() });
  },
  // Test one saved console / tenant: { kind: 's1' | 'cortex', id }
  POST: async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const id = String(body.id ?? '');
    let message: string;
    if (body.kind === 'cortex') {
      const tenant = (await getCortexTenants()).find((t) => t.id === id);
      if (!tenant) throw new ApiError(404, 'Save the tenant first, then test it.');
      message = await testCortex(tenant);
    } else {
      const s1 = (await getS1Consoles()).find((c) => c.id === id);
      if (!s1) throw new ApiError(404, 'Save the console first, then test it.');
      message = await testS1(s1);
    }
    res.status(200).json({ isSuccess: true, message, data: null });
  }
});
