import { ApiError, apiHandler } from '@/utils/api-handler';
import { BAS_PLATFORMS, BasPlatform, coveredTechniques, getAtomicCatalog, latestResults } from '@/utils/bas';
import prisma from '@/utils/prisma';
import { connectedCustomerIds } from '@/utils/secops-mcp';

// GET ?options=1: clients for the run form.
// GET ?platform=windows[&customerId=]: Atomic Red Team techniques for the
// platform, with the client's deployed rule count and latest result.
export default apiHandler({
  GET: async (req, res) => {
    if (req.query.options) {
      const [clients, connected] = await Promise.all([
        prisma.customers.findMany({ select: { id: true, code: true, name: true }, where: { deletedAt: null }, orderBy: { name: 'asc' } }),
        connectedCustomerIds()
      ]);
      res.status(200).json({
        isSuccess: true,
        message: 'OK',
        data: { clients: clients.map((client) => ({ ...client, secopsConnected: connected.includes(client.id) })) }
      });
      return;
    }
    const platform = String(req.query.platform ?? '') as BasPlatform;
    if (!BAS_PLATFORMS.includes(platform)) throw new ApiError(400, 'Choose the platform.');
    const customerId = typeof req.query.customerId === 'string' ? req.query.customerId : '';
    const [catalog, covered, latest] = await Promise.all([
      getAtomicCatalog(platform),
      customerId ? coveredTechniques(customerId) : Promise.resolve({} as Record<string, number>),
      customerId ? latestResults(customerId) : Promise.resolve({} as Awaited<ReturnType<typeof latestResults>>)
    ]);
    const ruleCount = (code: string): number =>
      (covered[code] ?? 0) + (code.includes('.') ? (covered[code.split('.')[0]] ?? 0) : 0);
    const data = catalog.map((technique) => ({
      ...technique,
      ruleCount: ruleCount(technique.code),
      latest: latest[technique.code] ?? null
    }));
    res.status(200).json({ isSuccess: true, message: `Found ${data.length} technique(s).`, data });
  }
});
