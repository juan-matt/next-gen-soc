import { apiHandler } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { soarClientIds } from '@/utils/soar-api';
import { listSecopsClients } from '@/utils/secops-mcp';

// Clients AgenticSOC can read SecOps for: a SecOps MCP connection, or a
// Chronicle service account key in Manage > Customer (Chronicle API, GET
// only). With ?scope=cases, also the clients whose cases come from the SOAR
// API (Manage > SOAR Connections).
export default apiHandler({
  GET: async (req, res) => {
    const mcp = await listSecopsClients();
    const soarIds = await soarClientIds();
    const chronicles = await prisma.chronicles.findMany({
      select: { customerId: true, region: true, serviceAccount: true },
      where: { deletedAt: null, serviceAccount: { not: null } }
    });
    const apiIds = new Set(chronicles.filter((c) => c.serviceAccount).map((c) => c.customerId));
    const rows = mcp.map((c) => ({
      ...c,
      hasMcp: true,
      hasApi: true, // the MCP connection's key also works for the Chronicle API
      caseSource: soarIds.includes(c.id) ? 'soar' : 'mcp'
    }));
    const extraIds = [...apiIds, ...(req.query.scope === 'cases' ? soarIds : [])].filter((id) => !mcp.some((c) => c.id === id));
    const extra = await prisma.customers.findMany({
      select: { id: true, code: true, name: true },
      where: { id: { in: [...new Set(extraIds)] }, deletedAt: null }
    });
    rows.push(
      ...extra.map((c) => ({
        ...c,
        region: chronicles.find((ch) => ch.customerId === c.id)?.region ?? '',
        hasServiceAccount: apiIds.has(c.id),
        hasMcp: false,
        hasApi: apiIds.has(c.id),
        caseSource: soarIds.includes(c.id) ? 'soar' : 'mcp'
      }))
    );
    rows.sort((a, b) => a.name.localeCompare(b.name));
    res.status(200).json({ isSuccess: true, message: `Found ${rows.length} client(s) with SecOps.`, data: rows });
  }
});
