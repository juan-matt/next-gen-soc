import { ApiError, apiHandler, bodyString } from '@/utils/api-handler';
import { CheckMode, detectType, runIocCheck, saveIocCheck } from '@/utils/ioc-check';
import prisma from '@/utils/prisma';

export const config = { maxDuration: 300 };

// IP / domain / URL / CVE check. GET: history. POST: run a check and keep it.
export default apiHandler({
  GET: async (_req, res) => {
    const rows = await prisma.tiIocChecks.findMany({
      select: { id: true, type: true, value: true, mode: true, score: true, verdict: true, hits: true, modulesRun: true, createdById: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 1000
    });
    const users = await prisma.users.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.createdById).filter((v): v is string => !!v))] } },
      select: { id: true, name: true, username: true }
    });
    const data = rows.map((r) => {
      const user = users.find((u) => u.id === r.createdById);
      return { ...r, createdBy: user ? (user.name ?? user.username ?? '') : '' };
    });
    res.status(200).json({ isSuccess: true, message: `${data.length} check(s).`, data });
  },
  POST: async (req, res, session) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const value = bodyString(body, 'value', 1000);
    if (!value || !detectType(value)) throw new ApiError(400, 'Enter an IP address, domain, URL (http/https) or CVE id.');
    const mode: CheckMode = body.mode === 'quick' ? 'quick' : 'deep';
    const result = await runIocCheck(value, mode);
    const saved = await saveIocCheck(result, session.id);
    res.status(200).json({ isSuccess: true, message: `${result.value}: ${result.verdict} (${result.score}/100).`, data: { id: saved.id, result } });
  }
});
