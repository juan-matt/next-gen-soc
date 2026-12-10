import { apiHandler } from '@/utils/api-handler';
import { hostKey, listMdrAgents, mdrClients } from '@/utils/mdr-sources';
import prisma from '@/utils/prisma';

// MDR > Coverage: the client's assets (Manage > Asset) without an EDR agent
// in SentinelOne / Cortex XDR, matched by host name (domain and case ignored)
// or IP address.
export default apiHandler({
  GET: async (req, res) => {
    const customerId = typeof req.query.customerId === 'string' ? req.query.customerId : '';
    const clients = await mdrClients();
    if (!customerId) {
      res.status(200).json({ isSuccess: true, message: 'Choose a client.', data: { clients, rows: [], notes: [], sources: 0, agents: 0, covered: 0, total: 0 } });
      return;
    }
    const [assets, { agents, notes, sources }] = await Promise.all([
      prisma.assets.findMany({
        select: { id: true, hostname: true, ipAddress: true, vendor: true, product: true, dataSource: true, logType: true, isMonitored: true },
        where: { customerId, deletedAt: null }
      }),
      listMdrAgents({ customerId })
    ]);
    const byHost = new Map(agents.map((a) => [hostKey(a.host), a]));
    const byIp = new Map(agents.flatMap((a) => a.ips.map((ip) => [ip.trim(), a] as const)));
    const rows = assets
      .filter((a) => a.hostname || a.ipAddress)
      .map((a) => {
        const agent = (a.hostname && byHost.get(hostKey(a.hostname))) || (a.ipAddress && byIp.get(a.ipAddress.trim())) || null;
        return {
          ...a,
          covered: !!agent,
          agent: agent ? { source: agent.source, host: agent.host, online: agent.online, issues: agent.issues } : null
        };
      })
      .sort((x, y) => Number(x.covered) - Number(y.covered) || (x.hostname ?? '').localeCompare(y.hostname ?? ''));
    const covered = rows.filter((r) => r.covered).length;
    res.status(200).json({
      isSuccess: true,
      message: `${covered} of ${rows.length} asset(s) have an EDR agent.`,
      data: { clients, rows, notes, sources, agents: agents.length, covered, total: rows.length }
    });
  }
});
