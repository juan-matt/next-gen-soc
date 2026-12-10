import { apiHandler } from '@/utils/api-handler';
import { isDemoMode } from '@/utils/demo';
import { demoPresets } from '@/utils/demo-threat-model';
import prisma from '@/utils/prisma';

// Demo workspace only: the sample company that fills the New Threat Model form
// (and its prepared refinement). Empty outside the demo.
export default apiHandler({
  GET: async (_req, res) => {
    if (!isDemoMode()) {
      res.status(200).json({ isSuccess: true, message: 'Not the demo workspace.', data: [] });
      return;
    }
    const client = await prisma.customers.findFirst({ select: { id: true }, where: { name: 'Garuda Retail', deletedAt: null } });
    res.status(200).json({ isSuccess: true, message: 'Demo presets.', data: demoPresets(client?.id ?? null) });
  }
});
