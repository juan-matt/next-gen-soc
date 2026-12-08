import { triageForApi } from '@/utils/alert-triage';
import { ApiError } from '@/utils/api-handler';
import prisma from '@/utils/prisma';
import { ok, originOf, publicApi } from '@/utils/public-api';
import { failStaleJobs } from '@/utils/threat-intel';

// Status and result of one triage. ?wait=N holds the request up to N seconds
// (max 90, under the proxy's 100 s limit) until the triage is done.
export default publicApi({
  GET: {
    scope: 'triage:write',
    handler: async (req, res, key) => {
      const id = typeof req.query.id === 'string' ? req.query.id : '';
      const wait = Math.min(Math.max(Number(req.query.wait) || 0, 0), 90);
      const deadline = Date.now() + wait * 1000;
      await failStaleJobs();
      for (;;) {
        const row = await prisma.tiSecopsAnalyses.findFirst({
          where: { id, ...(key.customerId && { customerId: key.customerId }) }
        });
        if (!row) throw new ApiError(404, 'Triage not found.');
        if (row.status !== 'running' || Date.now() >= deadline) {
          ok(res, triageForApi(row, originOf(req)), row.status === 'running' ? `Still running (${row.stage ?? 'queued'}).` : `Triage ${row.status}.`);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
    }
  }
});
