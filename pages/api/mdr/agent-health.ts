import { apiHandler } from '@/utils/api-handler';
import { listMdrAgents, mdrClients, MdrSource } from '@/utils/mdr-sources';

// MDR > Agent Health: SentinelOne and Cortex XDR agents with problems, read live.
export default apiHandler({
  GET: async (req, res) => {
    const q = (key: string): string => (typeof req.query[key] === 'string' ? (req.query[key] as string) : '');
    const source = q('source') === 'sentinelone' || q('source') === 'cortex' ? (q('source') as MdrSource) : null;
    const result = await listMdrAgents({ customerId: q('customerId') || null, source });
    const withIssues = result.agents.filter((a) => a.issues.length).length;
    res.status(200).json({
      isSuccess: true,
      message: `${result.agents.length} agent(s), ${withIssues} with a problem.`,
      data: { ...result, clients: await mdrClients() }
    });
  }
});
