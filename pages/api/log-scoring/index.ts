import { ApiError, apiHandler } from '@/utils/api-handler';
import { DEFAULT_SCORING, mergeScoring, SCORING_LIMITS, scoringProblems } from '@/utils/log-health-core';
import { getScoring } from '@/utils/log-health';
import prisma from '@/utils/prisma';

// Global Log Health scoring settings. Used from the next analysis; finished
// analyses keep the values they were scored with.
export default apiHandler({
  GET: async (_req, res) => {
    const row = await prisma.logHealthScoring.findUnique({ where: { id: 'default' } });
    const user = row?.lastUpdatedById
      ? await prisma.users.findUnique({ where: { id: row.lastUpdatedById }, select: { name: true, email: true } })
      : null;
    res.status(200).json({
      isSuccess: true,
      message: 'Scoring settings found.',
      data: {
        config: await getScoring(),
        defaults: DEFAULT_SCORING,
        limits: SCORING_LIMITS,
        updatedAt: row?.updatedAt ?? null,
        updatedBy: user ? user.name ?? user.email : null
      }
    });
  },
  PUT: async (req, res, session) => {
    const body = (req.body ?? {}) as { config?: unknown; reset?: boolean };
    if (body.reset) {
      await prisma.logHealthScoring.deleteMany({ where: { id: 'default' } });
      res.status(200).json({ isSuccess: true, message: 'Scoring settings are back to the defaults.', data: DEFAULT_SCORING });
      return;
    }
    // Reject values out of range instead of silently using the default.
    const raw = (body.config ?? {}) as Record<string, Record<string, unknown>>;
    for (const group of Object.keys(SCORING_LIMITS) as (keyof typeof SCORING_LIMITS)[]) {
      const limits = SCORING_LIMITS[group] as Record<string, [number, number]>;
      for (const key of Object.keys(limits)) {
        const value = Number(raw[group]?.[key]);
        const [min, max] = limits[key];
        if (!Number.isFinite(value) || value < min || value > max) throw new ApiError(400, `${group}.${key} must be a number from ${min} to ${max}.`);
      }
    }
    const config = mergeScoring(raw);
    const problems = scoringProblems(config);
    if (problems.length) throw new ApiError(400, problems.join(' '));
    await prisma.logHealthScoring.upsert({
      where: { id: 'default' },
      update: { config: JSON.stringify(config), lastUpdatedById: session.id },
      create: { id: 'default', config: JSON.stringify(config), lastUpdatedById: session.id }
    });
    res.status(200).json({ isSuccess: true, message: 'Scoring settings saved. They apply from the next analysis.', data: config });
  }
});
