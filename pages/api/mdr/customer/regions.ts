import prisma from '@/utils/prisma';
import prismaMdr from '@/utils/prisma/mdr';
import { apiHandler } from '@/utils/api-handler';
import { getS1Consoles } from '@/utils/integrations';
import { customerMatcher } from '@/utils/soc-metrics';

// How MDR > Customer links to the rest of the app:
// - consoles: the SentinelOne consoles of Admin > Integrations > EDR / MDR (one per
//   region code); a customer's Region picks one of them.
// - links: per MDR customer, the console it resolves to and the AgenticSOC client
//   (Manage > Clients) matched by code or name, which MDR Alerts / Agent Health /
//   Coverage use to scope data. No secrets are returned.
export default apiHandler({
  GET: async (_req, res) => {
    const [consoles, match, clients, mdr] = await Promise.all([
      getS1Consoles(),
      customerMatcher(),
      prisma.customers.findMany({ select: { id: true, name: true }, where: { deletedAt: null } }),
      prismaMdr.customers.findMany({ select: { id: true, code: true, name: true, region: true }, where: { deletedAt: null } }).catch(() => [])
    ]);
    const clientName = new Map(clients.map((c) => [c.id, c.name]));
    res.status(200).json({
      isSuccess: true,
      message: 'OK',
      data: {
        consoles: consoles.map((c) => ({ region: c.region.toUpperCase(), name: c.name, fromEnv: c.id.startsWith('env-') })),
        links: Object.fromEntries(
          mdr.map((m) => {
            const con = consoles.find((c) => c.region.toUpperCase() === m.region.toUpperCase());
            const clientId = match(m.code) ?? match(m.name);
            return [m.id, { console: con?.name ?? null, clientId, clientName: clientId ? clientName.get(clientId) ?? null : null }];
          })
        )
      }
    });
  }
});
