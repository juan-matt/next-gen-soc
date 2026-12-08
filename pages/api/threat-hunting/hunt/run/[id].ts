import { ApiError, apiHandler, queryId } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { huntSecopsClients, startHuntRuns } from '@/utils/secops-jobs';
import { SecopsError } from '@/utils/secops-mcp';

// Run a hunt's Google SecOps query through the SecOps MCP server.
export default apiHandler({
  GET: async (req, res) => {
    // Clients this hunt can run on (in scope and with SecOps configured).
    const ids = await huntSecopsClients(queryId(req));
    const clients = await prisma.customers.findMany({
      select: { id: true, name: true },
      where: { id: { in: ids } },
      orderBy: { name: 'asc' }
    });
    res.status(200).json({ isSuccess: true, message: `${clients.length} client(s).`, data: clients });
  },
  POST: async (req, res, session) => {
    const id = queryId(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const allowed = await huntSecopsClients(id);
    const requested = Array.isArray(body.customerIds)
      ? body.customerIds.filter((c): c is string => typeof c === 'string')
      : allowed;
    const customerIds = requested.filter((c) => allowed.includes(c));
    if (customerIds.length === 0) {
      throw new ApiError(400, 'No client in scope has a Google SecOps MCP connection.');
    }
    const days = Math.min(Math.max(Number(body.days) || 7, 1), 30);
    try {
      const count = await startHuntRuns(id, customerIds, days, session.id);
      res.status(202).json({
        isSuccess: true,
        message: `Running in Google SecOps for ${count} client(s). Results appear in the Hunt Log.`
      });
    } catch (error) {
      if (error instanceof SecopsError) throw new ApiError(400, error.message);
      throw error;
    }
  }
});
