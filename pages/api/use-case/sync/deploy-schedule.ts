import { ApiError, apiHandler } from '@/utils/api-handler';
import prisma from '@/utils/prisma';

// Switch for the weekly job (Thursday 00:00 WIB) that deploys rules waiting
// for deployment to Google SecOps. Off by default.
const ID = 'deploy-schedule';

const read = async (): Promise<{ enabled: boolean; updatedAt: string | null; updatedByName: string | null }> => {
  const row = await prisma.integrationSettings.findUnique({ where: { id: ID } });
  let enabled = false;
  try {
    enabled = JSON.parse(row?.config ?? '{}').enabled === true;
  } catch {}
  const user = row?.updatedById ? await prisma.users.findFirst({ select: { name: true }, where: { id: row.updatedById } }) : null;
  return { enabled, updatedAt: row?.updatedAt?.toISOString() ?? null, updatedByName: user?.name ?? null };
};

export default apiHandler({
  GET: async (_req, res) => {
    const data = await read();
    const pending = await prisma.detailRules.count({ where: { deletedAt: null, isPendingDeployment: true, jiraTicketKey: { not: null } } });
    res.status(200).json({
      isSuccess: true,
      message: 'OK',
      data: { ...data, pending, writesAllowed: process.env.CHRONICLE_ALLOW_WRITES === 'true' }
    });
  },
  PUT: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.enabled !== 'boolean') throw new ApiError(400, 'Say whether the schedule is on or off.');
    await prisma.integrationSettings.upsert({
      where: { id: ID },
      update: { config: JSON.stringify({ enabled: body.enabled }), updatedById: session.id },
      create: { id: ID, config: JSON.stringify({ enabled: body.enabled }), updatedById: session.id }
    });
    res.status(200).json({
      isSuccess: true,
      message: body.enabled ? 'Weekly rule deployment turned on.' : 'Weekly rule deployment turned off.'
    });
  }
});
